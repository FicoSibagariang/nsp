import type { Db } from "../../db";
import { ServiceError } from "../errors";
import { createMember, syncEmployeeCoopMembership } from "../memberService";
import type { CompanyEmployee, EwaQuotaInfo } from "../../../shared/types";
import {
  EWA_MAX_PERCENTAGE,
  EWA_MEMBER_FEE_PCT,
  EWA_NON_MEMBER_FEE_PCT,
  getCappedBaseSalary,
  getCurrentPeriodMonth,
  getEwaPayrollCutoffDay,
  getPayrollCycleDates,
  getPreviousPeriodMonth,
} from "./ewaFeeAndCycleService";

export async function syncEmployeeMemberStatus(db: Db, employeeId: string): Promise<void> {
  const emp = await db
    .query("SELECT id, email, nik FROM employees WHERE id = ?")
    .get<{ id: string; email: string; nik?: string | null }>(employeeId);
  if (!emp) return;

  // Check if email or NIK matches an active member
  const member = await db
    .query(
      `SELECT id FROM members 
       WHERE deletedAt IS NULL AND status = 'Aktif' 
       AND (LOWER(email) = LOWER(?) OR (nik IS NOT NULL AND nik != '' AND nik = ?))
       LIMIT 1`
    )
    .get<{ id: string }>(emp.email, emp.nik || "");

  if (member) {
    await db
      .query("UPDATE employees SET member_id = ?, is_member = true, updated_at = NOW() WHERE id = ?")
      .run(member.id, emp.id);
  } else {
    await db
      .query("UPDATE employees SET member_id = NULL, is_member = false, updated_at = NOW() WHERE id = ?")
      .run(emp.id);
  }
}

export function isContractExpired(contractEndDate?: string | null): boolean {
  if (!contractEndDate) return false;
  const today = new Date().toISOString().slice(0, 10);
  const end = String(contractEndDate).slice(0, 10);
  return today > end;
}

export async function getEmployeeByEmail(db: Db, email: string): Promise<CompanyEmployee | null> {
  const normEmail = email.trim().toLowerCase();
  const row = await db
    .query(
      `SELECT 
        id, nip, nik, name, email, phone, department, position,
        base_salary as "baseSalary", member_id as "memberId", is_member as "isMember",
        bank_name as "bankName", bank_account_number as "bankAccountNumber", bank_account_holder as "bankAccountName",
        status, contract_end_date as "contractEndDate", created_at as "createdAt", updated_at as "updatedAt"
       FROM employees 
       WHERE LOWER(email) = ? AND LOWER(status) = 'active' LIMIT 1`
    )
    .get<any>(normEmail);

  if (!row) return null;

  // Auto-sync member status
  await syncEmployeeMemberStatus(db, row.id);

  // Re-fetch synchronized record
  const synced = await db
    .query(
      `SELECT 
        id, nip, nik, name, email, phone, department, position,
        base_salary as "baseSalary", member_id as "memberId", is_member as "isMember",
        bank_name as "bankName", bank_account_number as "bankAccountNumber", bank_account_holder as "bankAccountName",
        status, contract_end_date as "contractEndDate", created_at as "createdAt", updated_at as "updatedAt"
       FROM employees 
       WHERE id = ? LIMIT 1`
    )
    .get<any>(row.id);

  return {
    ...synced,
    baseSalary: Number(synced.baseSalary || 0),
    isMember: Boolean(synced.isMember),
  };
}

export async function getEmployeeById(db: Db, employeeId: string): Promise<CompanyEmployee | null> {
  await syncEmployeeMemberStatus(db, employeeId);
  const row = await db
    .query(
      `SELECT 
        id, nip, nik, name, email, phone, department, position,
        base_salary as "baseSalary", member_id as "memberId", is_member as "isMember",
        bank_name as "bankName", bank_account_number as "bankAccountNumber", bank_account_holder as "bankAccountName",
        status, contract_end_date as "contractEndDate", created_at as "createdAt", updated_at as "updatedAt"
       FROM employees 
       WHERE id = ? LIMIT 1`
    )
    .get<any>(employeeId);

  if (!row) return null;
  return {
    ...row,
    baseSalary: Number(row.baseSalary || 0),
    isMember: Boolean(row.isMember),
  };
}

