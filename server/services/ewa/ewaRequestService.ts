import type { Db } from "../../db";
import { ServiceError } from "../errors";
import { getLocalTodayYmd, sanitizeTimezone } from "../../lib/dates";
import type { EWARequest } from "../../../shared/types";
import { calculateEwaFee } from "./ewaFeeAndCycleService";
import { getEmployeeById, getEmployeeEwaQuota, isContractExpired } from "./ewaEmployeeService";

export async function createEwaRequest(
  db: Db,
  employeeId: string,
  input: {
    amount: number;
    destinationBank?: string;
    destinationAccount?: string;
    destinationName?: string;
  }
): Promise<EWARequest> {
  const emp = await getEmployeeById(db, employeeId);
  if (!emp) {
    throw new ServiceError("Data karyawan tidak ditemukan", 404);
  }

  if (isContractExpired(emp.contractEndDate)) {
    throw new ServiceError(
      `Pengajuan EWA gagal: masa kontrak kerja telah berakhir pada ${String(emp.contractEndDate).slice(0, 10)}.`,
      400
    );
  }

  const quota = await getEmployeeEwaQuota(db, employeeId);
  const requestedAmount = Math.round(Number(input.amount));

  if (!quota.isEligible) {
    throw new ServiceError(quota.ineligibilityReason || "Karyawan tidak memenuhi syarat pengajuan EWA", 400);
  }

  if (requestedAmount <= 0) {
    throw new ServiceError("Nominal penarikan harus lebih dari 0", 400);
  }

  if (requestedAmount > quota.remainingQuota) {
    throw new ServiceError(
      `Nominal penarikan (Rp ${requestedAmount.toLocaleString("id-ID")}) melebihi sisa kuota bulan ini (Rp ${quota.remainingQuota.toLocaleString("id-ID")})`,
      400
    );
  }

  const destBank = input.destinationBank || emp?.bankName || "Bank Mandiri";
  const destAcc = input.destinationAccount || emp?.bankAccountNumber || "-";
  const destName = input.destinationName || emp?.bankAccountName || emp?.name || "-";

  const feeCalc = await calculateEwaFee(db, requestedAmount, emp.isMember);
  const feePercentage = feeCalc.feePercentage;
  const feeAmount = feeCalc.feeAmount;
  const totalPayrollDeduction = requestedAmount + feeAmount;

  const periodMonth = quota.periodMonth;
  const startDate = quota.cycleStartDate;
  const endDate = quota.cycleEndDate;

  const res = await db.query(
    `INSERT INTO withdrawal_requests (
      employee_id, employer_id, amount, fee, status,
      pay_period_start, pay_period_end, period_month,
      salary_basis, max_limit, fee_percentage, total_payroll_deduction,
      destination_bank_name, destination_account_number, destination_account_holder,
      requested_at, created_at, updated_at
    ) VALUES (?, 1, ?, ?, 'pending_transfer', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW()) RETURNING id`
  ).all(
    employeeId,
    requestedAmount,
    feeAmount,
    startDate,
    endDate,
    periodMonth,
    quota.effectiveSalary ?? quota.baseSalary,
    quota.maxMonthlyLimit,
    feePercentage,
    totalPayrollDeduction,
    destBank,
    destAcc,
    destName
  );

  const insertedId = (res as any[])[0]?.id;
  return (await getEwaRequestById(db, String(insertedId)))!;
}

