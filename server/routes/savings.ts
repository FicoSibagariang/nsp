import { Hono } from 'hono'
import { existsSync } from 'node:fs'
import { join, basename, extname } from 'node:path'
import db from '../db'
import { requirePermission } from '../middleware'
import { parsePagination } from '../services/pagination'
import {
  batchSavingsImportSchema,
  savingsWithdrawalApproveSchema,
  savingsWithdrawalRejectSchema,
  savingsDepositApproveSchema,
  savingsDepositRejectSchema,
  savingsPayrollWajibSettleSchema,
} from '../schemas'
import {
  batchImportSavings,
  getSavingsTransactions,
  getUnpaidPokokMembers,
  getSavingsPaymentSources,
  getSavingsPayrollWajibRecap,
  settleSavingsPayrollWajib,
} from '../services/savingsService'
import {
  getWithdrawalsList,
  approveSavingsWithdrawal,
  rejectSavingsWithdrawal,
} from '../services/savingsWithdrawalService'
import {
  getDepositsList,
  approveSavingsDeposit,
  rejectSavingsDeposit,
} from '../services/savingsDepositService'
import {
  notifySavingsWithdrawalApproved,
  notifySavingsWithdrawalRejected,
} from '../services/waNotificationService'
import { audit, getActor, getClientIp } from '../lib/audit'
import { clearStatsCache } from './stats'

const savings = new Hono()

savings.get('/transactions', requirePermission('read:members'), async (c) => {
  const { page, limit } = parsePagination(c.req.query('page'), c.req.query('limit'))
  const { rows, total } = await getSavingsTransactions(db, page, limit)

  return c.json({
    success: true,
    data: {
      data: rows,
      total,
      page,
      limit
    }
  })
})

savings.get('/template-csv', requirePermission('read:members'), async (c) => {
  const unpaidMembers = await getUnpaidPokokMembers(db)

  const today = new Date().toISOString().split('T')[0]
  const lines = ['nik,nama,jenis_simpanan,nominal,tanggal']

  if (unpaidMembers.length > 0) {
    for (const m of unpaidMembers) {
      const safeName = m.name.includes(',') ? `"${m.name.replace(/"/g, '""')}"` : m.name
      lines.push(`${m.nik || ''},${safeName},pokok,500000,${today}`)
    }
  } else {
    lines.push(`3171012345670001,Budi Santoso,pokok,500000,${today}`)
    lines.push(`3171012345670002,Siti Rahma,pokok,500000,${today}`)
  }

  const csvText = '\uFEFF' + lines.join('\r\n')
  c.header('Content-Type', 'text/csv; charset=utf-8')
  c.header('Content-Disposition', `attachment; filename="Template_Import_Simpanan_${today}.csv"`)
  return c.text(csvText)
})

savings.post('/batch-import', requirePermission('update:savings'), async (c) => {
  const body = await c.req.json()
  const parsed = batchSavingsImportSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const result = await batchImportSavings(db, parsed.data.items, getActor(c))

  await audit(db, {
    actor: getActor(c),
    action: 'update_savings',
    entity: 'members',
    after: { batchImportCount: result.processedCount, failedCount: result.failedCount },
    ip: getClientIp(c),
  })

  clearStatsCache()

  return c.json({
    success: true,
    message: `Berhasil mengimpor ${result.processedCount} data simpanan`,
    data: result,
  })
})

// Get payment sources (Kas / Bank) for disbursement
savings.get('/payment-sources', requirePermission('read:members'), async (c) => {
  const accounts = await getSavingsPaymentSources(db)
  return c.json({ success: true, data: accounts })
})

// List voluntary savings withdrawal requests (with filters)
savings.get('/withdrawals', requirePermission('read:members'), async (c) => {
  const status = c.req.query('status')
  const memberId = c.req.query('memberId')
  const { page, limit } = parsePagination(c.req.query('page'), c.req.query('limit'))

  const result = await getWithdrawalsList(db, {
    status,
    memberId,
    page,
    limit,
  })

  return c.json({
    success: true,
    data: result,
  })
})

