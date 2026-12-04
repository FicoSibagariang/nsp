import { Hono } from 'hono'
import { existsSync } from 'node:fs'
import { join, basename, extname } from 'node:path'
import db from '../../db'
import {
  loanDisbursementDateSchema,
  loanSchema,
  loanStatusSchema,
  batchLoanImportSchema,
} from '../../schemas'
import { requirePermission } from '../../middleware'
import { parsePagination } from '../../services/pagination'
import {
  createLoan,
  deleteLoan,
  updateLoanDisbursementDate,
  updateLoanStatus,
  batchImportLoans,
  getLoansList,
  getLoanPaymentSources,
} from '../../services/loanService'
import { getLoanAttachments } from '../../services/memberPortalService'
import { requireRouteParam } from '../../lib/serviceResponse'
import { clearStatsCache } from '../stats'
import { audit, getActor, getClientIp } from '../../lib/audit'

const applicationRoutes = new Hono()

applicationRoutes.get('/', requirePermission('read:loans'), async (c) => {
  const { page, limit } = parsePagination(c.req.query('page'), c.req.query('limit'))
  const fetchAll = c.req.query('all') === 'true'

  const { data: mappedLoans, total } = await getLoansList(db, {
    page,
    limit,
    includeArchived: c.req.query('includeArchived') === 'true',
    search: c.req.query('search')?.trim(),
    status: c.req.query('status')?.trim(),
    fetchAll,
  })

  return c.json({
    success: true,
    data: {
      data: mappedLoans,
      total,
      page,
      limit,
    },
  })
})

applicationRoutes.post('/', requirePermission('create:loans'), async (c) => {
  const body = await c.req.json()
  const parsed = loanSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const { id } = await createLoan(db, parsed.data)

  await audit(db, {
    actor: getActor(c),
    action: 'create_loan',
    entity: 'loans',
    entityId: id,
    after: {
      memberId: parsed.data.memberId,
      name: parsed.data.name,
      amount: parsed.data.amount,
      tenor: parsed.data.tenor,
      purpose: parsed.data.purpose,
      status: parsed.data.status,
    },
    ip: getClientIp(c),
  })

  clearStatsCache()
  return c.json({ success: true, message: 'Loan created successfully', id }, 201)
})

// Get Available Payment Sources (Cash/Bank accounts) for Loan Disbursement
applicationRoutes.get('/payment-sources', requirePermission('approve:loans'), async (c) => {
  const accounts = await getLoanPaymentSources(db)
  return c.json({ success: true, data: accounts })
})

applicationRoutes.get('/template-csv', requirePermission('create:loans'), async (c) => {
  const today = new Date().toISOString().split('T')[0]
  const lines = [
    'nik,nama_pinjaman,jumlah,tenor,tujuan,tanggal_pinjaman,bunga',
    `3171012345670001,Pinjaman Modal Usaha,5000000,12,Modal usaha warung,${today},`,
    `3171012345670002,Pinjaman Konsumtif,3000000,6,Kebutuhan rumah tangga,${today},`,
  ]
  const csvText = '\uFEFF' + lines.join('\r\n')
  c.header('Content-Type', 'text/csv; charset=utf-8')
  c.header('Content-Disposition', `attachment; filename="Template_Import_Pinjaman_${today}.csv"`)
  return c.text(csvText)
})

applicationRoutes.post('/batch-import', requirePermission('create:loans'), async (c) => {
  const body = await c.req.json()
  const parsed = batchLoanImportSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const result = await batchImportLoans(db, parsed.data.items)

  await audit(db, {
    actor: getActor(c),
    action: 'create_loan',
    entity: 'loans',
    after: { batchImportCount: result.processedCount, failedCount: result.failedCount },
    ip: getClientIp(c),
  })

  clearStatsCache()

  return c.json({
    success: true,
    message: `Berhasil mengimpor ${result.processedCount} pinjaman${result.failedCount > 0 ? `, ${result.failedCount} gagal` : ''}`,
    data: result,
  })
})