export async function disburseEwa(
  db: Db,
  requestId: string,
  adminId?: string,
  paymentSourceAccountId?: string
): Promise<EWARequest> {
  return await db.transaction(async () => {
    const req = await db
      .query(
        `SELECT r.*, e.name as employee_name, e.nip as employee_nip 
         FROM withdrawal_requests r 
         JOIN employees e ON r.employee_id = e.id 
         WHERE r.id = ? FOR UPDATE`
      )
      .get<any>(requestId);

    if (!req) {
      throw new ServiceError("Permohonan EWA tidak ditemukan", 404);
    }

    const s = String(req.status || "").toLowerCase();
    if (s !== "pending_transfer" && s !== "pending" && s !== "approved") {
      throw new ServiceError(`Tidak dapat mencairkan EWA dengan status ${req.status}`, 400);
    }

    // 1. Determine Accounts for Auto-Journal
    // Dr. 11301 Piutang Potong Gaji (Payroll) = total_payroll_deduction
    // Cr. 11101 Kas Kecil = disbursed_amount
    // Cr. 41103 Pendapatan Administrasi EWA = fee_amount
    let sourceAccountId = paymentSourceAccountId;
    if (!sourceAccountId) {
      const kasAcc = await db.query("SELECT id FROM accounts WHERE code = '11101' LIMIT 1").get<{ id: string }>();
      sourceAccountId = kasAcc?.id;
    }

    const payrollReceivableAcc = await db
      .query("SELECT id FROM accounts WHERE code = '11301' LIMIT 1")
      .get<{ id: string }>();
    const ewaRevenueAcc = await db
      .query("SELECT id FROM accounts WHERE code = '41103' LIMIT 1")
      .get<{ id: string }>();

    let journalEntryId: string | null = null;

    // Verify valid admin ID for withdrawal_requests.disbursed_by (matching UUID or email)
    let validAdminId: string | null = null;
    if (adminId) {
      const adminRow = await db
        .query("SELECT id FROM admins WHERE id = ? OR LOWER(email) = LOWER(?)")
        .get<{ id: string }>(adminId, adminId);
      if (adminRow?.id) {
        validAdminId = adminRow.id;
      }
    }

    const disbursed = Number(req.amount || req.disbursed_amount || 0);
    const fee = Number(req.fee || req.fee_amount || 0);
    const totalDeduction = Number(req.total_payroll_deduction || (disbursed + fee));

    if (sourceAccountId && payrollReceivableAcc?.id) {
      journalEntryId = crypto.randomUUID();
      const today = getLocalTodayYmd();

      // Auto-journal is recorded by System (created_by: NULL) consistent with other auto-journals
      await db.query(
        `INSERT INTO journal_entries (id, transaction_date, description, reference_type, reference_id, created_by, created_at)
         VALUES (?, ?, ?, 'ewa_disbursement', ?, NULL, NOW())`
      ).run(
        journalEntryId,
        today,
        `Pencairan EWA Kasbon Karyawan: ${req.employee_name} (${req.employee_nip})`,
        requestId
      );

      // Dr. Piutang Potong Gaji
      await db.query(
        `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, description)
         VALUES (?, ?, ?, ?, 0, ?)`
      ).run(
        crypto.randomUUID(),
        journalEntryId,
        payrollReceivableAcc.id,
        totalDeduction,
        `Piutang Payroll EWA ${req.employee_name}`
      );

      // Cr. Kas/Bank
      await db.query(
        `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, description)
         VALUES (?, ?, ?, 0, ?, ?)`
      ).run(
        crypto.randomUUID(),
        journalEntryId,
        sourceAccountId,
        disbursed,
        `Transfer Pencairan EWA ke ${req.destination_bank_name || req.destination_bank} ${req.destination_account_number || req.destination_account}`
      );

      // Cr. Pendapatan Administrasi EWA (if fee > 0 and account exists)
      if (fee > 0 && ewaRevenueAcc?.id) {
        await db.query(
          `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, description)
           VALUES (?, ?, ?, 0, ?, ?)`
        ).run(
          crypto.randomUUID(),
          journalEntryId,
          ewaRevenueAcc.id,
          fee,
          `Fee Layanan EWA ${req.employee_name}`
        );
      }
    }

    // 2. Update withdrawal request status
    await db.query(
      `UPDATE withdrawal_requests 
       SET status = 'transferred', transferred_at = NOW(), disbursed_by = ?, journal_entry_id = ?, updated_at = NOW() 
       WHERE id = ?`
    ).run(validAdminId, journalEntryId, requestId);

    return (await getEwaRequestById(db, requestId))!;
  })();
}