export async function getMemberActiveMonthlyLoanInstallment(
  db: Db,
  memberId?: string | null,
  periodMonth?: string
): Promise<number> {
  if (!memberId) return 0;
  const period = periodMonth || getCurrentPeriodMonth();

  // 1. Check from loan_schedules for active loans ('Disetujui')
  // Match only the schedule due in this specific period month (1 month installment)
  const schedRes = await db
    .query(
      `SELECT COALESCE(SUM(ls.principalAmount + ls.interestAmount - ls.paidAmount), 0) as total
       FROM loan_schedules ls
       JOIN loans l ON ls.loanId = l.id
       WHERE l.memberId = ? 
         AND l.status = 'Disetujui'
         AND ls.status IN ('Pending', 'Late')
         AND TO_CHAR(ls.dueDate, 'YYYY-MM') = ?`
    )
    .get<{ total: string | number }>(memberId, period);

  const schedTotal = Number(schedRes?.total || 0);
  if (schedTotal > 0) return schedTotal;

  // 2. Fallback: if no schedule rows exist for approved loan, calculate monthly payment from loan terms
  const loans = await db
    .query(
      `SELECT id, amount, tenor, interestRate
       FROM loans
       WHERE memberId = ? AND status = 'Disetujui'`
    )
    .all<{ id: string; amount: number; tenor: number; interestRate?: number }>(memberId);

  let fallbackTotal = 0;
  for (const l of loans) {
    const countRes = await db
      .query(`SELECT COUNT(*) as count FROM loan_schedules WHERE loanId = ?`)
      .get<{ count: string | number }>(l.id);
    if (Number(countRes?.count || 0) === 0) {
      const p = Number(l.amount || 0);
      const t = Number(l.tenor || 1);
      const r = Number(l.interestRate || 0) / 100;
      const monthly = Math.round(p / t + p * r);
      fallbackTotal += monthly;
    }
  }

  return fallbackTotal;
}

