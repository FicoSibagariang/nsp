import { Hono } from 'hono'
import db from '../../db'
import {
  earlySettlementSchema,
  earlySettlementRequestApproveSchema,
  earlySettlementRequestRejectSchema,
} from '../../schemas'
import { requirePermission } from '../../middleware'
import { parsePagination } from '../../services/pagination'
import {
  getEarlySettlementQuote,
  recordEarlySettlement,
  listAdminEarlySettlementRequests,
  approveEarlySettlementRequest,
  rejectEarlySettlementRequest,
} from '../../services/loanService'
import { requireRouteParam } from '../../lib/serviceResponse'
import { clearStatsCache } from '../stats'
import { audit, getActor, getClientIp } from '../../lib/audit'
import {
  notifyEarlySettlementApproved,
  notifyEarlySettlementRejected,
} from '../../services/waNotificationService'

const earlySettlementRoutes = new Hono()

earlySettlementRoutes.get('/early-settlement-requests', requirePermission('read:loans'), async (c) => {
  const { page, limit } = parsePagination(c.req.query('page'), c.req.query('limit'))
  const status = c.req.query('status')
  const search = c.req.query('search')

  const result = await listAdminEarlySettlementRequests(db, {
    status,
    search,
    page,
    limit,
  })

  return c.json({ success: true, data: result })
})

earlySettlementRoutes.post('/early-settlement-requests/:requestId/approve', requirePermission('create:payments'), async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const parsed = earlySettlementRequestApproveSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const requestId = requireRouteParam(c, 'requestId')
  const actor = getActor(c)

  const { request, settlement } = await approveEarlySettlementRequest(db, requestId, actor, parsed.data)

  await audit(db, {
    actor,
    action: 'approve_early_settlement_request',
    entity: 'loan_early_settlement_requests',
    entityId: requestId,
    after: {
      loanId: request?.loanId,
      paymentId: settlement.paymentId,
      payoffAmount: settlement.payoffAmount,
      waivedInterestAmount: settlement.waivedInterestAmount,
      waiveCurrentInterest: Boolean(parsed.data.waiveCurrentInterest),
      notes: parsed.data.notes || null,
      paymentTargetAccountId: parsed.data.paymentTargetAccountId || null,
    },
    ip: getClientIp(c),
  })

  notifyEarlySettlementApproved({
    memberName: request?.memberName || 'Anggota',
    memberPhone: request?.memberPhone || undefined,
    payoffAmount: settlement.payoffAmount,
    waivedInterestAmount: settlement.waivedInterestAmount,
    db,
  })

  clearStatsCache()
  return c.json({
    success: true,
    message: 'Pengajuan pelunasan dipercepat berhasil disetujui dan dibukukan',
    data: { request, settlement },
  })
})

earlySettlementRoutes.post('/early-settlement-requests/:requestId/reject', requirePermission('create:payments'), async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const parsed = earlySettlementRequestRejectSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const requestId = requireRouteParam(c, 'requestId')
  const actor = getActor(c)

  const request = await rejectEarlySettlementRequest(db, requestId, actor, parsed.data.rejectionReason)

  await audit(db, {
    actor,
    action: 'reject_early_settlement_request',
    entity: 'loan_early_settlement_requests',
    entityId: requestId,
    after: {
      loanId: request?.loanId,
      rejectionReason: parsed.data.rejectionReason,
    },
    ip: getClientIp(c),
  })

  notifyEarlySettlementRejected({
    memberName: request?.memberName || 'Anggota',
    memberPhone: request?.memberPhone || undefined,
    quotedAmount: request?.quotedAmount || 0,
    reason: parsed.data.rejectionReason,
    db,
  })

  return c.json({
    success: true,
    message: 'Pengajuan pelunasan dipercepat ditolak',
    data: request,
  })
})

earlySettlementRoutes.get('/:id/early-settlement-quote', requirePermission('read:loans'), async (c) => {
  const id = requireRouteParam(c, 'id')
  const dateQuery = c.req.query('date')
  const waiveCurrentInterest = c.req.query('waiveCurrentInterest') === 'true'
  const quote = await getEarlySettlementQuote(db, id, dateQuery, { waiveCurrentInterest })
  return c.json({ success: true, data: quote })
})

earlySettlementRoutes.post('/:id/early-settlement', requirePermission('create:payments'), async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const parsed = earlySettlementSchema.safeParse(body)

  if (!parsed.success) {
    return c.json({ success: false, errors: parsed.error.format() }, 400)
  }

  const id = requireRouteParam(c, 'id')
  const result = await recordEarlySettlement(db, id, parsed.data)

  await audit(db, {
    actor: getActor(c),
    action: 'early_settle_loan',
    entity: 'loans',
    entityId: id,
    after: {
      paymentId: result.paymentId,
      payoffAmount: result.payoffAmount,
      waivedInterestAmount: result.waivedInterestAmount,
      waiveCurrentInterest: Boolean(parsed.data.waiveCurrentInterest),
      notes: parsed.data.notes || null,
    },
    ip: getClientIp(c),
  })

  clearStatsCache()
  return c.json({
    success: true,
    message: 'Pelunasan dipercepat berhasil diproses',
    data: result,
  })
})

export default earlySettlementRoutes
