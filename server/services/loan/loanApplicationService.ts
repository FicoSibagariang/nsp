import type { Db } from "../../db";
import type { LoanRow } from "../../db/entities";
import { addMonthsYmd, resolveCalendarDateIso } from "../../lib/dates";
import { ServiceError } from "../errors";
import { recordAutoJournal } from "../accountingService";
import { notifyLoanPreApproval, notifyLoanRejection } from "../waNotificationService";
import { calculateLoanInterest } from "../../lib/calculations";
import {
  enrichLoanForList,
  getBungaRatePercent,
} from "./loanHelpers";
import { generateInstallmentSchedule } from "./loanScheduleService";
import { rebuildLoanPaymentAllocations } from "./loanPaymentService";

export type CreateLoanInput = {
  id?: string;
  memberId: string;
  name: string;
  amount: number;
  tenor: number;
  purpose: string;
  status: string;
  /** Optional backdated loan date as YYYY-MM-DD */
  loanDate?: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
};

export async function createLoan(database: Db, input: CreateLoanInput): Promise<{ id: string }> {
  const id = input.id ?? crypto.randomUUID();
  const createdAt = resolveCalendarDateIso(input.loanDate);

  const insert = database.prepare(`
    INSERT INTO loans (id, memberId, name, amount, tenor, purpose, status, createdAt, "attachmentUrl", "attachmentName")
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  await insert.run(
    id,
    input.memberId,
    input.name,
    input.amount,
    input.tenor,
    input.purpose,
    input.status,
    createdAt,
    input.attachmentUrl ?? null,
    input.attachmentName ?? null
  );

  return { id };
}

export type UpdateLoanStatusOptions = {
  /** YYYY-MM-DD disbursement date; defaults to loan createdAt then today */
  approvedDate?: string;
  /**
   * Per-loan admin fee / interest (% p.a.). When set on approve, overrides global
   * bungaPinjaman for schedule generation and is snapshotted on the loan row.
   */
  interestRate?: number;
  /**
   * Optional source cash/bank account UUID for disbursement auto-journal.
   * Defaults to Bank Mandiri (11102) if omitted.
   */
  paymentSourceAccountId?: string;
  /**
   * Optional first installment due date (YYYY-MM-DD).
   * When set, used as the starting point for generating installment due dates.
   */
  firstInstallmentDate?: string;
  /**
   * Optional rejection reason when status is 'Ditolak'.
   */
  rejectionReason?: string | null;
  /**
   * Optional approval notes when status transitions to 'Menunggu Pencairan'.
   */
  approvalNotes?: string | null;
  /**
   * Actor performing pre-approval when status transitions to 'Menunggu Pencairan'.
   */
  preApprovedBy?: string;
};

export async function updateLoanStatus(
  database: Db,
  loanId: string,
  status: string,
  options?: UpdateLoanStatusOptions
): Promise<{ before: Pick<LoanRow, "status" | "memberId"> | null }> {
  const before = await database
    .query("SELECT status, memberId FROM loans WHERE id = ?")
    .get<Pick<LoanRow, "status" | "memberId">>(loanId);

  if (status === "Menunggu Pencairan") {
    if (!before) {
      throw new ServiceError("Pinjaman tidak ditemukan", 404);
    }
    if (before.status !== "Menunggu") {
      throw new ServiceError(
        `Persetujuan awal hanya dapat dilakukan pada pengajuan berstatus 'Menunggu' (status saat ini: '${before.status}')`,
        400
      );
    }
    const notes = options?.approvalNotes?.trim() || null;
    const preApprovedAt = new Date().toISOString();
    const preApprovedBy = options?.preApprovedBy || null;
    await database.run(
      `UPDATE loans
       SET status = 'Menunggu Pencairan',
           pre_approved_at = ?,
           pre_approved_by = ?,
           approval_notes = ?,
           rejection_reason = NULL
       WHERE id = ?`,
      [preApprovedAt, preApprovedBy, notes, loanId]
    );

    try {
      const loanInfo = (await database
        .query(`
          SELECT l.id, l.amount, COALESCE(m.name, l.name) as borrower_name, m.phone
          FROM loans l
          LEFT JOIN members m ON l.memberId = m.id
          WHERE l.id = ?
        `)
        .get(loanId)) as { id: string; amount: number; borrower_name: string; phone?: string | null } | null;

      if (loanInfo) {
        await notifyLoanPreApproval({
          memberName: loanInfo.borrower_name,
          memberPhone: loanInfo.phone || undefined,
          amount: Number(loanInfo.amount),
          approvalNotes: notes,
          db: database,
        });
      }
    } catch (notifErr) {
      console.warn("Gagal mengirim notifikasi persetujuan awal pinjaman:", notifErr);
    }

    return { before };
  }

  if (status === "Disetujui") {
    await database.transaction(async () => {
      const loan = (await database
        .query(`
          SELECT l.id, l.amount, l.tenor, l.scheduleGenerated, l.createdAt,
                 COALESCE(m.name, l.name) as borrower_name
          FROM loans l
          LEFT JOIN members m ON l.memberId = m.id
          WHERE l.id = ?
        `)
        .get(loanId)) as {
        id: string;
        amount: number;
        tenor: string;
        scheduleGenerated: boolean;
        createdAt: string | null;
        borrower_name: string;
      } | null;

      // Prefer explicit approvedDate (from approve UI), else loan application date, else now.
      // Also align createdAt so cashflow/LoansTx (pencairan) show the historical date.
      let approvedAt: string;
      if (options?.approvedDate) {
        approvedAt = resolveCalendarDateIso(options.approvedDate);
      } else if (loan?.createdAt) {
        const parsed = new Date(loan.createdAt);
        approvedAt = Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
      } else {
        approvedAt = new Date().toISOString();
      }

      const stmt = database.prepare(
        `UPDATE loans SET status = ?, approvedAt = ?, createdAt = ?, rejection_reason = NULL WHERE id = ?`
      );
      await stmt.run(status, approvedAt, approvedAt, loanId);

      const globalRate = await getBungaRatePercent(database);
      const bungaRatePercent =
        options?.interestRate != null && Number.isFinite(options.interestRate)
          ? Number(options.interestRate)
          : globalRate;

      if (loan && !loan.scheduleGenerated) {
        const loanForSchedule = { ...loan, createdAt: approvedAt, amount: Number(loan.amount) };
        const { interestAmount, totalAmount } = calculateLoanInterest(
          loanForSchedule.amount,
          loan.tenor,
          bungaRatePercent
        );
        await generateInstallmentSchedule(
          database,
          loanForSchedule,
          bungaRatePercent,
          interestAmount,
          totalAmount,
          { firstInstallmentDate: options?.firstInstallmentDate }
        );
      }

      if (loan) {
        let kasCode = '11102'; // default Bank Mandiri
        if (options?.paymentSourceAccountId) {
          const acc = (await database
            .query("SELECT code FROM accounts WHERE id = ?")
            .get(options.paymentSourceAccountId)) as { code?: string } | null;
          if (acc?.code) {
            kasCode = acc.code;
          }
        }

        // Fail-fast auto journal for loan disbursement (must rollback if fails)
        await recordAutoJournal({
          transaction_date: approvedAt,
          description: `Pencairan Pinjaman Anggota — ${loan.borrower_name}`,
          reference_type: 'loan_disbursement',
          reference_id: loanId,
          lines: [
            { account_code: '11201', debit: loan.amount }, // Piutang
            { account_code: kasCode, credit: loan.amount } // Kas/Bank Keluar
          ]
        });
      }
    })();
  } else if (status === "Ditolak") {
    const reason = options?.rejectionReason?.trim() || null;
    const stmt = database.prepare(`UPDATE loans SET status = ?, rejection_reason = ? WHERE id = ?`);
    await stmt.run(status, reason, loanId);

    // Sync to mobile loan_applications if linked
    try {
      await database.run(
        `UPDATE loan_applications
         SET status = 'rejected', rejection_reason = ?, decided_at = NOW(), updated_at = NOW()
         WHERE (external_id = ? OR reference = ?) AND status = 'pending_approval'`,
        [reason, loanId, loanId]
      );
    } catch {
      // Mobile table might not be present or no match
    }

    // Send WhatsApp notification if member has phone number
    try {
      const loanInfo = (await database
        .query(`
          SELECT l.id, l.amount, COALESCE(m.name, l.name) as borrower_name, m.phone
          FROM loans l
          LEFT JOIN members m ON l.memberId = m.id
          WHERE l.id = ?
        `)
        .get(loanId)) as { id: string; amount: number; borrower_name: string; phone?: string | null } | null;

      if (loanInfo) {
        await notifyLoanRejection({
          memberName: loanInfo.borrower_name,
          memberPhone: loanInfo.phone || undefined,
          amount: Number(loanInfo.amount),
          reason: reason || 'Kriteria belum memenuhi persyaratan koperasi.',
          db: database,
        });
      }
    } catch (notifErr) {
      console.warn("Gagal mengirim notifikasi penolakan pinjaman:", notifErr);
    }
  } else {
    const stmt = database.prepare(`UPDATE loans SET status = ? WHERE id = ?`);
    await stmt.run(status, loanId);
  }

  return { before };
}


export async function updateLoanDisbursementDate(
  database: Db,
  loanId: string,
  disbursementDate: string
): Promise<{ before: { approvedAt: string | null; createdAt: string | null }; after: { approvedAt: string; createdAt: string } }> {
  const iso = resolveCalendarDateIso(disbursementDate);
  let before: { approvedAt: string | null; createdAt: string | null } = {
    approvedAt: null,
    createdAt: null,
  };

  await database.transaction(async () => {
    const loan = await database
      .query(
        `SELECT id, status, approvedAt, createdAt, scheduleGenerated
         FROM loans WHERE id = ? AND deletedAt IS NULL FOR UPDATE`
      )
      .get<{
        id: string;
        status: string;
        approvedAt: string | null;
        createdAt: string | null;
        scheduleGenerated: boolean;
      }>(loanId);

    if (!loan) {
      throw new ServiceError("Loan not found", 404);
    }
    if (loan.status !== "Disetujui" && loan.status !== "Lunas" && loan.status !== "Macet") {
      throw new ServiceError("Hanya pinjaman yang sudah disetujui yang bisa diubah tanggal pencairannya", 400);
    }

    before = { approvedAt: loan.approvedAt, createdAt: loan.createdAt };

    await database.run(`UPDATE loans SET approvedAt = ?, createdAt = ? WHERE id = ?`, [
      iso,
      iso,
      loanId,
    ]);

    // Shift installment due dates from the new disbursement base
    const schedules = await database
      .query(
        `SELECT id, installmentNo FROM loan_schedules WHERE loanId = ? ORDER BY installmentNo ASC`
      )
      .all<{ id: string; installmentNo: number }>(loanId);

    if (schedules.length > 0) {
      const baseDate = new Date(iso);
      for (const row of schedules) {
        const due = addMonthsYmd(baseDate, Number(row.installmentNo));
        await database.run(`UPDATE loan_schedules SET dueDate = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?`, [
          due,
          row.id,
        ]);
      }
      // Re-apply payments so Late/Lunas status stays consistent with new due dates
      await rebuildLoanPaymentAllocations(database, loanId);
    }
  })();

  return {
    before,
    after: { approvedAt: iso, createdAt: iso },
  };
}

export async function deleteLoan(database: Db, loanId: string): Promise<void> {
  await database.transaction(async () => {
    const loan = await database
      .query("SELECT id, status FROM loans WHERE id = ? AND deletedAt IS NULL")
      .get<{ id: string; status: string }>(loanId);

    if (!loan) {
      throw new ServiceError("Loan not found", 404);
    }

    // Periksa apakah pinjaman sudah memiliki riwayat pembayaran angsuran
    const paymentRes = await database
      .query("SELECT COUNT(*) as count FROM loan_payments WHERE loanId = ?")
      .get<{ count: number | string }>(loanId);

    if (Number(paymentRes?.count || 0) > 0) {
      throw new ServiceError("Pinjaman yang sudah memiliki riwayat pembayaran angsuran tidak dapat dihapus", 400);
    }

    // Periksa apakah pinjaman memiliki jurnal pencairan (reference_type = 'loan_disbursement' dan reference_id = loanId)
    const disbursementJournals = await database
      .query("SELECT id FROM journal_entries WHERE reference_type = 'loan_disbursement' AND reference_id = ?")
      .all<{ id: string }>(loanId);

    for (const entry of disbursementJournals) {
      const reversals = await database
        .query("SELECT id FROM journal_entries WHERE reference_type = 'reversal_of' AND reference_id = ?")
        .all<{ id: string }>(entry.id);
      for (const rev of reversals) {
        await database.run("DELETE FROM journal_lines WHERE journal_entry_id = ?", [rev.id]);
        await database.run("DELETE FROM journal_entries WHERE id = ?", [rev.id]);
      }
      await database.run("DELETE FROM journal_lines WHERE journal_entry_id = ?", [entry.id]);
      await database.run("DELETE FROM journal_entries WHERE id = ?", [entry.id]);
    }

    // Soft-delete: stamp deletedAt, keep all FK-referenced payment rows intact
    await database
      .query("UPDATE loans SET deletedAt = ? WHERE id = ?")
      .run(new Date().toISOString(), loanId);
  })();
}

// ---------------------------------------------------------------------------
// Batch Loan Import (CSV)
// ---------------------------------------------------------------------------

export type BatchLoanImportItem = {
  nik: string;
  loan_id?: string | null;
  nama_pinjaman: string;
  jumlah: number;
  tenor: number;
  tujuan: string;
  tanggal_pinjaman?: string | null;
  bunga?: number | null;
};

export type BatchLoanImportResult = {
  processedCount: number;
  failedCount: number;
  errors: Array<{ index: number; identifier: string; message: string }>;
};

export async function batchImportLoans(
  database: Db,
  items: BatchLoanImportItem[]
): Promise<BatchLoanImportResult> {
  let processedCount = 0;
  const errors: Array<{ index: number; identifier: string; message: string }> = [];

  const globalRate = await getBungaRatePercent(database);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const identifier = `NIK ${item.nik}`;

    try {
      // 1. Lookup member by NIK
      const cleanNik = String(item.nik).replace(/\D/g, "");
      const member = await database
        .query("SELECT id FROM members WHERE nik = ? AND deletedAt IS NULL LIMIT 1")
        .get<{ id: string }>(cleanNik);

      if (!member) {
        errors.push({ index: i, identifier, message: `Anggota dengan NIK ${item.nik} tidak ditemukan` });
        continue;
      }

      // 2. Create loan (status Menunggu first so we can approve)
      const { id: loanId } = await createLoan(database, {
        id: item.loan_id ?? undefined,
        memberId: member.id,
        name: item.nama_pinjaman,
        amount: item.jumlah,
        tenor: item.tenor,
        purpose: item.tujuan,
        status: "Menunggu",
        loanDate: item.tanggal_pinjaman ?? undefined,
      });

      // 3. Approve loan → auto-generates schedule + auto-journal
      const bungaRate = item.bunga != null ? item.bunga : globalRate;
      await updateLoanStatus(database, loanId, "Disetujui", {
        approvedDate: item.tanggal_pinjaman ?? undefined,
        interestRate: bungaRate,
      });

      processedCount++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memproses pinjaman";
      errors.push({ index: i, identifier, message: msg });
    }
  }

  return { processedCount, failedCount: errors.length, errors };
}

// ---------------------------------------------------------------------------
// Batch Payment Import / Angsuran (CSV)
// ---------------------------------------------------------------------------


export type GetLoansListFilter = {
  page: number;
  limit: number;
  includeArchived?: boolean;
  search?: string;
  status?: string;
  memberId?: string;
  fetchAll?: boolean;
};

export async function getLoansList(
  database: Db,
  filter: GetLoansListFilter
): Promise<{ data: LoanRow[]; total: number }> {
  const { page, limit, includeArchived, search, status, memberId, fetchAll } = filter;
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!includeArchived) {
    conditions.push("l.deletedAt IS NULL");
  }

  if (search) {
    conditions.push("(LOWER(COALESCE(m.name, l.name)) LIKE ? OR LOWER(l.purpose) LIKE ? OR LOWER(COALESCE(e.bank_name, '')) LIKE ? OR LOWER(COALESCE(e.bank_account_number, '')) LIKE ?)");
    const pattern = `%${search.toLowerCase()}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  if (status) {
    conditions.push("l.status = ?");
    params.push(status);
  }

  if (memberId) {
    conditions.push("l.memberId = ?");
    params.push(memberId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limitClause = fetchAll ? "" : "LIMIT ? OFFSET ?";
  const queryParams = fetchAll ? params : [...params, limit, offset];

  const rows = await database
    .query(`
      SELECT 
        l.*, 
        COALESCE(m.name, l.name) as name, 
        COALESCE(SUM(p.amount), 0) as paidAmount,
        e.bank_name as "destinationBank",
        e.bank_account_number as "destinationAccount",
        COALESCE(e.bank_account_holder, e.name, m.name) as "destinationName",
        l.pre_approved_at as "preApprovedAt",
        l.pre_approved_by as "preApprovedBy",
        l.approval_notes as "approvalNotes",
        l.rejection_reason as "rejectionReason"
      FROM loans l
      LEFT JOIN members m ON m.id = l.memberId
      LEFT JOIN loan_payments p ON l.id = p.loanId
      LEFT JOIN employees e ON (e.member_id = m.id OR (m.nik IS NOT NULL AND e.nik = m.nik))
      ${whereClause}
      GROUP BY l.id, m.name, e.bank_name, e.bank_account_number, e.bank_account_holder, e.name
      ORDER BY 
        CASE l.status
          WHEN 'Menunggu' THEN 1
          WHEN 'Menunggu Pencairan' THEN 2
          WHEN 'Disetujui' THEN 3
          WHEN 'Lunas' THEN 4
          WHEN 'Macet' THEN 5
          WHEN 'Ditolak' THEN 6
          ELSE 7
        END ASC,
        l.createdat DESC,
        l.id DESC
      ${limitClause}
    `)
    .all<LoanRow & { paidAmount?: number }>(...queryParams);

  const bungaRate = await getBungaRatePercent(database);
  const mappedLoans = rows.map((loan) => enrichLoanForList(loan, bungaRate));

  const countQuery = `
    SELECT COUNT(DISTINCT l.id) as count
    FROM loans l
    LEFT JOIN members m ON m.id = l.memberId
    LEFT JOIN employees e ON (e.member_id = m.id OR (m.nik IS NOT NULL AND e.nik = m.nik))
    ${whereClause}
  `;
  const totalRes = (await database.query(countQuery).get(...params)) as { count: number } | null;

  return {
    data: mappedLoans,
    total: totalRes?.count ? Number(totalRes.count) : 0,
  };
}

export async function getLoanPaymentSources(
  database: Db
): Promise<Array<{ id: string; code: string; name: string; type: string }>> {
  return database
    .query(`
      SELECT id, code, name, type 
      FROM accounts 
      WHERE code LIKE '111%'
      ORDER BY code ASC
    `)
    .all<{ id: string; code: string; name: string; type: string }>();
}

