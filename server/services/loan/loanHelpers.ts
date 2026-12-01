import type { Db } from "../../db";
import type { LoanRow } from "../../db/entities";
import { ServiceError } from "../errors";
import {
  calculateLoanInterest,
  getPaymentTolerance,
  buildAmortizationSchedule,
  calculateEarlySettlementQuote,
  type AmortizationRow,
  type EarlySettlementQuote,
  type EarlySettlementScheduleInput,
} from "../../lib/calculations";

export {
  calculateLoanInterest,
  getPaymentTolerance,
  buildAmortizationSchedule,
  calculateEarlySettlementQuote,
  type AmortizationRow,
  type EarlySettlementQuote,
  type EarlySettlementScheduleInput,
};

export async function getBungaRatePercent(database: Db): Promise<number> {
  const bungaSetting = await database
    .query("SELECT value FROM settings WHERE key = 'bungaPinjaman'")
    .get<{ value: string }>();
  return parseFloat(bungaSetting?.value || "0");
}

export async function resolveLoanTotalAmount(database: Db, loan: LoanRow): Promise<number> {
  if (loan.approvedAt && loan.totalAmount !== null) {
    return Number(loan.totalAmount);
  }

  const bungaRate = await getBungaRatePercent(database);
  return calculateLoanInterest(loan.amount, loan.tenor, bungaRate).totalAmount;
}

export function enrichLoanForList(loan: LoanRow & { paidAmount?: number }, bungaRate: number) {
  if (loan.approvedAt && loan.totalAmount !== null) {
    return {
      ...loan,
      interestAmount: loan.interestAmount,
      totalAmount: loan.totalAmount,
    };
  }

  const { interestAmount, totalAmount } = calculateLoanInterest(loan.amount, loan.tenor, bungaRate);
  return {
    ...loan,
    interestAmount,
    totalAmount,
  };
}

export function assertEditableApprovedLoan(loan: LoanRow | null): asserts loan is LoanRow {
  if (!loan || loan.deletedAt) {
    throw new ServiceError("Loan not found", 404);
  }
  if (loan.earlySettledAt) {
    throw new ServiceError("Jadwal angsuran tidak dapat diubah karena pinjaman telah dilunasi dipercepat", 400);
  }
  if (loan.status !== "Disetujui" && loan.status !== "Lunas" && loan.status !== "Macet") {
    throw new ServiceError("Jadwal hanya bisa diubah untuk pinjaman yang sudah disetujui", 400);
  }
}
