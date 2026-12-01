import type { Db } from "../../db";
import { ServiceError } from "../errors";
import { getLocalTodayYmd } from "../../lib/dates";

export async function getPayrollRecap(
  db: Db,
  periodMonth: string
): Promise<{
  periodMonth: string;
  totalEmployees: number;
  totalDisbursed: number;
  totalFee: number;
  totalDeduction: number;
  isFullySettled: boolean;
  items: Array<{
    employeeId: string;
    nip: string;
    nik?: string | null;
    name: string;
    department?: string | null;
    isMember: boolean;
    txCount?: number;
    totalAdvances: number;
    totalFee: number;
    totalDeduction: number;
    status: string;
  }>;
}> {
  const rows = await db
    .query(
      `SELECT 
        e.id as "employeeId", e.nip, e.nik, e.name, e.department,
        CASE WHEN m.id IS NOT NULL THEN true ELSE COALESCE(e.is_member, false) END as "isMember",
        COUNT(r.id) as "txCount",
        SUM(r.amount) as "totalAdvances",
        SUM(r.fee) as "totalFee",
        SUM(COALESCE(r.total_payroll_deduction, r.amount + r.fee)) as "totalDeduction",
        MIN(CASE WHEN r.status = 'transferred' THEN 'DISBURSED' WHEN r.status = 'settled' THEN 'PAID_SETTLED' ELSE UPPER(r.status) END) as "status"
       FROM withdrawal_requests r
       JOIN employees e ON r.employee_id = e.id
       LEFT JOIN members m ON (
         m.id = e.member_id 
         OR (m.nik IS NOT NULL AND m.nik != '' AND e.nik IS NOT NULL AND e.nik != '' AND m.nik = e.nik)
         OR (m.email IS NOT NULL AND m.email != '' AND e.email IS NOT NULL AND e.email != '' AND LOWER(m.email) = LOWER(e.email))
       ) AND m.deletedAt IS NULL AND m.status = 'Aktif'
       WHERE (r.period_month = ? OR (r.pay_period_start <= ?::date AND r.pay_period_end >= ?::date)) 
         AND r.status IN ('transferred', 'DISBURSED', 'settled', 'PAID_SETTLED')
       GROUP BY e.id, e.nip, e.nik, e.name, e.department, e.is_member, m.id
       ORDER BY e.name ASC`
    )
    .all(periodMonth, periodMonth + "-15", periodMonth + "-15");

  const items = rows.map((r: any) => ({
    employeeId: r.employeeId,
    nip: r.nip,
    nik: r.nik || null,
    name: r.name,
    department: r.department,
    isMember: Boolean(r.isMember),
    txCount: Number(r.txCount || 1),
    totalAdvances: Number(r.totalAdvances || 0),
    totalFee: Number(r.totalFee || 0),
    totalDeduction: Number(r.totalDeduction || 0),
    status: r.status,
  }));

  const totalEmployees = items.length;
  const totalDisbursed = items.reduce((sum, item) => sum + item.totalAdvances, 0);
  const totalFee = items.reduce((sum, item) => sum + item.totalFee, 0);
  const totalDeduction = items.reduce((sum, item) => sum + item.totalDeduction, 0);

  const unsettledCount = await db
    .query(
      `SELECT COUNT(*) as count FROM withdrawal_requests 
       WHERE (period_month = ? OR (pay_period_start <= ?::date AND pay_period_end >= ?::date)) 
         AND status IN ('transferred', 'DISBURSED')`
    )
    .get<any>(periodMonth, periodMonth + "-15", periodMonth + "-15");

  const isFullySettled = Number(unsettledCount?.count || 0) === 0 && totalEmployees > 0;

  return {
    periodMonth,
    totalEmployees,
    totalDisbursed,
    totalFee,
    totalDeduction,
    isFullySettled,
    items,
  };
}

export async function settlePayroll(
  db: Db,
  periodMonth: string,
  adminId?: string,
  targetAccountId?: string,
  transactionDate?: string
): Promise<{ settledCount: number; totalSettledAmount: number }> {
  const recap = await getPayrollRecap(db, periodMonth);
  if (recap.totalEmployees === 0) {
    throw new ServiceError(`Tidak ada potongan EWA untuk periode ${periodMonth}`, 400);
  }

  // Find target cash/bank account for receiving payroll payment from parent company
  let bankAccountId = targetAccountId;
  if (!bankAccountId) {
    const bankAcc = await db.query("SELECT id FROM accounts WHERE code = '11102' LIMIT 1").get<{ id: string }>();
    bankAccountId = bankAcc?.id;
  }
  const payrollReceivableAcc = await db
    .query("SELECT id FROM accounts WHERE code = '11301' LIMIT 1")
    .get<{ id: string }>();

  let journalEntryId: string | null = null;
  const totalAmount = recap.totalDeduction;

  if (bankAccountId && payrollReceivableAcc?.id && totalAmount > 0) {
    journalEntryId = crypto.randomUUID();
    const effectiveDate = transactionDate || getLocalTodayYmd();

    // Auto-journal is recorded by System (created_by: NULL) consistent with other auto-journals
    await db.query(
      `INSERT INTO journal_entries (id, transaction_date, description, reference_type, reference_id, created_by, created_at)
       VALUES (?, ?, ?, 'ewa_payroll_settlement', ?, NULL, NOW())`
    ).run(
      journalEntryId,
      effectiveDate,
      `Pelunasan Payroll Potong Gaji EWA Periode ${periodMonth} (${recap.totalEmployees} Karyawan)`,
      periodMonth
    );

    // Dr. Kas / Bank (penerimaan uang pelunasan dari holding company)
    await db.query(
      `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, description)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(
      crypto.randomUUID(),
      journalEntryId,
      bankAccountId,
      totalAmount,
      `Penerimaan Pelunasan Payroll EWA Periode ${periodMonth}`
    );

    // Cr. Piutang Potong Gaji (Payroll)
    await db.query(
      `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, description)
       VALUES (?, ?, ?, 0, ?, ?)`
    ).run(
      crypto.randomUUID(),
      journalEntryId,
      payrollReceivableAcc.id,
      totalAmount,
      `Pelunasan Piutang Payroll EWA Periode ${periodMonth}`
    );
  }

  // Update all transferred/DISBURSED requests in period to settled
  await db.query(
    `UPDATE withdrawal_requests 
     SET status = 'settled', settled_at = NOW(), updated_at = NOW() 
     WHERE (period_month = ? OR (pay_period_start <= ?::date AND pay_period_end >= ?::date)) 
       AND status IN ('transferred', 'DISBURSED')`
  ).run(periodMonth, periodMonth + "-15", periodMonth + "-15");

  return {
    settledCount: recap.totalEmployees,
    totalSettledAmount: totalAmount,
  };
}

/**
 * Resolves and caps the base salary for EWA.
 * If EWA_MAX_BASE_SALARY environment variable is set (e.g. 10000000),
 * base salary will be capped at that value so that very high salaries are not disclosed to cooperative admins.
 */
