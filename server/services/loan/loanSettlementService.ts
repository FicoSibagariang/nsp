import type { Db } from "../../db";
import type { LoanRow, LoanScheduleRow } from "../../db/entities";
import { resolveCalendarDateIso } from "../../lib/dates";
import { ServiceError } from "../errors";
import { recordAutoJournal } from "../accountingService";
import {
  calculateEarlySettlementQuote,
  type EarlySettlementQuote,
} from "../../lib/calculations";

export interface RecordEarlySettlementInput {
  paymentDate?: string;
  method?: string;
  paymentSourceAccountId?: string | null;
  notes?: string | null;
  waiveCurrentInterest?: boolean;
}

export async function getEarlySettlementQuote(
  database: Db,
  loanId: string,
  settlementDate?: string,
  options: { waiveCurrentInterest?: boolean } = {}
): Promise<EarlySettlementQuote> {
  const loan = await database
    .query("SELECT * FROM loans WHERE id = ? AND deletedAt IS NULL")
    .get<LoanRow>(loanId);

  if (!loan) {
    throw new ServiceError("Pinjaman tidak ditemukan", 404);
  }

  if (loan.status !== "Disetujui" && loan.status !== "Macet") {
    throw new ServiceError("Simulasi pelunasan dipercepat hanya berlaku untuk pinjaman aktif", 400);
  }

  const schedules = await database
    .query(
      `SELECT id, installmentNo, dueDate, principalAmount, interestAmount, paidAmount, status
       FROM loan_schedules
       WHERE loanId = ?
       ORDER BY installmentNo ASC`
    )
    .all<LoanScheduleRow>(loanId);

  if (schedules.length === 0) {
    throw new ServiceError("Jadwal angsuran pinjaman belum dibuat", 400);
  }

  const penaltySetting = await database
    .query("SELECT value FROM settings WHERE key = 'earlySettlementPenaltyPct'")
    .get<{ value?: string }>();
  const penaltyPercent = parseFloat(penaltySetting?.value || "0") || 0;

  const dendaSetting = await database
    .query("SELECT value FROM settings WHERE key = 'denda'")
    .get<{ value?: string }>();
  const dendaPercent = parseFloat(dendaSetting?.value || "0") || 0;

  const dateStr = settlementDate ? resolveCalendarDateIso(settlementDate) : new Date().toISOString().slice(0, 10);

  return calculateEarlySettlementQuote(schedules, dateStr, {
    penaltyPercent,
    dendaPercent,
    waiveCurrentInterest: Boolean(options.waiveCurrentInterest),
  });
}