export async function getEmployeeEwaQuota(
  db: Db,
  employeeId: string,
  periodMonth?: string,
  asOfDate?: Date | string
): Promise<EwaQuotaInfo> {
  const emp = await getEmployeeById(db, employeeId);
  if (!emp) {
    throw new ServiceError("Data karyawan tidak ditemukan", 404);
  }

  const cutoffDay = getEwaPayrollCutoffDay();
  const period = periodMonth || getCurrentPeriodMonth(asOfDate);
  const coopLoanDeduction = await getMemberActiveMonthlyLoanInstallment(db, emp.memberId, period);
  const effectiveSalary = Math.max(0, emp.baseSalary - coopLoanDeduction);
  const maxMonthlyLimit = Math.floor((effectiveSalary * EWA_MAX_PERCENTAGE) / 100);

  // Progressive daily accrual calculation based on payroll cycle
  const { cycleStartDateStr, cycleEndDateStr, startDate, endDate, totalDaysInCycle } = getPayrollCycleDates(period, cutoffDay);

  const targetDate = asOfDate ? new Date(asOfDate) : new Date();
  const targetUtc = Date.UTC(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const msPerDay = 1000 * 60 * 60 * 24;

  const clampedTargetTime = Math.min(endDate.getTime(), Math.max(startDate.getTime(), targetUtc));
  const currentDayInCycle = Math.round((clampedTargetTime - startDate.getTime()) / msPerDay) + 1;

  const progressiveRatio = Math.min(1, Math.max(0, currentDayInCycle / totalDaysInCycle));
  const progressivePercentage = Math.round(progressiveRatio * 10000) / 100;
  const dailyAccumulatedLimit = Math.floor(maxMonthlyLimit * progressiveRatio);

  // Sum used advances and payroll deduction aggregates in this period
  const summaryRes = await db
    .query(
      `SELECT 
         COALESCE(SUM(CASE WHEN status IN ('pending_transfer', 'transferred', 'PENDING', 'APPROVED', 'DISBURSED') THEN amount ELSE 0 END), 0) as "totalUsed",
         COALESCE(SUM(CASE WHEN status IN ('transferred', 'DISBURSED', 'settled', 'PAID_SETTLED') THEN COALESCE(total_payroll_deduction, amount + fee) ELSE 0 END), 0) as "totalPayrollDeduction",
         COALESCE(SUM(CASE WHEN status IN ('transferred', 'DISBURSED', 'settled', 'PAID_SETTLED') THEN amount ELSE 0 END), 0) as "totalDisbursed",
         COALESCE(SUM(CASE WHEN status IN ('transferred', 'DISBURSED', 'settled', 'PAID_SETTLED') THEN fee ELSE 0 END), 0) as "totalFee",
         COALESCE(SUM(CASE WHEN status IN ('pending_transfer', 'PENDING', 'APPROVED') THEN COALESCE(total_payroll_deduction, amount + fee) ELSE 0 END), 0) as "pendingPayrollDeduction"
       FROM withdrawal_requests
       WHERE employee_id = ? 
         AND (period_month = ? OR (pay_period_start <= ?::date AND pay_period_end >= ?::date))`
    )
    .get<{
      totalUsed: string | number;
      totalPayrollDeduction: string | number;
      totalDisbursed: string | number;
      totalFee: string | number;
      pendingPayrollDeduction: string | number;
    }>(employeeId, period, period + "-15", period + "-15");

  const totalUsedThisMonth = Number(summaryRes?.totalUsed || 0);
  const totalPayrollDeductionThisMonth = Number(summaryRes?.totalPayrollDeduction || 0);
  const totalDisbursedThisMonth = Number(summaryRes?.totalDisbursed || 0);
  const totalFeeThisMonth = Number(summaryRes?.totalFee || 0);
  const pendingPayrollDeductionThisMonth = Number(summaryRes?.pendingPayrollDeduction || 0);
  const remainingQuota = Math.max(0, dailyAccumulatedLimit - totalUsedThisMonth);
  const feePercentage = emp.isMember ? EWA_MEMBER_FEE_PCT : EWA_NON_MEMBER_FEE_PCT;

  // Aggregation for previous period unsettled transactions (transition window between 25th cutoff and 28th payday)
  const previousPeriod = getPreviousPeriodMonth(period);
  const { cycleStartDateStr: prevCycleStartDate, cycleEndDateStr: prevCycleEndDate } = getPayrollCycleDates(previousPeriod, cutoffDay);

  const prevUnsettledRes = await db
    .query(
      `SELECT 
         COALESCE(SUM(COALESCE(total_payroll_deduction, amount + fee)), 0) as "previousUnsettledPayrollDeduction",
         COALESCE(SUM(amount), 0) as "previousUnsettledDisbursed",
         COALESCE(SUM(fee), 0) as "previousUnsettledFee"
       FROM withdrawal_requests
       WHERE employee_id = ? 
         AND (period_month = ? OR (pay_period_start <= ?::date AND pay_period_end >= ?::date))
         AND status IN ('transferred', 'DISBURSED')`
    )
    .get<{
      previousUnsettledPayrollDeduction: string | number;
      previousUnsettledDisbursed: string | number;
      previousUnsettledFee: string | number;
    }>(employeeId, previousPeriod, previousPeriod + "-15", previousPeriod + "-15");

  const previousUnsettledPayrollDeduction = Number(prevUnsettledRes?.previousUnsettledPayrollDeduction || 0);
  const previousUnsettledDisbursed = Number(prevUnsettledRes?.previousUnsettledDisbursed || 0);
  const previousUnsettledFee = Number(prevUnsettledRes?.previousUnsettledFee || 0);

  const isExpired = isContractExpired(emp.contractEndDate);
  const isZeroEffective = effectiveSalary <= 0;
  const isStatusActive = String(emp.status || "").toLowerCase() === "active";
  const isEligible = !isExpired && !isZeroEffective && isStatusActive;
  const ineligibilityReason = isExpired
    ? `Masa kontrak kerja telah berakhir pada ${String(emp.contractEndDate).slice(0, 10)}. Pengajuan EWA tidak dapat diproses.`
    : isZeroEffective
    ? `Gaji bersih setelah dipotong angsuran pinjaman koperasi (Rp ${coopLoanDeduction.toLocaleString('id-ID')}) adalah Rp 0, sehingga kuota EWA tidak tersedia.`
    : !isStatusActive
    ? 'Status karyawan tidak aktif.'
    : null;

  return {
    employeeId: emp.id,
    employeeName: emp.name,
    isMember: emp.isMember,
    periodMonth: period,
    baseSalary: emp.baseSalary,
    coopLoanDeduction,
    effectiveSalary,
    maxAllowedPercentage: EWA_MAX_PERCENTAGE,
    maxMonthlyLimit,
    currentDay: targetDate.getDate(),
    currentDayInCycle,
    totalDaysInCycle,
    cycleStartDate: cycleStartDateStr,
    cycleEndDate: cycleEndDateStr,
    cutoffDay,
    progressivePercentage,
    dailyAccumulatedLimit,
    totalUsedThisMonth,
    totalPayrollDeductionThisMonth,
    totalDisbursedThisMonth,
    totalFeeThisMonth,
    pendingPayrollDeductionThisMonth,
    previousUnsettledPayrollDeduction,
    previousUnsettledDisbursed,
    previousUnsettledFee,
    previousPeriodMonth: previousPeriod,
    previousCycleStartDate: prevCycleStartDate,
    previousCycleEndDate: prevCycleEndDate,
    remainingQuota: isEligible ? remainingQuota : 0,
    feePercentage,
    isEligible,
    ineligibilityReason,
    contractEndDate: emp.contractEndDate ? String(emp.contractEndDate).slice(0, 10) : null,
  };
}


export async function batchImportEmployees(
  db: Db,
  items: Array<{
    nip: string;
    nik?: string | null;
    name: string;
    email: string;
    phone?: string | null;
    department?: string | null;
    position?: string | null;
    baseSalary: number;
    bankName?: string | null;
    bankAccountNumber?: string | null;
    bankAccountName?: string | null;
    contractEndDate?: string | null;
  }>
): Promise<{ processedCount: number; errors: Array<{ index: number; nip: string; message: string }> }> {
  let processedCount = 0;
  const errors: Array<{ index: number; nip: string; message: string }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      const email = item.email.trim().toLowerCase();
      const nip = item.nip.trim();
      const name = item.name.trim();
      const cappedSalary = getCappedBaseSalary(item.baseSalary);
      const contractEndDate = item.contractEndDate ? item.contractEndDate.trim().slice(0, 10) : null;

      // Check if employee already exists by NIP or email
      const existing = await db
        .query("SELECT id FROM employees WHERE nip = ? OR LOWER(email) = ? LIMIT 1")
        .get<{ id: string | number }>(nip, email);

      if (existing) {
        await db.query(
          `UPDATE employees SET
            nik = ?, name = ?, email = ?, phone = ?, department = ?, position = ?,
            base_salary = ?, withdrawal_limit = ?, bank_name = ?, bank_account_number = ?, bank_account_holder = ?,
            contract_end_date = ?, updated_at = NOW()
           WHERE id = ?`
        ).run(
          item.nik || null,
          name,
          email,
          item.phone || null,
          item.department || null,
          item.position || null,
          cappedSalary,
          cappedSalary,
          item.bankName || null,
          item.bankAccountNumber || null,
          item.bankAccountName || name,
          contractEndDate,
          existing.id
        );
        await syncEmployeeMemberStatus(db, String(existing.id));
      } else {
        const res = await db.query(
          `INSERT INTO employees (
            employer_id, nip, nik, name, email, phone, department, position,
            base_salary, withdrawal_limit, bank_name, bank_account_number, bank_account_holder,
            contract_end_date, status, created_at, updated_at
          ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW()) RETURNING id`
        ).all(
          nip,
          item.nik || null,
          name,
          email,
          item.phone || null,
          item.department || null,
          item.position || null,
          cappedSalary,
          cappedSalary,
          item.bankName || null,
          item.bankAccountNumber || null,
          item.bankAccountName || name,
          contractEndDate
        );
        const newId = (res as any[])[0]?.id;
        if (newId) {
          await syncEmployeeMemberStatus(db, String(newId));
        }
      }
      processedCount++;
    } catch (err: any) {
      errors.push({
        index: i,
        nip: item.nip || `Baris ${i + 1}`,
        message: err.message || "Gagal memproses data karyawan",
      });
    }
  }

  return { processedCount, errors };
}