applicationRoutes.put('/:id/status', requirePermission('approve:loans'), async (c) => {
  const body = await c.req.json()
  const parsed = loanStatusSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const id = requireRouteParam(c, 'id')
  const actor = getActor(c)
  const { status, approvedDate, interestRate, paymentSourceAccountId, firstInstallmentDate, rejectionReason, approvalNotes } = parsed.data
  const { before } = await updateLoanStatus(db, id, status, {
    approvedDate,
    interestRate,
    paymentSourceAccountId,
    firstInstallmentDate,
    rejectionReason: rejectionReason ?? undefined,
    approvalNotes: approvalNotes ?? undefined,
    preApprovedBy: actor,
  })

  const action =
    status === 'Menunggu Pencairan'
      ? 'pre_approve_loan'
      : status === 'Disetujui'
      ? 'approve_loan'
      : 'reject_loan'
  await audit(db, {
    actor,
    action,
    entity: 'loans',
    entityId: id,
    before: before ? { status: before.status } : undefined,
    after: {
      status,
      approvedDate: approvedDate ?? null,
      interestRate: interestRate ?? null,
      paymentSourceAccountId: paymentSourceAccountId ?? null,
      firstInstallmentDate: firstInstallmentDate ?? null,
      rejectionReason: rejectionReason ?? null,
      approvalNotes: approvalNotes ?? null,
    },
    ip: getClientIp(c),
  })

  clearStatsCache()
  return c.json({ success: true, message: 'Loan status updated' })
})

applicationRoutes.put('/:id/disbursement-date', requirePermission('approve:loans'), async (c) => {
  const body = await c.req.json()
  const parsed = loanDisbursementDateSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const id = requireRouteParam(c, 'id')
  const { before, after } = await updateLoanDisbursementDate(db, id, parsed.data.disbursementDate)

  await audit(db, {
    actor: getActor(c),
    action: 'update_loan_disbursement',
    entity: 'loans',
    entityId: id,
    before,
    after,
    ip: getClientIp(c),
  })

  clearStatsCache()
  return c.json({ success: true, message: 'Tanggal pencairan diperbarui', data: after })
})

applicationRoutes.get('/:id/attachment', async (c) => {
  const id = requireRouteParam(c, 'id')
  const loan = await db
    .query('SELECT id, memberId, "attachmentUrl", "attachmentName" FROM loans WHERE id = ?')
    .get<{ id: string; memberId: string; attachmentUrl: string | null; attachmentName: string | null }>(id)

  if (!loan || !loan.attachmentUrl) {
    return c.json({ success: false, message: 'Lampiran pinjaman tidak ditemukan' }, 404)
  }

  const jwtPayload = c.get('jwtPayload') as Record<string, unknown> | undefined
  const role = jwtPayload?.role as string | undefined
  const sub = (jwtPayload?.sub || jwtPayload?.memberId) as string | undefined

  if (role !== 'admin' && role !== 'superadmin' && sub !== loan.memberId) {
    return c.json({ success: false, message: 'Akses ditolak: Dokumen bukan milik Anda' }, 403)
  }

  const safeFilename = basename(loan.attachmentUrl)
  const filePath = join(process.cwd(), 'uploads', 'loans', safeFilename)
  if (!existsSync(filePath)) {
    return c.json({ success: false, message: 'File lampiran tidak ditemukan' }, 404)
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

applicationRoutes.get('/:id/attachments', requirePermission('read:loans'), async (c) => {
  const id = requireRouteParam(c, 'id')
  const attachments = await getLoanAttachments(db, id)
  return c.json({ success: true, data: attachments })
})

applicationRoutes.delete('/:id', requirePermission('delete:loans'), async (c) => {
  const id = requireRouteParam(c, 'id')
  await deleteLoan(db, id)

  await audit(db, {
    actor: getActor(c),
    action: 'archive_loan',
    entity: 'loans',
    entityId: id,
    after: { deletedAt: new Date().toISOString() },
    ip: getClientIp(c),
  })

  clearStatsCache()
  return c.json({ success: true, message: 'Loan archived successfully' })
})

export default applicationRoutes