export async function recordEarlySettlement(
  database: Db,
  loanId: string,
  input: RecordEarlySettlementInput = {}
): Promise<{ paymentId: string; payoffAmount: number; waivedInterestAmount: number }> {
  const paymentId = crypto.randomUUID();

  return database.transaction(async () => {
    const loan = (await database.query(`
      SELECT l.*, COALESCE(m.name, l.name) as borrower_name
      FROM loans l
      LEFT JOIN members m ON l.memberId = m.id
      WHERE l.id = ? FOR UPDATE OF l
    `).get(loanId)) as (LoanRow & { borrower_name: string }) | null;

    if (!loan) {
      throw new ServiceError("Pinjaman tidak ditemukan", 404);
    }

    if (loan.status !== "Disetujui" && loan.status !== "Macet") {
      throw new ServiceError("Pelunasan dipercepat hanya dapat dilakukan pada pinjaman aktif", 400);
    }

    if (loan.earlySettledAt) {
      throw new ServiceError("Pinjaman ini sudah dilunasi dipercepat sebelumnya", 400);
    }

    const schedules = await database
      .query(
        `SELECT id, installmentNo, dueDate, principalAmount, interestAmount, paidAmount, status
         FROM loan_schedules
         WHERE loanId = ?
         ORDER BY installmentNo ASC`
      )
      .all<LoanScheduleRow>(loanId);

    if (schedules.length === 0) {
      throw new ServiceError("Jadwal angsuran pinjaman tidak ditemukan", 400);
    }

    const penaltySetting = await database
      .query("SELECT value FROM settings WHERE key = 'earlySettlementPenaltyPct'")
      .get<{ value?: string }>();
    const penaltyPercent = parseFloat(penaltySetting?.value || "0") || 0;

    const dendaSetting = await database
      .query("SELECT value FROM settings WHERE key = 'denda'")
      .get<{ value?: string }>();
    const dendaPercent = parseFloat(dendaSetting?.value || "0") || 0;

    const paymentDate = resolveCalendarDateIso(input.paymentDate || new Date().toISOString().slice(0, 10));

    const quote = calculateEarlySettlementQuote(schedules, paymentDate, {
      penaltyPercent,
      dendaPercent,
      waiveCurrentInterest: Boolean(input.waiveCurrentInterest),
    });

    if (quote.totalPayoffAmount <= 0 && quote.remainingPrincipal <= 0) {
      throw new ServiceError("Pinjaman sudah tidak memiliki sisa kewajiban", 400);
    }

    // Determine kas/bank account code
    let kasCode = input.method === "Cash" || input.method === "Tunai" ? "11101" : "11102";
    if (input.paymentSourceAccountId) {
      const account = (await database
        .query("SELECT code FROM accounts WHERE id = ?")
        .get(input.paymentSourceAccountId)) as { code?: string } | null;
      if (account?.code) kasCode = account.code;
    }

    // 1. Insert loan_payments record with paymentType = 'early_settlement'
    await database.run(
      `INSERT INTO loan_payments (id, loanId, amount, paymentDate, method, paymentType)
       VALUES (?, ?, ?, ?, ?, 'early_settlement')`,
      [paymentId, loanId, quote.totalPayoffAmount, paymentDate, input.method || "Transfer"]
    );

    // 2. Update loan_schedules
    for (const d of quote.details) {
      if (d.classification === "paid") continue;

      const scheduleRow = schedules.find((s) => s.id === d.scheduleId);
      const originalInterest = Number(scheduleRow?.interestAmount || 0);
      const principal = Number(scheduleRow?.principalAmount || 0);

      if (d.waivedInterest > 0) {
        const newInterest = Math.max(0, originalInterest - d.waivedInterest);
        await database.run(
          `UPDATE loan_schedules
           SET interestAmount = ?, paidAmount = ?, status = 'Paid', paidAt = ?, updatedAt = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [newInterest, principal + newInterest, paymentDate, d.scheduleId]
        );
      } else {
        await database.run(
          `UPDATE loan_schedules
           SET paidAmount = ?, status = 'Paid', paidAt = ?, updatedAt = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [principal + originalInterest, paymentDate, d.scheduleId]
        );
      }
    }

    // 3. Update loan record
    const totals = await database
      .query("SELECT SUM(interestAmount) as real_interest, SUM(principalAmount + interestAmount) as real_total FROM loan_schedules WHERE loanId = ?")
      .get<{ real_interest?: number; real_total?: number }>(loanId);

    const totalInstallments = schedules.length;

    await database.run(
      `UPDATE loans
       SET status = 'Lunas',
           paidInstallments = ?,
           interestAmount = ?,
           totalAmount = ?,
           earlySettledAt = ?,
           waivedInterestAmount = ?,
           earlySettlementPenalty = ?
       WHERE id = ?`,
      [
        totalInstallments,
        Number(totals?.real_interest || 0),
        Number(totals?.real_total || 0),
        paymentDate,
        quote.waivedInterestAmount,
        quote.penaltyAmount,
        loanId,
      ]
    );

    // 4. Record auto journal for early settlement
    const journalLines: Array<{ account_code: string; debit?: number; credit?: number }> = [
      { account_code: kasCode, debit: quote.totalPayoffAmount },
      { account_code: "11201", credit: quote.remainingPrincipal },
    ];

    if (quote.payableInterest > 0) {
      journalLines.push({ account_code: "41101", credit: quote.payableInterest });
    }
    if (quote.penaltyAmount > 0) {
      journalLines.push({ account_code: "41102", credit: quote.penaltyAmount });
    }
    if (quote.lateFeeAmount > 0) {
      journalLines.push({ account_code: "42102", credit: quote.lateFeeAmount });
    }

    await recordAutoJournal({
      transaction_date: paymentDate,
      description: `Pelunasan Dipercepat Pinjaman — ${loan.borrower_name}`,
      reference_type: "loan_payment",
      reference_id: paymentId,
      lines: journalLines,
    });

    return {
      paymentId,
      payoffAmount: quote.totalPayoffAmount,
      waivedInterestAmount: quote.waivedInterestAmount,
    };
  })();
}

