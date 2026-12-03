import { Hono } from 'hono'
import applicationRoutes from './loans/applicationRoutes'
import paymentRoutes from './loans/paymentRoutes'
import earlySettlementRoutes from './loans/earlySettlementRoutes'

const loans = new Hono()

loans.route('/', earlySettlementRoutes)
loans.route('/', paymentRoutes)
loans.route('/', applicationRoutes)

export default loans
