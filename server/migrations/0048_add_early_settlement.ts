import type { Migration } from "./types";

/**
 * Migration 0048: Add early settlement columns and default setting.
 * Supports early loan payoffs with remaining future tenor interest waiver (#343).
 */
export function createAddEarlySettlementMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
  query: (q: string) => { get: (...args: unknown[]) => Promise<unknown> };
}): Migration {
  return {
    name: "0048_add_early_settlement",
    async up() {
      const columnExists = async (table: string, col: string): Promise<boolean> => {
        const row = (await db
          .query(
            `SELECT column_name FROM information_schema.columns
             WHERE table_name = ? AND column_name = ?`
          )
          .get(table.toLowerCase(), col.toLowerCase())) as { column_name?: string } | null;
        return !!row?.column_name;
      };

      // Add columns to loans
      if (!(await columnExists("loans", "earlySettledAt"))) {
        await db.run(`ALTER TABLE loans ADD COLUMN earlySettledAt TIMESTAMP`);
      }
      if (!(await columnExists("loans", "waivedInterestAmount"))) {
        await db.run(`ALTER TABLE loans ADD COLUMN waivedInterestAmount INTEGER NOT NULL DEFAULT 0`);
      }
      if (!(await columnExists("loans", "earlySettlementPenalty"))) {
        await db.run(`ALTER TABLE loans ADD COLUMN earlySettlementPenalty INTEGER NOT NULL DEFAULT 0`);
      }

      // Add paymentType column to loan_payments
      if (!(await columnExists("loan_payments", "paymentType"))) {
        await db.run(`ALTER TABLE loan_payments ADD COLUMN paymentType TEXT NOT NULL DEFAULT 'installment'`);
      }

      // Seed earlySettlementPenaltyPct = '0' in settings
      await db.run(`
        INSERT INTO settings (key, value)
        VALUES ('earlySettlementPenaltyPct', '0')
        ON CONFLICT (key) DO NOTHING;
      `);
    },
  };
}