// ---------------------------------------------------------------------------
// Early Settlement Requests (Member Self-Service + Admin Verification, #345)
// ---------------------------------------------------------------------------

export interface CreateEarlySettlementRequestInput {
  transferDate: string;
  senderBank?: string | null;
  senderAccount?: string | null;
  senderName?: string | null;
  proofUrl?: string | null;
  proofName?: string | null;
  notes?: string | null;
}

export interface EarlySettlementRequestFilters {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

function mapEarlySettlementRequestRow(row: any) {
  if (!row) return null;
  return {
    ...row,
    transferDate:
      row.transferDate instanceof Date
        ? row.transferDate.toISOString().slice(0, 10)
        : String(row.transferDate || "").slice(0, 10),
    loanAmount: row.loanAmount != null ? Number(row.loanAmount) : undefined,
    quotedAmount: Number(row.quotedAmount || 0),
    remainingPrincipal: Number(row.remainingPrincipal || 0),
    payableInterest: Number(row.payableInterest || 0),
    lateFeeAmount: Number(row.lateFeeAmount || 0),
    penaltyAmount: Number(row.penaltyAmount || 0),
    waivedInterestAmount: Number(row.waivedInterestAmount || 0),
  };
}

const EARLY_SETTLEMENT_REQUEST_SELECT = `
  SELECT
    r.id,
    r.loan_id as "loanId",
    r.member_id as "memberId",
    m.name as "memberName",
    m.nik as "memberNik",
    m.phone as "memberPhone",
    l.purpose as "loanPurpose",
    l.amount::double precision as "loanAmount",
    r.transfer_date::text as "transferDate",
    r.quoted_amount::double precision as "quotedAmount",
    r.remaining_principal::double precision as "remainingPrincipal",
    r.payable_interest::double precision as "payableInterest",
    r.late_fee_amount::double precision as "lateFeeAmount",
    r.penalty_amount::double precision as "penaltyAmount",
    r.waived_interest_amount::double precision as "waivedInterestAmount",
    r.sender_bank as "senderBank",
    r.sender_account as "senderAccount",
    r.sender_name as "senderName",
    r.proof_url as "proofUrl",
    r.proof_name as "proofName",
    r.notes,
    r.status,
    r.payment_target_account_id as "paymentTargetAccountId",
    a.name as "paymentTargetName",
    r.payment_id as "paymentId",
    r.verified_by as "verifiedBy",
    r.verified_at as "verifiedAt",
    r.rejected_by as "rejectedBy",
    r.rejected_at as "rejectedAt",
    r.rejection_reason as "rejectionReason",
    r.created_at as "createdAt",
    r.updated_at as "updatedAt"
  FROM loan_early_settlement_requests r
  LEFT JOIN members m ON r.member_id = m.id
  LEFT JOIN loans l ON r.loan_id = l.id
  LEFT JOIN accounts a ON r.payment_target_account_id = a.id
`;

export async function createEarlySettlementRequest(
  database: Db,
  memberId: string,
  loanId: string,
  input: CreateEarlySettlementRequestInput
) {
  const loan = await database
    .query("SELECT id, memberId, status, earlySettledAt FROM loans WHERE id = ? AND deletedAt IS NULL")
    .get<{ id: string; memberId: string; status: string; earlySettledAt?: string | null }>(loanId);

  if (!loan || loan.memberId !== memberId) {
    throw new ServiceError("Pinjaman tidak ditemukan atau tidak memiliki akses", 404);
  }

  if (loan.status !== "Disetujui" && loan.status !== "Macet") {
    throw new ServiceError("Pengajuan pelunasan dipercepat hanya berlaku untuk pinjaman aktif", 400);
  }

  if (loan.earlySettledAt) {
    throw new ServiceError("Pinjaman ini sudah dilunasi dipercepat sebelumnya", 400);
  }

  const existingPending = await database
    .query("SELECT id FROM loan_early_settlement_requests WHERE loan_id = ? AND status = 'Menunggu'")
    .get<{ id: string }>(loanId);

  if (existingPending) {
    throw new ServiceError(
      "Sudah ada pengajuan pelunasan dipercepat yang sedang menunggu verifikasi untuk pinjaman ini",
      400
    );
  }

  const transferDateYmd = input.transferDate.slice(0, 10);
  // Validate calendar date (not in future, valid Y-M-D)
  resolveCalendarDateIso(transferDateYmd);
  const quote = await getEarlySettlementQuote(database, loanId, transferDateYmd);

  if (quote.totalPayoffAmount <= 0 && quote.remainingPrincipal <= 0) {
    throw new ServiceError("Pinjaman sudah tidak memiliki sisa kewajiban", 400);
  }

  const id = `esr_${crypto.randomUUID()}`;
  await database
    .query(
      `INSERT INTO loan_early_settlement_requests (
        id, loan_id, member_id, transfer_date,
        quoted_amount, remaining_principal, payable_interest,
        late_fee_amount, penalty_amount, waived_interest_amount,
        sender_bank, sender_account, sender_name,
        proof_url, proof_name, notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu', NOW(), NOW())`
    )
    .run(
      id,
      loanId,
      memberId,
      transferDateYmd,
      quote.totalPayoffAmount,
      quote.remainingPrincipal,
      quote.payableInterest,
      quote.lateFeeAmount,
      quote.penaltyAmount,
      quote.waivedInterestAmount,
      input.senderBank?.trim() || null,
      input.senderAccount?.trim() || null,
      input.senderName?.trim() || null,
      input.proofUrl?.trim() || null,
      input.proofName?.trim() || null,
      input.notes?.trim() || null
    );

  const row = await database.query(`${EARLY_SETTLEMENT_REQUEST_SELECT} WHERE r.id = ?`).get<any>(id);
  return mapEarlySettlementRequestRow(row);
}

export async function listMemberEarlySettlementRequests(
  database: Db,
  memberId: string,
  loanId?: string
) {
  const conditions = ["r.member_id = ?"];
  const args: unknown[] = [memberId];

  if (loanId) {
    conditions.push("r.loan_id = ?");
    args.push(loanId);
  }

  const rows = await database
    .query(
      `${EARLY_SETTLEMENT_REQUEST_SELECT}
       WHERE ${conditions.join(" AND ")}
       ORDER BY r.created_at DESC`
    )
    .all<any>(...args);

  return rows.map(mapEarlySettlementRequestRow);
}

export async function listAdminEarlySettlementRequests(
  database: Db,
  options: EarlySettlementRequestFilters = {}
) {
  const page = Math.max(1, Number(options.page || 1));
  const limit = Math.max(1, Math.min(100, Number(options.limit || 20)));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const args: unknown[] = [];

  if (options.status && options.status !== "Semua") {
    conditions.push("r.status = ?");
    args.push(options.status);
  }

  if (options.search && options.search.trim()) {
    const pattern = `%${options.search.trim()}%`;
    conditions.push("(m.name ILIKE ? OR m.nik ILIKE ? OR l.purpose ILIKE ?)");
    args.push(pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRes = (await database
    .query(
      `SELECT COUNT(*) as total
       FROM loan_early_settlement_requests r
       LEFT JOIN members m ON r.member_id = m.id
       LEFT JOIN loans l ON r.loan_id = l.id
       ${whereClause}`
    )
    .get(...args)) as { total: string | number } | null;
  const total = Number(countRes?.total || 0);

  const rows = await database
    .query(
      `${EARLY_SETTLEMENT_REQUEST_SELECT}
       ${whereClause}
       ORDER BY
         CASE WHEN r.status = 'Menunggu' THEN 0 ELSE 1 END,
         r.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all<any>(...args, limit, offset);

  return {
    data: rows.map(mapEarlySettlementRequestRow),
    total,
    page,
    limit,
  };
}

export async function approveEarlySettlementRequest(
  database: Db,
  requestId: string,
  adminActor: string,
  options: {
    paymentTargetAccountId?: string | null;
    paymentDate?: string;
    notes?: string | null;
    waiveCurrentInterest?: boolean;
  } = {}
) {
  return database.transaction(async () => {
    const req = await database
      .query(
        `SELECT id, loan_id, member_id, transfer_date::text as transfer_date, status, notes
         FROM loan_early_settlement_requests
         WHERE id = ? FOR UPDATE`
      )
      .get<{
        id: string;
        loan_id: string;
        member_id: string;
        transfer_date: string;
        status: string;
        notes?: string | null;
      }>(requestId);

    if (!req) {
      throw new ServiceError("Data pengajuan pelunasan dipercepat tidak ditemukan", 404);
    }

    if (req.status !== "Menunggu") {
      throw new ServiceError(
        `Pengajuan tidak dapat disetujui karena sudah berstatus '${req.status}'`,
        400
      );
    }

    const effectiveDateYmd = String(options.paymentDate || req.transfer_date).slice(0, 10);
    resolveCalendarDateIso(effectiveDateYmd);

    const settlement = await recordEarlySettlement(database, req.loan_id, {
      paymentDate: effectiveDateYmd,
      method: "Transfer Bank",
      paymentSourceAccountId: options.paymentTargetAccountId || null,
      notes: options.notes?.trim() || req.notes || "Pelunasan dipercepat via Portal Anggota",
      waiveCurrentInterest: Boolean(options.waiveCurrentInterest),
    });

    await database
      .query(
        `UPDATE loan_early_settlement_requests
         SET status = 'Disetujui',
             payment_target_account_id = ?,
             payment_id = ?,
             verified_by = ?,
             verified_at = NOW(),
             updated_at = NOW()
         WHERE id = ?`
      )
      .run(options.paymentTargetAccountId || null, settlement.paymentId, adminActor, requestId);

    const updated = await database
      .query(`${EARLY_SETTLEMENT_REQUEST_SELECT} WHERE r.id = ?`)
      .get<any>(requestId);

    return {
      request: mapEarlySettlementRequestRow(updated),
      settlement,
    };
  })();
}

export async function rejectEarlySettlementRequest(
  database: Db,
  requestId: string,
  adminActor: string,
  rejectionReason: string
) {
  return database.transaction(async () => {
    const req = await database
      .query("SELECT id, status FROM loan_early_settlement_requests WHERE id = ? FOR UPDATE")
      .get<{ id: string; status: string }>(requestId);

    if (!req) {
      throw new ServiceError("Data pengajuan pelunasan dipercepat tidak ditemukan", 404);
    }

    if (req.status !== "Menunggu") {
      throw new ServiceError(
        `Pengajuan tidak dapat ditolak karena sudah berstatus '${req.status}'`,
        400
      );
    }

    await database
      .query(
        `UPDATE loan_early_settlement_requests
         SET status = 'Ditolak',
             rejected_by = ?,
             rejected_at = NOW(),
             rejection_reason = ?,
             updated_at = NOW()
         WHERE id = ?`
      )
      .run(adminActor, rejectionReason.trim(), requestId);

    const updated = await database
      .query(`${EARLY_SETTLEMENT_REQUEST_SELECT} WHERE r.id = ?`)
      .get<any>(requestId);

    return mapEarlySettlementRequestRow(updated);
  })();
}

