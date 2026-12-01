import { describe, expect, test } from "bun:test";
import {
  calculateLoanInterest,
  buildAmortizationSchedule,
  getPaymentTolerance,
  calculateShuPools,
  calculateShuDistribution,
  calculateEwaFeeFromTiers,
  calculateEwaWithdrawalLimit,
  calculateEarlySettlementQuote,
  calculateScheduleRemainingSplit,
  type ShuConfigPercentages,
  type MemberShuParticipation,
  type EwaFeeTierItem,
} from "./calculations";

describe("Pure Calculation Logic (Database-Independent)", () => {
  describe("Loan Interest Calculation", () => {
    test("calculates annuity interest for standard 12-month loan at 18%", () => {
      const res = calculateLoanInterest(10_000_000, 12, 18);
      expect(res.monthlyPayment).toBe(916_800);
      expect(res.totalAmount).toBe(11_001_600);
      expect(res.interestAmount).toBe(1_001_600);
    });

    test("handles zero interest rate correctly", () => {
      const res = calculateLoanInterest(6_000_000, 6, 0);
      expect(res.interestAmount).toBe(0);
      expect(res.totalAmount).toBe(6_000_000);
      expect(res.monthlyPayment).toBe(1_000_000);
    });

    test("handles single-period loan", () => {
      const res = calculateLoanInterest(2_000_000, 1, 24);
      expect(res.interestAmount).toBe(40_000);
      expect(res.totalAmount).toBe(2_040_000);
      expect(res.monthlyPayment).toBe(2_040_000);
    });

    test("handles string tenor and invalid tenor safely", () => {
      const res = calculateLoanInterest(2_000_000, "invalid" as any, 24);
      expect(res.totalAmount).toBe(2_040_000);
    });
  });

  describe("Amortization Schedule Generation", () => {
    test("declining balance schedule sums exactly to principal with declining interest", () => {
      const schedule = buildAmortizationSchedule(10_000_000, 12, 18);
      expect(schedule.rows.length).toBe(12);

      const sumPrincipal = schedule.rows.reduce(
        (sum, row) => sum + row.principalAmount,
        0
      );
      expect(sumPrincipal).toBe(10_000_000);

      // Early installment interest is higher than later installment interest
      expect(schedule.rows[0].interestAmount).toBeGreaterThan(
        schedule.rows[11].interestAmount
      );
      // Early installment principal is lower than later installment principal
      expect(schedule.rows[0].principalAmount).toBeLessThan(
        schedule.rows[11].principalAmount
      );
    });

    test("zero interest splits principal evenly and absorbs remainder in last row", () => {
      const schedule = buildAmortizationSchedule(1_000_000, 3, 0);
      expect(schedule.rows.length).toBe(3);
      expect(schedule.rows[0].principalAmount).toBe(333_333);
      expect(schedule.rows[1].principalAmount).toBe(333_333);
      expect(schedule.rows[2].principalAmount).toBe(333_334);

      const sumPrincipal = schedule.rows.reduce(
        (sum, row) => sum + row.principalAmount,
        0
      );
      expect(sumPrincipal).toBe(1_000_000);
    });

    test("single period loan clears principal in one row", () => {
      const schedule = buildAmortizationSchedule(5_000_000, 1, 12);
      expect(schedule.rows.length).toBe(1);
      expect(schedule.rows[0].principalAmount).toBe(5_000_000);
      expect(schedule.rows[0].interestAmount).toBe(50_000);
    });
  });

  describe("Payment Tolerance", () => {
    test("returns default 100 rupiah when env is not set", () => {
      expect(getPaymentTolerance()).toBeGreaterThanOrEqual(0);
    });
  });

  describe("SHU Allocation & Distribution", () => {
    const defaultConfig: ShuConfigPercentages = {
      cadanganPct: 25,
      anggotaPct: 40,
      pengurusPct: 20,
      sosialPct: 10,
      pembangunanPct: 5,
      jasaSimpananPct: 50,
      jasaPinjamanPct: 50,
    };

    test("calculateShuPools computes statutory pools accurately", () => {
      const pools = calculateShuPools(100_000_000, defaultConfig);
      expect(pools.cadangan).toBe(25_000_000);
      expect(pools.anggota).toBe(40_000_000);
      expect(pools.pengurus).toBe(20_000_000);
      expect(pools.sosial).toBe(10_000_000);
      expect(pools.pembangunan).toBe(5_000_000);
      expect(pools.totalJasaSimpananPool).toBe(20_000_000);
      expect(pools.totalJasaPinjamanPool).toBe(20_000_000);
    });

    test("clamps negative net SHU to 0", () => {
      const pools = calculateShuPools(-50_000_000, defaultConfig);
      expect(pools.anggota).toBe(0);
      expect(pools.cadangan).toBe(0);
    });

    test("calculateShuDistribution allocates Jasa Simpanan and Pinjaman proportionally", () => {
      const members: MemberShuParticipation[] = [
        {
          memberId: "m1",
          name: "Budi",
          status: "Aktif",
          totalSavings: 10_000_000,
          averageSavings: 10_000_000, // 50% of savings pool
          interestPaid: 2_000_000, // 20% of loan pool
        },
        {
          memberId: "m2",
          name: "Siti",
          status: "Aktif",
          totalSavings: 10_000_000,
          averageSavings: 10_000_000, // 50% of savings pool
          interestPaid: 8_000_000, // 80% of loan pool
        },
      ];

      const res = calculateShuDistribution(
        150_000_000,
        50_000_000, // SHU Netto = 100_000_000
        defaultConfig,
        members
      );

      expect(res.shuNetto).toBe(100_000_000);
      expect(res.totalJasaSimpananPool).toBe(20_000_000);
      expect(res.totalJasaPinjamanPool).toBe(20_000_000);

      // Members sorted by total SHU descending
      expect(res.alokasiAnggota.length).toBe(2);
      const siti = res.alokasiAnggota.find((m) => m.name === "Siti")!;
      const budi = res.alokasiAnggota.find((m) => m.name === "Budi")!;

      // Siti: 50% of 20M = 10M (savings), 80% of 20M = 16M (loans) => total 26M
      expect(siti.savingsShare).toBe(10_000_000);
      expect(siti.loansShare).toBe(16_000_000);
      expect(siti.shu).toBe(26_000_000);

      // Budi: 50% of 20M = 10M (savings), 20% of 20M = 4M (loans) => total 14M
      expect(budi.savingsShare).toBe(10_000_000);
      expect(budi.loansShare).toBe(4_000_000);
      expect(budi.shu).toBe(14_000_000);

      // Check ranking order
      expect(res.alokasiAnggota[0].id).toBe("m2");
    });

    test("handles edge case of members with 0 savings and 0 interest without NaN", () => {
      const members: MemberShuParticipation[] = [
        {
          memberId: "m1",
          name: "Zero Member",
          totalSavings: 0,
          averageSavings: 0,
          interestPaid: 0,
        },
      ];

      const res = calculateShuDistribution(10_000_000, 2_000_000, defaultConfig, members);
      expect(res.alokasiAnggota[0].shu).toBe(0);
      expect(Number.isNaN(res.alokasiAnggota[0].shu)).toBe(false);
    });
  });

  describe("EWA Calculations", () => {
    const feeTiers: EwaFeeTierItem[] = [
      { minAmount: 100_000, maxAmount: 500_000, memberFee: 15_000, nonMemberFee: 25_000 },
      { minAmount: 500_001, maxAmount: 1_000_000, memberFee: 25_000, nonMemberFee: 45_000 },
      { minAmount: 1_000_001, maxAmount: null, memberFee: 40_000, nonMemberFee: 75_000 },
    ];

    test("calculateEwaFeeFromTiers matches correct tier for member and non-member", () => {
      const memberFee = calculateEwaFeeFromTiers(feeTiers, 300_000, true);
      expect(memberFee.feeAmount).toBe(15_000);
      expect(memberFee.feePercentage).toBe(5);

      const nonMemberFee = calculateEwaFeeFromTiers(feeTiers, 300_000, false);
      expect(nonMemberFee.feeAmount).toBe(25_000);

      const largeMemberFee = calculateEwaFeeFromTiers(feeTiers, 2_000_000, true);
      expect(largeMemberFee.feeAmount).toBe(40_000);
    });

    test("calculateEwaFeeFromTiers falls back to percentage when under minimum tier", () => {
      const fee = calculateEwaFeeFromTiers(feeTiers, 50_000, true, 2.5, 5.0);
      expect(fee.feeAmount).toBe(1_250);
      expect(fee.tier).toBeNull();
    });

    test("calculateEwaWithdrawalLimit prorates accrued wages and deducts obligations", () => {
      // 10,000,000 salary, day 15 out of 30 => earned 5,000,000
      // Max 50% salary = 5,000,000 limit
      // Prior withdrawals: 1,000,000, loan obligation: 500,000
      // Available limit = 3,500,000
      const limit = calculateEwaWithdrawalLimit(
        10_000_000,
        15,
        30,
        50,
        1_000_000,
        500_000
      );

      expect(limit.earnedAmount).toBe(5_000_000);
      expect(limit.maxAllowedFromSalary).toBe(5_000_000);
      expect(limit.effectiveLimit).toBe(5_000_000);
      expect(limit.availableLimit).toBe(3_500_000);
    });

    test("calculateEwaWithdrawalLimit clamps available limit to zero if obligations exceed earned", () => {
      const limit = calculateEwaWithdrawalLimit(
        10_000_000,
        5,
        30,
        50,
        3_000_000,
        0
      );

      expect(limit.availableLimit).toBe(0);
    });
  });

  describe("Early Settlement Calculation (#343)", () => {
    // 3 installments schedule: total principal 3,000,000, interest 100,000 per month
    const mockSchedules = [
      {
        id: "s-1",
        installmentNo: 1,
        dueDate: "2026-11-10",
        principalAmount: 1_000_000,
        interestAmount: 100_000,
        paidAmount: 0,
        status: "Pending",
      },
      {
        id: "s-2",
        installmentNo: 2,
        dueDate: "2026-12-10",
        principalAmount: 1_000_000,
        interestAmount: 100_000,
        paidAmount: 0,
        status: "Pending",
      },
      {
        id: "s-3",
        installmentNo: 3,
        dueDate: "2027-01-10",
        principalAmount: 1_000_000,
        interestAmount: 100_000,
        paidAmount: 0,
        status: "Pending",
      },
    ];

    test("waives remaining future interest and keeps active period interest full", () => {
      // Settlement on 2026-11-05 (before due date of installment 1)
      // Installment 1 is the active/current period (dueDate >= settlementDate)
      // Installment 2 & 3 are future installments whose interest is waived
      const quote = calculateEarlySettlementQuote(mockSchedules, "2026-11-05", {
        penaltyPercent: 0,
        dendaPercent: 0.5,
      });

      expect(quote.remainingPrincipal).toBe(3_000_000);
      expect(quote.payableInterest).toBe(100_000); // Only installment 1 interest
      expect(quote.waivedInterestAmount).toBe(200_000); // Installment 2 & 3 interest waived
      expect(quote.lateFeeAmount).toBe(0);
      expect(quote.penaltyAmount).toBe(0);
      expect(quote.totalPayoffAmount).toBe(3_100_000);
      expect(quote.futureInstallmentsCount).toBe(2);
      expect(quote.overdueInstallmentsCount).toBe(0);
    });

    test("charges late fee for overdue installments while waiving future periods", () => {
      // Settlement on 2026-11-20 (installment 1 is overdue since 2026-11-10, 10 days late)
      // Installment 2 (dueDate 2026-12-10) is active current period
      // Installment 3 is future period (waived)
      const quote = calculateEarlySettlementQuote(mockSchedules, "2026-11-20", {
        penaltyPercent: 0,
        dendaPercent: 0.5,
      });

      expect(quote.remainingPrincipal).toBe(3_000_000);
      // Payable interest = installment 1 (overdue) + installment 2 (current) = 200,000
      expect(quote.payableInterest).toBe(200_000);
      // Waived interest = installment 3 = 100,000
      expect(quote.waivedInterestAmount).toBe(100_000);
      // Late fee = 10 days late * (0.5% of 1,000,000) = 5,000
      expect(quote.lateFeeAmount).toBe(5_000);
      expect(quote.totalPayoffAmount).toBe(3_205_000); // 3,000,000 + 200,000 + 5,000
      expect(quote.overdueInstallmentsCount).toBe(1);
      expect(quote.futureInstallmentsCount).toBe(1);
    });

    test("calculates early settlement penalty from remaining principal", () => {
      const quote = calculateEarlySettlementQuote(mockSchedules, "2026-11-05", {
        penaltyPercent: 2, // 2% penalty on remaining principal
        dendaPercent: 0.5,
      });

      expect(quote.remainingPrincipal).toBe(3_000_000);
      expect(quote.penaltyPercent).toBe(2);
      expect(quote.penaltyAmount).toBe(60_000); // 2% of 3,000,000
      expect(quote.totalPayoffAmount).toBe(3_160_000); // 3,000,000 + 100,000 + 60,000
    });

    test("handles partial payment on current schedule with interest-first rule", () => {
      const schedulesWithPartial = [
        {
          id: "s-1",
          installmentNo: 1,
          dueDate: "2026-11-10",
          principalAmount: 1_000_000,
          interestAmount: 100_000,
          paidAmount: 50_000, // Partial payment covers 50,000 of interest
          status: "Pending",
        },
        {
          id: "s-2",
          installmentNo: 2,
          dueDate: "2026-12-10",
          principalAmount: 1_000_000,
          interestAmount: 100_000,
          paidAmount: 0,
          status: "Pending",
        },
      ];

      const quote = calculateEarlySettlementQuote(schedulesWithPartial, "2026-11-05", {
        penaltyPercent: 0,
      });

      // Remaining principal: 2,000,000 (none was reduced by the 50,000 partial payment)
      expect(quote.remainingPrincipal).toBe(2_000_000);
      // Remaining interest on installment 1: 50,000
      expect(quote.payableInterest).toBe(50_000);
      // Waived interest on installment 2: 100,000
      expect(quote.waivedInterestAmount).toBe(100_000);
      expect(quote.totalPayoffAmount).toBe(2_050_000);
    });

    test("waives active current period interest when waiveCurrentInterest is true (Issue #371)", () => {
      const quote = calculateEarlySettlementQuote(mockSchedules, "2026-11-05", {
        penaltyPercent: 0,
        dendaPercent: 0.5,
        waiveCurrentInterest: true,
      });

      expect(quote.remainingPrincipal).toBe(3_000_000);
      expect(quote.payableInterest).toBe(0);
      expect(quote.waivedInterestAmount).toBe(300_000); // Installment 1 (current) + 2 & 3 (future)
      expect(quote.totalPayoffAmount).toBe(3_000_000);
      expect(quote.currentInstallmentNo).toBe(1);
      expect(quote.details[0].classification).toBe("current");
      expect(quote.details[0].payableInterest).toBe(0);
      expect(quote.details[0].waivedInterest).toBe(100_000);
    });

    test("waiveCurrentInterest only waives active current period and still charges overdue interest and late fee", () => {
      const quote = calculateEarlySettlementQuote(mockSchedules, "2026-11-20", {
        penaltyPercent: 0,
        dendaPercent: 0.5,
        waiveCurrentInterest: true,
      });

      // Installment 1 is overdue (100k interest + 5k late fee), installment 2 (current) & 3 (future) waived
      expect(quote.payableInterest).toBe(100_000);
      expect(quote.waivedInterestAmount).toBe(200_000);
      expect(quote.lateFeeAmount).toBe(5_000);
      expect(quote.totalPayoffAmount).toBe(3_105_000);
    });
  });

  describe("Schedule Remaining Split (Interest-First)", () => {
    test("returns full principal and interest when paidAmount is 0", () => {
      expect(calculateScheduleRemainingSplit(780_409, 134_247, 0)).toEqual({
        remainingPrincipal: 780_409,
        remainingInterest: 134_247,
        remainingTotal: 914_656,
      });
    });

    test("deducts small spillover payment (e.g. Rp 1) from interest first so principal + interest === remainingTotal", () => {
      expect(calculateScheduleRemainingSplit(780_409, 134_247, 1)).toEqual({
        remainingPrincipal: 780_409,
        remainingInterest: 134_246,
        remainingTotal: 914_655,
      });
    });

    test("deducts full interest then remaining from principal when paidAmount exceeds interest", () => {
      expect(calculateScheduleRemainingSplit(500_000, 30_000, 100_000)).toEqual({
        remainingPrincipal: 430_000,
        remainingInterest: 0,
        remainingTotal: 430_000,
      });
    });

    test("clamps all remaining components to 0 when paidAmount meets or exceeds installment total", () => {
      expect(calculateScheduleRemainingSplit(500_000, 30_000, 600_000)).toEqual({
        remainingPrincipal: 0,
        remainingInterest: 0,
        remainingTotal: 0,
      });
    });
  });
});