export async function rejectEwa(db: Db, requestId: string, adminId?: string, reason?: string): Promise<EWARequest> {
  return await db.transaction(async () => {
    const req = await db.query("SELECT id, status FROM withdrawal_requests WHERE id = ? FOR UPDATE").get<{ id: string; status: string }>(requestId);
    if (!req) throw new ServiceError("Permohonan EWA tidak ditemukan", 404);
    const s = String(req.status || "").toLowerCase();
    if (s !== "pending_transfer" && s !== "pending" && s !== "approved") {
      throw new ServiceError(`Tidak dapat menolak EWA dengan status ${req.status}`, 400);
    }

    await db.query(
      `UPDATE withdrawal_requests SET status = 'rejected', rejected_at = NOW(), rejection_reason = ?, updated_at = NOW() WHERE id = ?`
    ).run(reason || 'Ditolak oleh admin', requestId);

    return (await getEwaRequestById(db, requestId))!;
  })();
}

export async function getEwaRequestById(db: Db, id: string): Promise<EWARequest | null> {
  const row = await db
    .query(
      `SELECT 
        r.id, r.employee_id as "employeeId", e.name as "employeeName", e.nip as "employeeNip",
        CASE WHEN m.id IS NOT NULL THEN true ELSE COALESCE(e.is_member, false) END as "isMember",
        r.period_month as "periodMonth",
        COALESCE(r.salary_basis, e.base_salary) as "salaryBasis",
        COALESCE(r.max_limit, e.withdrawal_limit) as "maxLimit",
        r.amount as "amountRequested",
        COALESCE(
          r.fee_percentage,
          CASE WHEN r.amount > 0 THEN ROUND((r.fee::numeric / r.amount::numeric) * 100, 2) ELSE 0 END
        ) as "feePercentage",
        r.fee as "feeAmount",
        r.amount as "disbursedAmount",
        COALESCE(r.total_payroll_deduction, r.amount + r.fee) as "totalPayrollDeduction",
        COALESCE(r.destination_bank_name, '') as "destinationBank",
        COALESCE(r.destination_account_number, '') as "destinationAccount",
        COALESCE(r.destination_account_holder, '') as "destinationName",
        CASE 
          WHEN r.status = 'transferred' THEN 'DISBURSED'
          WHEN r.status = 'rejected' THEN 'REJECTED'
          WHEN r.status = 'settled' THEN 'PAID_SETTLED'
          WHEN r.status = 'pending_transfer' THEN 'PENDING'
          ELSE UPPER(r.status)
        END as status,
        r.rejection_reason as "rejectionReason",
        r.transferred_at as "disbursedAt",
        r.disbursed_by as "disbursedBy",
        COALESCE(NULLIF(TRIM(a.name), ''), a.email) as "disbursedByName",
        r.settled_at as "settledAt",
        r.created_at as "createdAt"
       FROM withdrawal_requests r
       JOIN employees e ON r.employee_id = e.id
       LEFT JOIN members m ON (
         m.id = e.member_id 
         OR (m.nik IS NOT NULL AND m.nik != '' AND e.nik IS NOT NULL AND e.nik != '' AND m.nik = e.nik)
         OR (m.email IS NOT NULL AND m.email != '' AND e.email IS NOT NULL AND e.email != '' AND LOWER(m.email) = LOWER(e.email))
       ) AND m.deletedAt IS NULL AND m.status = 'Aktif'
       LEFT JOIN admins a ON r.disbursed_by = a.id
       WHERE r.id = ?`
    )
    .get<any>(id);

  if (!row) return null;
  return {
    ...row,
    salaryBasis: Number(row.salaryBasis || 0),
    maxLimit: Number(row.maxLimit || 0),
    amountRequested: Number(row.amountRequested || 0),
    feePercentage: Number(row.feePercentage || 0),
    feeAmount: Number(row.feeAmount || 0),
    disbursedAmount: Number(row.disbursedAmount || 0),
    totalPayrollDeduction: Number(row.totalPayrollDeduction || 0),
  };
}

