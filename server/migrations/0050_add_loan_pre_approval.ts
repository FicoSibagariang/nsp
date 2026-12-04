import type { Migration } from "./types";

/**
 * Migration 0050: Add pre-approval tracking columns to loans table (#393).
 * Supports 2-step workflow: Menunggu -> Menunggu Pencairan -> Disetujui (Disbursed).
 */
export function createAddLoanPreApprovalMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
  query: (q: string) => { get: (...args: unknown[]) => Promise<unknown> };
}): Migration {
  return {
    name: "0050_add_loan_pre_approval",
    async up() {
      const columnExists = async (col: string): Promise<boolean> => {
        const row = (await db
          .query(
            `SELECT column_name FROM information_schema.columns
             WHERE table_name = 'loans' AND column_name = ?`
          )
          .get(col.toLowerCase())) as { column_name?: string } | null;
        return !!row?.column_name;
      };

      if (!(await columnExists("pre_approved_at"))) {
        await db.run(`ALTER TABLE loans ADD COLUMN pre_approved_at TEXT`);
      }
      if (!(await columnExists("pre_approved_by"))) {
        await db.run(`ALTER TABLE loans ADD COLUMN pre_approved_by TEXT`);
      }
      if (!(await columnExists("approval_notes"))) {
        await db.run(`ALTER TABLE loans ADD COLUMN approval_notes TEXT`);
      }
    },
  };
}
