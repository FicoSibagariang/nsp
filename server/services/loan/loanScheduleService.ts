import type { Db } from "../../db";
import type { LoanRow, LoanScheduleRow } from "../../db/entities";
import { addMonthsYmd, generateLoanDueDates } from "../../lib/dates";
import { ServiceError } from "../errors";
import { buildAmortizationSchedule } from "../../lib/calculations";
import { assertEditableApprovedLoan, getBungaRatePercent } from "./loanHelpers";
import { rebuildLoanPaymentAllocations } from "./loanPaymentService";

/**
 * Write (or replace) installment rows for a loan using annuity amortization.
 * Does not touch loan_payments; call rebuildLoanPaymentAllocations after replace.
 */
async function writeInstallmentSchedule(
  database: Db,
  loan: { id: string; amount: number; tenor: string | number; createdAt?: string | null },
  bungaRatePercent: number,
  options?: { firstInstallmentDate?: string; replaceExisting?: boolean }
): Promise<ReturnType<typeof buildAmortizationSchedule>> {
  const schedule = buildAmortizationSchedule(loan.amount, loan.tenor, bungaRatePercent);
  const tenorMonths = schedule.rows.length;

  await database.run(
    `UPDATE loans SET interestRate = ?, monthlyPayment = ?, totalAmount = ?, interestAmount = ? WHERE id = ?`,
    [bungaRatePercent, schedule.monthlyPayment, schedule.totalAmount, schedule.interestAmount, loan.id]
  );

  if (options?.replaceExisting) {
    await database.run(`DELETE FROM loan_schedules WHERE loanId = ?`, [loan.id]);
  }

  // Determine installment due dates
  let dueDates: string[] = [];
  if (options?.firstInstallmentDate) {
    dueDates = generateLoanDueDates(options.firstInstallmentDate, tenorMonths);
  } else {
    // Base schedule on loan createdAt so backdated loans get historical due dates
    let baseDate = loan.createdAt ? new Date(loan.createdAt) : new Date();
    if (Number.isNaN(baseDate.getTime())) {
      baseDate = new Date();
    }
    for (const row of schedule.rows) {
      dueDates.push(addMonthsYmd(baseDate, row.installmentNo));
    }
  }

  for (let i = 0; i < schedule.rows.length; i++) {
    const row = schedule.rows[i];
    const dueDate = dueDates[i];

    await database.run(
      `
      INSERT INTO loan_schedules (id, loanId, installmentNo, dueDate, principalAmount, interestAmount, paidAmount, status)
      VALUES (?, ?, ?, ?, ?, ?, 0, 'Pending')
      ON CONFLICT (loanId, installmentNo) DO NOTHING
    `,
      [
        `${loan.id}-${row.installmentNo}`,
        loan.id,
        row.installmentNo,
        dueDate,
        row.principalAmount,
        row.interestAmount,
      ]
    );
  }

  await database.run(`UPDATE loans SET scheduleGenerated = TRUE, totalInstallments = ? WHERE id = ?`, [
    tenorMonths,
    loan.id,
  ]);

  return schedule;
}

export async function generateInstallmentSchedule(
  database: Db,
  loan: { id: string; amount: number; tenor: string | number; createdAt?: string | null },
  bungaRatePercent: number,
  _interestAmount: number,
  _totalAmount: number,
  options?: { firstInstallmentDate?: string; replaceExisting?: boolean }
): Promise<void> {
  await writeInstallmentSchedule(database, loan, bungaRatePercent, options);
}

export type ScheduleRowInput = {
  installmentNo: number;
  dueDate: string;
  principalAmount: number;
  interestAmount: number;
};

export async function getLoanSchedule(
  database: Db,
  loanId: string
): Promise<LoanScheduleRow[]> {
  const loan = await database.query("SELECT id FROM loans WHERE id = ? AND deletedAt IS NULL").get(loanId);
  if (!loan) {
    throw new ServiceError("Loan not found", 404);
  }
  return database
    .query(
      `SELECT id, loanId, installmentNo, dueDate, principalAmount, interestAmount, paidAmount, status, lateFee, paidAt
       FROM loan_schedules WHERE loanId = ? ORDER BY installmentNo ASC`
    )
    .all<LoanScheduleRow>(loanId);
}