export async function getEwaOperators(db: Db): Promise<Array<{ id: string; name: string }>> {
  const rows = await db
    .query(
      `SELECT DISTINCT r.disbursed_by AS id, COALESCE(NULLIF(TRIM(a.name), ''), a.email, r.disbursed_by) AS name
       FROM withdrawal_requests r
       LEFT JOIN admins a ON r.disbursed_by = a.id
       WHERE r.disbursed_by IS NOT NULL AND r.disbursed_by != ''
       ORDER BY name ASC`
    )
    .all();

  return rows.map((r: any) => ({
    id: String(r.id),
    name: String(r.name || r.id),
  }));
}

export interface EwaRequestsSummary {
  totalDisbursedAmount: number;
  totalFeeAmount: number;
  totalPayrollDeduction: number;
  totalRequests: number;
}

export async function getEwaRequestsList(
  db: Db,
  options: {
    employeeId?: string;
    periodMonth?: string;
    status?: string;
    search?: string;
    disbursedBy?: string;
    disbursedStartDate?: string;
    disbursedEndDate?: string;
    timezone?: string;
    page?: number;
    limit?: number;
  }
): Promise<{ data: EWARequest[]; total: number; page: number; limit: number; summary: EwaRequestsSummary }> {
  const page = Math.max(1, options.page || 1);
  const limit = Math.min(100, Math.max(1, options.limit || 20));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: any[] = [];

  const tz = sanitizeTimezone(options.timezone);

  if (options.employeeId) {
    conditions.push("r.employee_id = ?");
    params.push(options.employeeId);
  }
  if (options.disbursedBy && options.disbursedBy.trim()) {
    conditions.push("r.disbursed_by = ?");
    params.push(options.disbursedBy.trim());
  }
  if (options.disbursedStartDate && /^\d{4}-\d{2}-\d{2}$/.test(options.disbursedStartDate.trim())) {
    conditions.push("r.transferred_at >= (? || ' 00:00:00')::timestamp AT TIME ZONE ?");
    params.push(options.disbursedStartDate.trim(), tz);
  }
  if (options.disbursedEndDate && /^\d{4}-\d{2}-\d{2}$/.test(options.disbursedEndDate.trim())) {
    conditions.push("r.transferred_at < ((? || ' 00:00:00')::timestamp + INTERVAL '1 day') AT TIME ZONE ?");
    params.push(options.disbursedEndDate.trim(), tz);
  }
  if (options.periodMonth) {
    conditions.push("(r.period_month = ? OR (r.pay_period_start <= ?::date AND r.pay_period_end >= ?::date))");
    params.push(options.periodMonth, options.periodMonth + "-15", options.periodMonth + "-15");
  }
  if (options.status) {
    const s = options.status.toLowerCase();
    if (s === "pending") conditions.push("r.status IN ('pending_transfer', 'PENDING')");
    else if (s === "disbursed") conditions.push("r.status IN ('transferred', 'DISBURSED')");
    else if (s === "rejected") conditions.push("r.status IN ('rejected', 'REJECTED')");
    else if (s === "paid_settled") conditions.push("r.status IN ('settled', 'PAID_SETTLED')");
    else {
      conditions.push("LOWER(r.status) = ?");
      params.push(s);
    }
  }
  if (options.search && options.search.trim()) {
    conditions.push("(e.name ILIKE ? OR e.nip ILIKE ?)");
    const term = `%${options.search.trim()}%`;
    params.push(term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const summaryRes = await db
    .query(
      `SELECT 
        COUNT(*) as count,
        COALESCE(SUM(r.amount), 0) as "totalDisbursedAmount",
        COALESCE(SUM(r.fee), 0) as "totalFeeAmount",
        COALESCE(SUM(COALESCE(r.total_payroll_deduction, r.amount + r.fee)), 0) as "totalPayrollDeduction"
       FROM withdrawal_requests r 
       JOIN employees e ON r.employee_id = e.id 
       ${whereClause}`
    )
    .get<any>(...params);

  const total = Number(summaryRes?.count || 0);
  const summary: EwaRequestsSummary = {
    totalDisbursedAmount: Number(summaryRes?.totalDisbursedAmount || 0),
    totalFeeAmount: Number(summaryRes?.totalFeeAmount || 0),
    totalPayrollDeduction: Number(summaryRes?.totalPayrollDeduction || 0),
    totalRequests: total,
  };

  const rows = await db
    .query(
      `SELECT 
        r.id, r.employee_id as "employeeId", e.name as "employeeName", e.nip as "employeeNip",
        CASE WHEN m.id IS NOT NULL THEN true ELSE COALESCE(e.is_member, false) END as "isMember",
        r.period_month as "periodMonth", 
        COALESCE(r.salary_basis, e.base_salary) as "salaryBasis",
        COALESCE(r.max_limit, e.withdrawal_limit) as "maxLimit", 
        r.amount as "amountRequested", 
        COALESCE(
          r.fee_percentage,
          CASE WHEN r.amount > 0 THEN ROUND((r.fee::numeric / r.amount::numeric) * 100, 2) ELSE 0 END
        ) as "feePercentage",
        r.fee as "feeAmount", 
        r.amount as "disbursedAmount", 
        COALESCE(r.total_payroll_deduction, r.amount + r.fee) as "totalPayrollDeduction",
        COALESCE(r.destination_bank_name, '') as "destinationBank", 
        COALESCE(r.destination_account_number, '') as "destinationAccount", 
        COALESCE(r.destination_account_holder, '') as "destinationName",
        CASE 
          WHEN r.status = 'transferred' THEN 'DISBURSED'
          WHEN r.status = 'rejected' THEN 'REJECTED'
          WHEN r.status = 'settled' THEN 'PAID_SETTLED'
          WHEN r.status = 'pending_transfer' THEN 'PENDING'
          ELSE UPPER(r.status)
        END as status, 
        r.rejection_reason as "rejectionReason", 
        r.transferred_at as "disbursedAt", 
        r.disbursed_by as "disbursedBy",
        COALESCE(NULLIF(TRIM(a.name), ''), a.email) as "disbursedByName",
        r.settled_at as "settledAt", 
        r.created_at as "createdAt"
       FROM withdrawal_requests r
       JOIN employees e ON r.employee_id = e.id
       LEFT JOIN members m ON (
         m.id = e.member_id 
         OR (m.nik IS NOT NULL AND m.nik != '' AND e.nik IS NOT NULL AND e.nik != '' AND m.nik = e.nik)
         OR (m.email IS NOT NULL AND m.email != '' AND e.email IS NOT NULL AND e.email != '' AND LOWER(m.email) = LOWER(e.email))
       ) AND m.deletedAt IS NULL AND m.status = 'Aktif'
       LEFT JOIN admins a ON r.disbursed_by = a.id
       ${whereClause}
       ORDER BY r.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return {
    data: rows.map((r: any) => ({
      ...r,
      salaryBasis: Number(r.salaryBasis || 0),
      maxLimit: Number(r.maxLimit || 0),
      amountRequested: Number(r.amountRequested || 0),
      feePercentage: Number(r.feePercentage || 0),
      feeAmount: Number(r.feeAmount || 0),
      disbursedAmount: Number(r.disbursedAmount || 0),
      totalPayrollDeduction: Number(r.totalPayrollDeduction || 0),
    })),
    total,
    page,
    limit,
    summary,
  };
}


export async function getEwaPaymentSources(
  database: Db
): Promise<Array<{ id: string; code: string; name: string; type: string }>> {
  return database
    .query(`
      SELECT id, code, name, type 
      FROM accounts 
      WHERE code LIKE '111%'
      ORDER BY code ASC
    `)
    .all<{ id: string; code: string; name: string; type: string }>();
}

