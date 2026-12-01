import type { Migration } from "./types";

/**
 * Migration 0049: Add loan_early_settlement_requests table (#345).
 * Allows cooperative members to submit self-service early settlement requests
 * with payment proof from Member Portal, and admins/treasurers to verify and
 * book them atomically via recordEarlySettlement.
 */
export function createAddEarlySettlementRequestsMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
  query: (q: string) => { get: (...args: unknown[]) => Promise<unknown> };
}): Migration {
  return {
    name: "0049_add_early_settlement_requests",
    async up() {
      await db.run(`
        CREATE TABLE IF NOT EXISTS loan_early_settlement_requests (
          id TEXT PRIMARY KEY,
          loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
          member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          transfer_date DATE NOT NULL,
          quoted_amount BIGINT NOT NULL,
          remaining_principal BIGINT NOT NULL,
          payable_interest BIGINT NOT NULL,
          late_fee_amount BIGINT NOT NULL DEFAULT 0,
          penalty_amount BIGINT NOT NULL DEFAULT 0,
          waived_interest_amount BIGINT NOT NULL DEFAULT 0,
          sender_bank TEXT,
          sender_account TEXT,
          sender_name TEXT,
          proof_url TEXT,
          proof_name TEXT,
          notes TEXT,
          status TEXT NOT NULL DEFAULT 'Menunggu',
          payment_target_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
          payment_id TEXT REFERENCES loan_payments(id) ON DELETE SET NULL,
          verified_by TEXT,
          verified_at TIMESTAMP WITH TIME ZONE,
          rejected_by TEXT,
          rejected_at TIMESTAMP WITH TIME ZONE,
          rejection_reason TEXT,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
        )
      `);

      await db.run(
        `CREATE INDEX IF NOT EXISTS idx_early_settlement_req_loan_id ON loan_early_settlement_requests(loan_id)`
      );
      await db.run(
        `CREATE INDEX IF NOT EXISTS idx_early_settlement_req_member_id ON loan_early_settlement_requests(member_id)`
      );
      await db.run(
        `CREATE INDEX IF NOT EXISTS idx_early_settlement_req_status ON loan_early_settlement_requests(status)`
      );
      await db.run(
        `CREATE INDEX IF NOT EXISTS idx_early_settlement_req_created_at ON loan_early_settlement_requests(created_at DESC)`
      );
      await db.run(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_early_settlement_req_pending_loan ON loan_early_settlement_requests(loan_id) WHERE status = 'Menunggu'`
      );
    },
  };
}