// Approve voluntary savings withdrawal request
savings.post('/withdrawals/:id/approve', requirePermission('update:savings'), async (c) => {
  const id = c.req.param('id')
  if (!id) {
    return c.json({ success: false, message: 'ID penarikan diperlukan' }, 400)
  }
  const body = await c.req.json().catch(() => ({}))
  const parsed = savingsWithdrawalApproveSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const actor = getActor(c) || 'admin'
  try {
    const result = await approveSavingsWithdrawal(
      db,
      id,
      actor,
      parsed.data.paymentSourceAccountId
    )

    await audit(db, {
      actor,
      action: 'approve_savings_withdrawal',
      entity: 'savings_withdrawals',
      entityId: id,
      after: {
        amount: result.amount,
        memberId: result.memberId,
        paymentSourceAccountId: parsed.data.paymentSourceAccountId,
      },
      ip: getClientIp(c),
    })

    clearStatsCache()

    notifySavingsWithdrawalApproved({
      memberName: result.memberName || 'Anggota',
      memberCode: result.memberCode,
      memberPhone: result.memberPhone,
      amount: result.amount,
      destinationBank: result.destinationBank,
      destinationAccount: result.destinationAccount,
      destinationName: result.destinationName,
      paymentSourceName: result.paymentSourceName,
      approvedBy: actor,
      db,
    }).catch((err) => console.warn('[WA-Notification] Failed to notify savings withdrawal approval:', err));

    return c.json({
      success: true,
      message: `Penarikan simpanan sukarela sebesar Rp ${Number(result.amount).toLocaleString('id-ID')} berhasil disetujui dan dibukukan.`,
      data: result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menyetujui penarikan simpanan sukarela'
    return c.json({ success: false, message }, 400)
  }
})

// Reject voluntary savings withdrawal request
savings.post('/withdrawals/:id/reject', requirePermission('update:savings'), async (c) => {
  const id = c.req.param('id')
  if (!id) {
    return c.json({ success: false, message: 'ID penarikan diperlukan' }, 400)
  }
  const body = await c.req.json().catch(() => ({}))
  const parsed = savingsWithdrawalRejectSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const actor = getActor(c) || 'admin'
  try {
    const result = await rejectSavingsWithdrawal(
      db,
      id,
      actor,
      parsed.data.rejectionReason
    )

    await audit(db, {
      actor,
      action: 'reject_savings_withdrawal',
      entity: 'savings_withdrawals',
      entityId: id,
      after: {
        amount: result.amount,
        memberId: result.memberId,
        rejectionReason: parsed.data.rejectionReason,
      },
      ip: getClientIp(c),
    })

    clearStatsCache()

    notifySavingsWithdrawalRejected({
      memberName: result.memberName || 'Anggota',
      memberPhone: result.memberPhone,
      amount: result.amount,
      reason: parsed.data.rejectionReason,
      db,
    }).catch((err) => console.warn('[WA-Notification] Failed to notify savings withdrawal rejection:', err));

    return c.json({
      success: true,
      message: 'Permohonan penarikan simpanan sukarela berhasil ditolak.',
      data: result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menolak penarikan simpanan sukarela'
    return c.json({ success: false, message }, 400)
  }
})

// List savings deposit confirmations (for admin/treasurer review)
savings.get('/deposits', requirePermission('read:members'), async (c) => {
  const { page, limit } = parsePagination(c.req.query('page'), c.req.query('limit'))
  const status = c.req.query('status') || undefined
  const savingsType = c.req.query('savingsType') || undefined
  const memberId = c.req.query('memberId') || undefined

  const result = await getDepositsList(db, {
    status,
    savingsType,
    memberId,
    page,
    limit,
  })

  return c.json({
    success: true,
    data: result,
  })
})

// Get proof document with IDOR check
savings.get('/deposits/:id/proof', async (c) => {
  const id = c.req.param('id')
  if (!id) {
    return c.json({ success: false, message: 'ID konfirmasi setoran diperlukan' }, 400)
  }

  const deposit = await db
    .query('SELECT id, member_id, proof_url FROM savings_deposits WHERE id = ?')
    .get<{ id: string; member_id: string; proof_url: string | null }>(id)

  if (!deposit || !deposit.proof_url) {
    return c.json({ success: false, message: 'Bukti transfer tidak ditemukan' }, 404)
  }

  const jwtPayload = c.get('jwtPayload') as Record<string, unknown> | undefined
  const role = jwtPayload?.role as string | undefined
  const sub = (jwtPayload?.sub || jwtPayload?.memberId) as string | undefined

  if (role !== 'admin' && role !== 'superadmin' && sub !== deposit.member_id) {
    return c.json({ success: false, message: 'Akses ditolak: Dokumen bukan milik Anda' }, 403)
  }

  const safeFilename = basename(deposit.proof_url)
  const filePath = join(process.cwd(), 'uploads', 'savings', safeFilename)
  if (!existsSync(filePath)) {
    return c.json({ success: false, message: 'File bukti transfer tidak ditemukan' }, 404)
  }

  const ext = extname(safeFilename).toLowerCase()
  const mimeMap: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.heic': 'image/heic',
  }
  const contentType = mimeMap[ext] || 'application/octet-stream'
  const file = Bun.file(filePath)

  return new Response(file, {
    headers: {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
    },
  })
})

// Approve savings deposit confirmation (books transaction & updates member savings)
savings.post('/deposits/:id/approve', requirePermission('update:savings'), async (c) => {
  const id = c.req.param('id')
  if (!id) {
    return c.json({ success: false, message: 'ID konfirmasi setoran diperlukan' }, 400)
  }
  const body = await c.req.json().catch(() => ({}))
  const parsed = savingsDepositApproveSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const actor = getActor(c) || 'admin'
  try {
    const result = await approveSavingsDeposit(
      db,
      id,
      actor,
      parsed.data.paymentTargetAccountId,
      parsed.data.savingsType
    )

    await audit(db, {
      actor,
      action: 'approve_savings_deposit',
      entity: 'savings_deposits',
      entityId: id,
      before:
        result?.previousSavingsType && result.previousSavingsType !== result.savingsType
          ? { savingsType: result.previousSavingsType }
          : undefined,
      after: {
        amount: result?.amount,
        memberId: result?.memberId,
        savingsType: result?.savingsType,
        paymentTargetAccountId: parsed.data.paymentTargetAccountId,
      },
      ip: getClientIp(c),
    })

    clearStatsCache()

    return c.json({
      success: true,
      message: `Konfirmasi setoran simpanan ${result?.savingsType} sebesar Rp ${Number(result?.amount).toLocaleString('id-ID')} berhasil disetujui dan dibukukan.`,
      data: result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menyetujui setoran simpanan'
    return c.json({ success: false, message }, 400)
  }
})

// Reject savings deposit confirmation
savings.post('/deposits/:id/reject', requirePermission('update:savings'), async (c) => {
  const id = c.req.param('id')
  if (!id) {
    return c.json({ success: false, message: 'ID konfirmasi setoran diperlukan' }, 400)
  }
  const body = await c.req.json().catch(() => ({}))
  const parsed = savingsDepositRejectSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const actor = getActor(c) || 'admin'
  try {
    const result = await rejectSavingsDeposit(
      db,
      id,
      actor,
      parsed.data.rejectionReason
    )

    await audit(db, {
      actor,
      action: 'reject_savings_deposit',
      entity: 'savings_deposits',
      entityId: id,
      after: {
        amount: result.amount,
        memberId: result.memberId,
        rejectionReason: parsed.data.rejectionReason,
      },
      ip: getClientIp(c),
    })

    clearStatsCache()

    return c.json({
      success: true,
      message: 'Konfirmasi setoran simpanan berhasil ditolak.',
      data: result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menolak setoran simpanan'
    return c.json({ success: false, message }, 400)
  }
})

// Payroll Mandatory Savings (Simpanan Wajib) Recap
savings.get('/payroll/recap-wajib', requirePermission('read:members'), async (c) => {
  const month = c.req.query('month') || c.req.query('periodMonth') || new Date().toISOString().substring(0, 7)
  try {
    const recap = await getSavingsPayrollWajibRecap(db, month)
    return c.json({
      success: true,
      data: recap,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal mengambil rekap simpanan wajib payroll'
    return c.json({ success: false, message }, 400)
  }
})

// Payroll Mandatory Savings 1-Click Settlement
savings.post('/payroll/settle-wajib', requirePermission('update:savings'), async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const parsed = savingsPayrollWajibSettleSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const actor = getActor(c) || 'admin'
  try {
    const result = await settleSavingsPayrollWajib(
      db,
      parsed.data,
      actor
    )

    await audit(db, {
      actor,
      action: 'settle_savings_payroll_wajib',
      entity: 'members',
      after: {
        periodMonth: result.periodMonth,
        settledMembersCount: result.settledMembersCount,
        totalSettledAmount: result.totalSettledAmount,
        journalEntryId: result.journalEntryId,
      },
      ip: getClientIp(c),
    })

    clearStatsCache()

    return c.json({
      success: true,
      message: `Berhasil membukukan simpanan wajib payroll untuk ${result.settledMembersCount} anggota (Total: Rp ${result.totalSettledAmount.toLocaleString('id-ID')})`,
      data: result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal membukukan simpanan wajib payroll'
    return c.json({ success: false, message }, 400)
  }
})

export default savings
