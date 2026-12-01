import type { Db } from "../../db";
import { calculateEwaFeeFromTiers } from "../../lib/calculations";
import type { EwaFeeTier } from "../../../shared/types";

export const EWA_MAX_PERCENTAGE = 50; // 50% from monthly base salary
export const EWA_MEMBER_FEE_PCT = 2.0; // 2.0% for Cooperative Members
export const EWA_NON_MEMBER_FEE_PCT = 3.5; // 3.5% for Non-Members

export async function getEwaFeeTiers(db: Db): Promise<EwaFeeTier[]> {
  const rows = await db
    .query(
      `SELECT 
        id, min_amount as "minAmount", max_amount as "maxAmount",
        member_fee as "memberFee", non_member_fee as "nonMemberFee",
        tier_order as "tierOrder", created_at as "createdAt", updated_at as "updatedAt"
       FROM ewa_fee_tiers
       ORDER BY tier_order ASC, min_amount ASC`
    )
    .all<any>();

  return rows.map((r) => ({
    id: r.id,
    minAmount: Number(r.minAmount),
    maxAmount: r.maxAmount != null ? Number(r.maxAmount) : null,
    memberFee: Number(r.memberFee),
    nonMemberFee: Number(r.nonMemberFee),
    tierOrder: Number(r.tierOrder || 1),
    createdAt: r.createdAt ? String(r.createdAt) : undefined,
    updatedAt: r.updatedAt ? String(r.updatedAt) : undefined,
  }));
}

export async function saveEwaFeeTiers(
  db: Db,
  tiers: Array<{
    id?: string;
    minAmount: number;
    maxAmount?: number | null;
    memberFee: number;
    nonMemberFee: number;
    tierOrder?: number;
  }>
): Promise<EwaFeeTier[]> {
  await db.transaction(async () => {
    // Delete existing
    await db.run("DELETE FROM ewa_fee_tiers");

    // Insert new
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const id = t.id || crypto.randomUUID();
      const order = t.tierOrder ?? (i + 1);
      const minAmount = Math.max(0, Number(t.minAmount || 0));
      const maxAmount = t.maxAmount != null ? Number(t.maxAmount) : null;
      const memberFee = Math.max(0, Number(t.memberFee || 0));
      const nonMemberFee = Math.max(0, Number(t.nonMemberFee || 0));

      await db.query(
        `INSERT INTO ewa_fee_tiers (id, min_amount, max_amount, member_fee, non_member_fee, tier_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`
      ).run(id, minAmount, maxAmount, memberFee, nonMemberFee, order);
    }
  })();

  return getEwaFeeTiers(db);
}

export async function calculateEwaFee(
  db: Db,
  requestedAmount: number,
  isMember: boolean
): Promise<{ feeAmount: number; feePercentage: number; tier: EwaFeeTier | null }> {
  const tiers = await getEwaFeeTiers(db);
  return calculateEwaFeeFromTiers(
    tiers,
    requestedAmount,
    isMember,
    EWA_MEMBER_FEE_PCT,
    EWA_NON_MEMBER_FEE_PCT
  );
}

export function getEwaPayrollCutoffDay(): number {
  const envVal =
    process.env.EWA_PAYROLL_CUTOFF_DAY ||
    (typeof Bun !== "undefined" ? Bun.env.EWA_PAYROLL_CUTOFF_DAY : undefined) ||
    process.env.VITE_EWA_PAYROLL_CUTOFF_DAY ||
    (typeof Bun !== "undefined" ? Bun.env.VITE_EWA_PAYROLL_CUTOFF_DAY : undefined);

  if (envVal !== undefined && envVal !== "") {
    const parsed = parseInt(String(envVal), 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 31) {
      return parsed;
    }
  }

  const startEnvVal =
    process.env.EWA_CYCLE_START_DAY ||
    (typeof Bun !== "undefined" ? Bun.env.EWA_CYCLE_START_DAY : undefined) ||
    process.env.VITE_EWA_CYCLE_START_DAY ||
    (typeof Bun !== "undefined" ? Bun.env.VITE_EWA_CYCLE_START_DAY : undefined);

  if (startEnvVal !== undefined && startEnvVal !== "") {
    const parsed = parseInt(String(startEnvVal), 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 31) {
      return parsed === 1 ? 31 : parsed - 1;
    }
  }

  return 25; // Default: 25th is the cutoff day
}

export function getCurrentPeriodMonth(asOfDate?: Date | string): string {
  const target = asOfDate ? new Date(asOfDate) : new Date();
  const year = target.getFullYear();
  const month = target.getMonth() + 1;
  const day = target.getDate();
  const cutoff = getEwaPayrollCutoffDay();

  let pYear = year;
  let pMonth = month;

  if (cutoff > 0 && cutoff < 31 && day > cutoff) {
    pMonth += 1;
    if (pMonth > 12) {
      pMonth = 1;
      pYear += 1;
    }
  }

  return `${pYear}-${String(pMonth).padStart(2, "0")}`;
}

export function getPreviousPeriodMonth(periodMonth: string): string {
  const [yearStr, monthStr] = periodMonth.split("-");
  const pYear = parseInt(yearStr, 10);
  const pMonth = parseInt(monthStr, 10);
  let prevYear = pYear;
  let prevMonth = pMonth - 1;
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear -= 1;
  }
  return `${prevYear}-${String(prevMonth).padStart(2, "0")}`;
}

export function getPayrollCycleDates(periodMonth: string, cutoffDay: number = getEwaPayrollCutoffDay()) {
  const [yearStr, monthStr] = periodMonth.split("-");
  const pYear = parseInt(yearStr, 10);
  const pMonth = parseInt(monthStr, 10);

  let startYear = pYear;
  let startMonth = pMonth - 1;
  if (startMonth < 1) {
    startMonth = 12;
    startYear -= 1;
  }

  const startDay = cutoffDay === 31 ? 1 : cutoffDay + 1;
  const endDay = cutoffDay;

  const maxDaysInStartMonth = new Date(startYear, startMonth, 0).getDate();
  const actualStartDay = Math.min(startDay, maxDaysInStartMonth);

  const maxDaysInEndMonth = new Date(pYear, pMonth, 0).getDate();
  const actualEndDay = Math.min(endDay, maxDaysInEndMonth);

  const startDate = new Date(Date.UTC(startYear, startMonth - 1, actualStartDay));
  const endDate = new Date(Date.UTC(pYear, pMonth - 1, actualEndDay));

  const msPerDay = 1000 * 60 * 60 * 24;
  const totalDaysInCycle = Math.round((endDate.getTime() - startDate.getTime()) / msPerDay) + 1;

  return {
    cycleStartDateStr: startDate.toISOString().slice(0, 10),
    cycleEndDateStr: endDate.toISOString().slice(0, 10),
    startDate,
    endDate,
    totalDaysInCycle,
  };
}


export function getCappedBaseSalary(salary: number): number {
  const maxEnv =
    process.env.EWA_MAX_BASE_SALARY ||
    (typeof Bun !== "undefined" ? Bun.env.EWA_MAX_BASE_SALARY : undefined) ||
    process.env.VITE_EWA_MAX_BASE_SALARY ||
    (typeof Bun !== "undefined" ? Bun.env.VITE_EWA_MAX_BASE_SALARY : undefined);

  const numSalary = Math.max(0, Number(salary) || 0);
  if (maxEnv) {
    const cap = parseFloat(maxEnv);
    if (!isNaN(cap) && cap > 0) {
      return Math.min(numSalary, cap);
    }
  }
  return numSalary;
}