export async function getEwaEmployeesList(
  db: Db,
  options: {
    search?: string;
    status?: string;
    limit: number;
    offset: number;
  }
) {
  const { search = '', status = '', limit, offset } = options;
  const conditions: string[] = [];
  const params: any[] = [];

  if (search.trim()) {
    conditions.push('(LOWER(e.name) LIKE ? OR LOWER(e.nip) LIKE ? OR LOWER(e.email) LIKE ?)');
    const q = `%${search.trim().toLowerCase()}%`;
    params.push(q, q, q);
  }
  if (status) {
    conditions.push('LOWER(e.status) = LOWER(?)');
    params.push(status);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const totalRes = await db
    .query(`SELECT COUNT(*) as count FROM employees e ${whereClause}`)
    .get<any>(...params);
  const total = Number(totalRes?.count || 0);

  const rows = await db
    .query(
      `SELECT 
        e.id, e.nip, e.nik, e.name, e.email, e.phone, e.department, e.position,
        e.base_salary as "baseSalary", e.member_id as "memberId",
        CASE WHEN m.id IS NOT NULL THEN true ELSE COALESCE(e.is_member, false) END as "isMember",
        e.bank_name as "bankName", e.bank_account_number as "bankAccountNumber", e.bank_account_holder as "bankAccountName",
        e.status, e.contract_end_date as "contractEndDate", e.created_at as "createdAt", e.updated_at as "updatedAt"
       FROM employees e
       LEFT JOIN members m ON (
         m.id = e.member_id 
         OR (m.nik IS NOT NULL AND m.nik != '' AND e.nik IS NOT NULL AND e.nik != '' AND m.nik = e.nik)
         OR (m.email IS NOT NULL AND m.email != '' AND e.email IS NOT NULL AND e.email != '' AND LOWER(m.email) = LOWER(e.email))
       ) AND m.deletedAt IS NULL AND m.status = 'Aktif'
       ${whereClause}
       ORDER BY e.name ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const now = new Date();
  const currentPeriod = getCurrentPeriodMonth(now);
  const cutoffDay = getEwaPayrollCutoffDay();
  const { startDate, endDate, totalDaysInCycle } = getPayrollCycleDates(currentPeriod, cutoffDay);
  const targetUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const msPerDay = 1000 * 60 * 60 * 24;
  const clampedTargetTime = Math.min(endDate.getTime(), Math.max(startDate.getTime(), targetUtc));
  const currentDayInCycle = Math.round((clampedTargetTime - startDate.getTime()) / msPerDay) + 1;
  const progressiveRatio = Math.min(1, Math.max(0, currentDayInCycle / totalDaysInCycle));

  const items = await Promise.all(
    rows.map(async (r: any) => {
      const baseSalary = Number(r.baseSalary || 0);
      const coopLoanDeduction = await getMemberActiveMonthlyLoanInstallment(db, r.memberId, currentPeriod);
      const effectiveSalary = Math.max(0, baseSalary - coopLoanDeduction);
      const maxMonthlyLimit = Math.floor(effectiveSalary * 0.5);
      const dailyAccumulatedLimit = Math.floor(maxMonthlyLimit * progressiveRatio);
      return {
        ...r,
        baseSalary,
        coopLoanDeduction,
        effectiveSalary,
        dailyAccumulatedLimit,
        isMember: Boolean(r.isMember),
      };
    })
  );

  return { items, total };
}

export interface PromoteEmployeeItemInput {
  employeeId: string;
  nik?: string | null;
}

export interface PromoteEmployeesInput {
  items: PromoteEmployeeItemInput[];
  joinDate?: string;
  simpananPokok?: number;
  simpananWajib?: number;
  simpananSukarela?: number;
  reactivatePassive?: boolean;
}

export interface PromoteEmployeesResult {
  promotedCount: number;
  reactivatedCount: number;
  skippedCount: number;
  failedCount: number;
  results: Array<{
    employeeId: string;
    name: string;
    memberId: string;
    outcome: "promoted" | "reactivated" | "skipped";
    message?: string;
  }>;
  errors: Array<{
    employeeId: string;
    name?: string;
    message: string;
    statusCode?: number;
  }>;
}

/**
 * Promote one or more company employees ('Bukan Anggota') to Cooperative Members ('Anggota Koperasi').
 * Supports single or bulk promotion, optional NIK completion, and safe reactivation of 'Pasif' members (#346).
 */
export async function promoteEmployeesToMembers(
  db: Db,
  input: PromoteEmployeesInput,
  actor: string
): Promise<PromoteEmployeesResult> {
  const joinDate = input.joinDate?.trim() || new Date().toISOString().slice(0, 10);
  const simpananPokok = Number(input.simpananPokok || 0);
  const simpananWajib = Number(input.simpananWajib || 0);
  const simpananSukarela = Number(input.simpananSukarela || 0);
  const reactivatePassive = input.reactivatePassive !== false;

  const summary: PromoteEmployeesResult = {
    promotedCount: 0,
    reactivatedCount: 0,
    skippedCount: 0,
    failedCount: 0,
    results: [],
    errors: [],
  };

  for (const item of input.items) {
    let empName: string | undefined;
    try {
      const outcome = await db.transaction(async () => {
        const emp = await db
          .query(
            `SELECT id, nip, nik, name, email, phone, member_id, is_member, status
             FROM employees
             WHERE id = ? FOR UPDATE`
          )
          .get<{
            id: string;
            nip: string;
            nik?: string | null;
            name: string;
            email?: string | null;
            phone?: string | null;
            member_id?: string | null;
            is_member?: boolean | null;
            status: string;
          }>(item.employeeId);

        if (!emp) {
          throw new ServiceError("Data karyawan tidak ditemukan", 404);
        }

        empName = emp.name;

        if (String(emp.status || "").toLowerCase() !== "active") {
          throw new ServiceError(
            `Karyawan ${emp.name} berstatus '${emp.status}' (hanya karyawan aktif yang dapat dipromosikan)`,
            400
          );
        }

        const overrideNik = item.nik != null ? String(item.nik).trim() : "";
        const existingNik = emp.nik != null ? String(emp.nik).trim() : "";
        const resolvedNik = overrideNik || existingNik || null;

        if (resolvedNik && !/^\d{16}$/.test(resolvedNik)) {
          throw new ServiceError(`NIK untuk ${emp.name} harus terdiri dari 16 digit angka`, 400);
        }

        if (overrideNik && overrideNik !== existingNik) {
          await db.run(
            `UPDATE employees SET nik = ?, updated_at = NOW() WHERE id = ?`,
            [overrideNik, emp.id]
          );
        }

        const resolvedEmail =
          emp.email != null && String(emp.email).trim() !== ""
            ? String(emp.email).trim().toLowerCase()
            : null;

        // Check if a member row already exists (active or passive) by member_id, nik, or email
        const matchConditions: string[] = [];
        const matchParams: unknown[] = [];

        if (emp.member_id) {
          matchConditions.push("id = ?");
          matchParams.push(emp.member_id);
        }
        if (resolvedNik) {
          matchConditions.push("(nik IS NOT NULL AND nik != '' AND nik = ?)");
          matchParams.push(resolvedNik);
        }
        if (resolvedEmail) {
          matchConditions.push("(email IS NOT NULL AND email != '' AND LOWER(email) = ?)");
          matchParams.push(resolvedEmail);
        }

        let existingMember: {
          id: string;
          status: string;
          nik?: string | null;
          email?: string | null;
        } | null = null;

        if (matchConditions.length > 0) {
          existingMember = await db
            .query(
              `SELECT id, status, nik, email
               FROM members
               WHERE (${matchConditions.join(" OR ")}) AND deletedAt IS NULL
               LIMIT 1`
            )
            .get<{
              id: string;
              status: string;
              nik?: string | null;
              email?: string | null;
            }>(...matchParams);
        }

        if (existingMember) {
          if (String(existingMember.status).toLowerCase() === "aktif") {
            await syncEmployeeCoopMembership(
              db,
              existingMember.id,
              existingMember.nik || resolvedNik,
              existingMember.email || resolvedEmail,
              true
            );
            return {
              employeeId: emp.id,
              name: emp.name,
              memberId: existingMember.id,
              outcome: "skipped" as const,
              message: "Sudah terdaftar sebagai anggota aktif",
            };
          }

          if (!reactivatePassive) {
            throw new ServiceError(
              `Karyawan ${emp.name} sebelumnya terdaftar sebagai anggota Pasif`,
              409
            );
          }

          // Reactivate passive member safely without 409 duplicate conflict
          const rawPhone = emp.phone ? String(emp.phone).trim() : null;
          const validPhone =
            rawPhone && rawPhone.replace(/\D/g, "").length >= 8 && rawPhone.replace(/\D/g, "").length <= 15
              ? rawPhone
              : null;

          await db.run(
            `UPDATE members
             SET status = 'Aktif',
                 joinDate = ?,
                 nik = COALESCE(NULLIF(nik, ''), ?),
                 phone = COALESCE(NULLIF(phone, ''), ?),
                 email = COALESCE(NULLIF(email, ''), ?)
             WHERE id = ?`,
            [joinDate, resolvedNik, validPhone, resolvedEmail, existingMember.id]
          );

          await syncEmployeeCoopMembership(
            db,
            existingMember.id,
            resolvedNik || existingMember.nik,
            resolvedEmail || existingMember.email,
            true
          );

          return {
            employeeId: emp.id,
            name: emp.name,
            memberId: existingMember.id,
            outcome: "reactivated" as const,
          };
        }

        // Create new cooperative member (auto-sets portal email & syncs employees)
        const rawPhone = emp.phone ? String(emp.phone).trim() : null;
        const validPhone =
          rawPhone && rawPhone.replace(/\D/g, "").length >= 8 && rawPhone.replace(/\D/g, "").length <= 15
            ? rawPhone
            : undefined;

        const created = await createMember(
          db,
          {
            name: emp.name,
            role: "Anggota",
            status: "Aktif",
            joinDate,
            nik: resolvedNik || undefined,
            phone: validPhone,
            email: resolvedEmail || undefined,
            simpananPokok,
            simpananWajib,
            simpananSukarela,
          },
          actor
        );

        return {
          employeeId: emp.id,
          name: emp.name,
          memberId: created.id,
          outcome: "promoted" as const,
        };
      })();

      if (outcome.outcome === "promoted") summary.promotedCount += 1;
      else if (outcome.outcome === "reactivated") summary.reactivatedCount += 1;
      else summary.skippedCount += 1;

      summary.results.push(outcome);
    } catch (err: any) {
      summary.failedCount += 1;
      summary.errors.push({
        employeeId: item.employeeId,
        name: empName,
        message: err?.message || "Gagal mempromosikan karyawan",
        statusCode: err?.statusCode || 400,
      });
    }
  }

  return summary;
}