/**
 * Rebuild schedule with annuity formula.
 * Preserves loan_payments and re-allocates them onto the new schedule.
 * @param options.interestRate — override rate (% p.a.); else uses loan snapshot / global setting
 */
export async function regenerateLoanInstallmentSchedule(
  database: Db,
  loanId: string,
  options?: { interestRate?: number }
): Promise<{ rows: number; monthlyPayment: number; interestRate: number; totalAmount: number }> {
  return database.transaction(async () => {
    const loan = await database.query("SELECT * FROM loans WHERE id = ?").get<LoanRow>(loanId);
    assertEditableApprovedLoan(loan);

    let bungaRatePercent: number;
    if (options?.interestRate != null && Number.isFinite(options.interestRate)) {
      bungaRatePercent = Number(options.interestRate);
    } else {
      const snapRate = loan.interestRate != null ? Number(loan.interestRate) : NaN;
      bungaRatePercent = Number.isFinite(snapRate)
        ? snapRate
        : await getBungaRatePercent(database);
    }

    // Prefer disbursement/approval date for due-date base
    const baseIso = loan.approvedAt || loan.createdAt;
    const schedule = await writeInstallmentSchedule(
      database,
      {
        id: loan.id,
        amount: Number(loan.amount),
        tenor: loan.tenor,
        createdAt: baseIso,
      },
      bungaRatePercent,
      { replaceExisting: true }
    );

    await rebuildLoanPaymentAllocations(database, loanId);

    return {
      rows: schedule.rows.length,
      monthlyPayment: schedule.monthlyPayment,
      interestRate: bungaRatePercent,
      totalAmount: schedule.totalAmount,
    };
  })();
}

/**
 * Replace installment schedule with manually provided rows.
 * Sum of principalAmount must equal loan principal. Re-allocates existing payments.
 */
export async function replaceLoanInstallmentSchedule(
  database: Db,
  loanId: string,
  rows: ScheduleRowInput[]
): Promise<{ rows: number; totalAmount: number; interestAmount: number }> {
  return database.transaction(async () => {
    const loan = await database.query("SELECT * FROM loans WHERE id = ?").get<LoanRow>(loanId);
    assertEditableApprovedLoan(loan);

    if (!rows.length) {
      throw new ServiceError("Jadwal angsuran tidak boleh kosong", 400);
    }

    const sorted = [...rows].sort((a, b) => a.installmentNo - b.installmentNo);
    for (let i = 0; i < sorted.length; i++) {
      const row = sorted[i];
      if (row.installmentNo !== i + 1) {
        throw new ServiceError(`Nomor cicilan harus berurutan 1…${sorted.length}`, 400);
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.dueDate)) {
        throw new ServiceError(`Format tanggal cicilan #${row.installmentNo} harus YYYY-MM-DD`, 400);
      }
      if (!Number.isFinite(row.principalAmount) || row.principalAmount < 0) {
        throw new ServiceError(`Pokok cicilan #${row.installmentNo} tidak valid`, 400);
      }
      if (!Number.isFinite(row.interestAmount) || row.interestAmount < 0) {
        throw new ServiceError(`Biaya admin cicilan #${row.installmentNo} tidak valid`, 400);
      }
    }

    const sumPrincipal = sorted.reduce((s, r) => s + Math.round(r.principalAmount), 0);
    const principal = Math.round(Number(loan.amount));
    if (sumPrincipal !== principal) {
      throw new ServiceError(
        `Jumlah pokok jadwal (${sumPrincipal}) harus sama dengan plafon pinjaman (${principal})`,
        400
      );
    }

    const sumInterest = sorted.reduce((s, r) => s + Math.round(r.interestAmount), 0);
    const totalAmount = sumPrincipal + sumInterest;
    const tenorMonths = sorted.length;
    const monthlyPayment = Math.ceil(totalAmount / tenorMonths);

    await database.run(`DELETE FROM loan_schedules WHERE loanId = ?`, [loanId]);

    for (const row of sorted) {
      await database.run(
        `
        INSERT INTO loan_schedules (id, loanId, installmentNo, dueDate, principalAmount, interestAmount, paidAmount, status)
        VALUES (?, ?, ?, ?, ?, ?, 0, 'Pending')
      `,
        [
          `${loanId}-${row.installmentNo}`,
          loanId,
          row.installmentNo,
          row.dueDate,
          Math.round(row.principalAmount),
          Math.round(row.interestAmount),
        ]
      );
    }

    // Keep interestRate snapshot as-is (manual edit may diverge from rate formula)
    await database.run(
      `UPDATE loans SET monthlyPayment = ?, totalAmount = ?, interestAmount = ?,
         scheduleGenerated = TRUE, totalInstallments = ?, tenor = ?
       WHERE id = ?`,
      [monthlyPayment, totalAmount, sumInterest, tenorMonths, tenorMonths, loanId]
    );

    await rebuildLoanPaymentAllocations(database, loanId);

    return { rows: tenorMonths, totalAmount, interestAmount: sumInterest };
  })();
}

/**
 * Regenerate schedules for all active approved/outstanding/paid-off loans.
 * Skips soft-deleted and pending/rejected applications.
 */
export async function regenerateAllLoanInstallmentSchedules(
  database: Db
): Promise<{ processed: number; loanIds: string[] }> {
  const loans = await database
    .query(
      `SELECT id FROM loans
       WHERE deletedAt IS NULL
         AND status IN ('Disetujui', 'Lunas', 'Macet')
       ORDER BY id ASC`
    )
    .all<{ id: string }>();

  const loanIds: string[] = [];
  for (const row of loans) {
    await regenerateLoanInstallmentSchedule(database, row.id);
    loanIds.push(row.id);
  }

  return { processed: loanIds.length, loanIds };
}


// ---------------------------------------------------------------------------
// Batch Schedule Import / Jadwal Angsuran (CSV)
// ---------------------------------------------------------------------------

export type BatchScheduleImportItem = {
  loan_id: string;
  cicilan_ke: number;
  tanggal_jatuh_tempo: string;
  pokok: number;
  bunga: number;
};

export type BatchScheduleImportResult = {
  processedCount: number;
  failedCount: number;
  errors: Array<{ identifier: string; message: string }>;
};

export async function batchImportSchedules(
  database: Db,
  items: BatchScheduleImportItem[]
): Promise<BatchScheduleImportResult> {
  let processedCount = 0;
  const errors: Array<{ identifier: string; message: string }> = [];

  // Group by loan_id
  const groups: Record<string, BatchScheduleImportItem[]> = {};
  for (const item of items) {
    if (!groups[item.loan_id]) {
      groups[item.loan_id] = [];
    }
    groups[item.loan_id].push(item);
  }

  for (const loanId of Object.keys(groups)) {
    const groupItems = groups[loanId];
    
    try {
      const loan = await database.query("SELECT * FROM loans WHERE id = ? AND deletedAt IS NULL").get<LoanRow>(loanId);
      if (!loan) {
        errors.push({ identifier: `Loan ${loanId}`, message: `Pinjaman dengan ID ${loanId} tidak ditemukan atau sudah dihapus` });
        continue;
      }

      const rows: ScheduleRowInput[] = groupItems.map((item) => ({
        installmentNo: item.cicilan_ke,
        dueDate: item.tanggal_jatuh_tempo,
        principalAmount: item.pokok,
        interestAmount: item.bunga,
      }));

      await replaceLoanInstallmentSchedule(database, loanId, rows);
      processedCount += rows.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memproses jadwal";
      errors.push({ identifier: `Loan ${loanId}`, message: msg });
    }
  }

  return { processedCount, failedCount: errors.length, errors };
}
