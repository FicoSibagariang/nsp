import defaultDb, { type Db } from '../db'
import type { ReportMembersStats, ReportLoansStats, InterestPaymentRow } from '../db/entities'
import { calculateLoanInterest } from './loanService'

interface CashflowAggregateRow {
  category: 'inflow' | 'outflow'
  counter_code: string
  counter_name: string
  counter_type: string
  reference_type: string
  total: number | string
}

interface AccountBalanceRow {
  code: string
  name: string
  type: string
  normal_balance: string
  total_debit: number | string
  total_credit: number | string
}

export async function getReportsSummary(database: Db = defaultDb) {
  const memberStats = await database.query(`
    SELECT 
      COUNT(*) as "totalMembers",
      SUM(CASE WHEN status = 'Aktif' THEN 1 ELSE 0 END) as "activeMembers",
      SUM(CASE WHEN status = 'Pasif' THEN 1 ELSE 0 END) as "passiveMembers",
      SUM(simpananPokok) as "totalPokok",
      SUM(simpananWajib) as "totalWajib",
      SUM(simpananSukarela) as "totalSukarela",
      SUM(totalSavings) as "totalSavings"
    FROM members
    WHERE deletedAt IS NULL
  `).get<ReportMembersStats>()

  const loanStats = await database.query(`
    SELECT 
      COUNT(*) as "totalLoansCount",
      SUM(amount) as "totalLoansAmount",
      SUM(CASE WHEN status = 'Disetujui' THEN amount ELSE 0 END) as "activeLoansAmount",
      SUM(CASE WHEN status = 'Macet' THEN amount ELSE 0 END) as "badLoansAmount",
      SUM(CASE WHEN status = 'Lunas' THEN amount ELSE 0 END) as "paidLoansAmount"
    FROM loans
    WHERE deletedAt IS NULL
  `).get<ReportLoansStats>()

  const loanPaymentsStats = await database.query(`
    SELECT SUM(lp.amount) as "totalPaymentsReceived"
    FROM loan_payments lp
    JOIN loans l ON lp.loanId = l.id AND l.deletedAt IS NULL
  `).get<{ totalPaymentsReceived: number | null }>()

  return {
    members: {
      totalMembers: memberStats?.totalMembers || 0,
      activeMembers: memberStats?.activeMembers || 0,
      passiveMembers: memberStats?.passiveMembers || 0,
      totalPokok: memberStats?.totalPokok || 0,
      totalWajib: memberStats?.totalWajib || 0,
      totalSukarela: memberStats?.totalSukarela || 0,
      totalSavings: memberStats?.totalSavings || 0
    },
    loans: {
      totalLoansCount: loanStats?.totalLoansCount || 0,
      totalLoansAmount: loanStats?.totalLoansAmount || 0,
      activeLoansAmount: loanStats?.activeLoansAmount || 0,
      badLoansAmount: loanStats?.badLoansAmount || 0,
      paidLoansAmount: loanStats?.paidLoansAmount || 0,
      totalPaymentsReceived: loanPaymentsStats?.totalPaymentsReceived || 0
    },
    timestamp: new Date().toISOString()
  }
}

export async function getMonthlyInterestReport(year: string, database: Db = defaultDb) {
  const bungaSetting = await database.query("SELECT value FROM settings WHERE key = 'bungaPinjaman'").get<{ value: string }>()
  const bungaRate = parseFloat(bungaSetting?.value || '18')

  const payments = await database.query(`
    SELECT lp.amount as paymentAmount, l.amount as principalAmount, l.tenor, lp.paymentDate
    FROM loan_payments lp
    JOIN loans l ON lp.loanId = l.id
    WHERE TO_CHAR(lp.paymentDate::timestamp, 'YYYY') = ?
  `).all<InterestPaymentRow>(year)

  // Initialize all 12 months
  const monthlyInterestMap: Record<string, number> = {}
  for (let m = 1; m <= 12; m++) {
    const monthKey = `${year}-${String(m).padStart(2, '0')}`
    monthlyInterestMap[monthKey] = 0
  }

  for (const p of payments) {
    const pAmt = Number(p.paymentAmount ?? 0)
    const princAmt = Number(p.principalAmount ?? 0)
    const { interestAmount, totalAmount } = calculateLoanInterest(princAmt, p.tenor ?? 0, bungaRate)
    const interestPaid = totalAmount > 0 ? Math.round(pAmt * (interestAmount / totalAmount)) : 0
    
    const paymentDate = p.paymentDate
    if (paymentDate) {
      const monthKey = paymentDate.substring(0, 7) // YYYY-MM
      if (monthlyInterestMap[monthKey] !== undefined) {
        monthlyInterestMap[monthKey] += interestPaid
      }
    }
  }

  const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]
  const data = Object.entries(monthlyInterestMap).map(([key, val]) => {
    const monthIndex = parseInt(key.split('-')[1]) - 1
    return {
      monthKey: key,
      monthName: monthNames[monthIndex],
      interestIncome: val
    }
  }).sort((a, b) => a.monthKey.localeCompare(b.monthKey))

  return data
}

export async function getRevenueProjectionReport(year: string, database: Db = defaultDb) {
  // 1. All realized revenues from journals in the specified year (accounts of type 'REVENUE')
  const realizedRevenueRows = await database.query(`
    SELECT 
      a.code,
      a.name,
      SUM(jl.credit - jl.debit) as "total"
    FROM journal_lines jl
    JOIN accounts a ON jl.account_id = a.id
    JOIN journal_entries je ON jl.journal_entry_id = je.id
    WHERE a.type = 'REVENUE' AND TO_CHAR(je.transaction_date, 'YYYY') = ?
    GROUP BY a.code, a.name
    ORDER BY a.code ASC
  `).all<{ code: string; name: string; total: number | string }>(year)

  let totalRealizedRevenue = 0
  const revenueBreakdown: Array<{ code: string; name: string; total: number }> = []
  for (const r of realizedRevenueRows) {
    const val = Math.round(Number(r.total || 0))
    totalRealizedRevenue += val
    revenueBreakdown.push({ code: r.code, name: r.name, total: val })
  }

  // 2. Realized interest breakdown per month (Akun 41101)
  const realizedRows = await database.query(`
    SELECT 
      TO_CHAR(je.transaction_date, 'YYYY-MM') as "monthKey",
      SUM(CASE WHEN jl.credit > 0 THEN jl.credit ELSE -jl.debit END) as "interest"
    FROM journal_lines jl
    JOIN accounts a ON jl.account_id = a.id
    JOIN journal_entries je ON jl.journal_entry_id = je.id
    WHERE a.code = '41101' AND TO_CHAR(je.transaction_date, 'YYYY') = ?
    GROUP BY TO_CHAR(je.transaction_date, 'YYYY-MM')
  `).all<{ monthKey: string; interest: number | string }>(year)

  let totalRealizedInterest = 0
  const realizedMap: Record<string, number> = {}
  for (const r of realizedRows) {
    const val = Math.round(Number(r.interest || 0))
    realizedMap[r.monthKey] = val
    totalRealizedInterest += val
  }
  if (totalRealizedInterest > totalRealizedRevenue) {
    totalRealizedRevenue = totalRealizedInterest
  }
  const totalRealizedOtherRevenue = Math.max(0, totalRealizedRevenue - totalRealizedInterest)

  // 3. All realized expenses from journals in the specified year (accounts of type 'EXPENSE')
  const realizedExpenseRows = await database.query(`
    SELECT 
      a.code,
      a.name,
      SUM(jl.debit - jl.credit) as "total"
    FROM journal_lines jl
    JOIN accounts a ON jl.account_id = a.id
    JOIN journal_entries je ON jl.journal_entry_id = je.id
    WHERE a.type = 'EXPENSE' AND TO_CHAR(je.transaction_date, 'YYYY') = ?
    GROUP BY a.code, a.name
    ORDER BY a.code ASC
  `).all<{ code: string; name: string; total: number | string }>(year)

  let totalRealizedExpense = 0
  const expenseBreakdown: Array<{ code: string; name: string; total: number }> = []
  for (const r of realizedExpenseRows) {
    const val = Math.round(Number(r.total || 0))
    totalRealizedExpense += val
    expenseBreakdown.push({ code: r.code, name: r.name, total: val })
  }

  // 4. Projected pending installments for the remainder of the year (dueDate >= CURRENT_DATE and dueDate in year)
  const projectedRows = await database.query(`
    SELECT 
      TO_CHAR(ls.dueDate, 'YYYY-MM') as "monthKey",
      COUNT(*) as "installmentsCount",
      SUM(ls.principalAmount) as "projectedPrincipal",
      SUM(ls.interestAmount) as "projectedInterest",
      SUM(ls.principalAmount + ls.interestAmount) as "projectedTotal"
    FROM loan_schedules ls
    JOIN loans l ON ls.loanId = l.id
    WHERE l.status IN ('Disetujui', 'Macet') AND l.deletedAt IS NULL
      AND ls.status = 'Pending'
      AND ls.dueDate >= CURRENT_DATE
      AND TO_CHAR(ls.dueDate, 'YYYY') = ?
    GROUP BY TO_CHAR(ls.dueDate, 'YYYY-MM')
    ORDER BY "monthKey" ASC
  `).all<{
    monthKey: string;
    installmentsCount: number | string;
    projectedPrincipal: number | string;
    projectedInterest: number | string;
    projectedTotal: number | string;
  }>(year)

  let totalProjectedInterest = 0
  let totalProjectedPrincipal = 0
  let totalProjectedCashInflow = 0
  let totalProjectedInstallments = 0

  const projectedMap: Record<string, {
    installmentsCount: number;
    projectedPrincipal: number;
    projectedInterest: number;
    projectedTotal: number;
  }> = {}

  for (const p of projectedRows) {
    const count = Number(p.installmentsCount || 0)
    const principal = Math.round(Number(p.projectedPrincipal || 0))
    const interest = Math.round(Number(p.projectedInterest || 0))
    const total = Math.round(Number(p.projectedTotal || 0))

    projectedMap[p.monthKey] = {
      installmentsCount: count,
      projectedPrincipal: principal,
      projectedInterest: interest,
      projectedTotal: total,
    }

    totalProjectedInterest += interest
    totalProjectedPrincipal += principal
    totalProjectedCashInflow += total
    totalProjectedInstallments += count
  }

  // 5. Monthly 12-month calendar breakdown (Jan - Dec)
  const monthNames = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ]

  const monthlyBreakdown = []
  for (let m = 1; m <= 12; m++) {
    const monthStr = String(m).padStart(2, '0')
    const monthKey = `${year}-${monthStr}`
    const realizedInterest = realizedMap[monthKey] || 0
    const proj = projectedMap[monthKey]

    monthlyBreakdown.push({
      monthKey,
      monthName: monthNames[m - 1],
      realizedInterest,
      projectedInterest: proj ? proj.projectedInterest : 0,
      projectedPrincipal: proj ? proj.projectedPrincipal : 0,
      projectedTotal: proj ? proj.projectedTotal : 0,
      installmentsCount: proj ? proj.installmentsCount : 0,
    })
  }

  // 6. Year-end Profit / Loss Projection
  const totalProjectedRevenue = totalRealizedRevenue + totalProjectedInterest
  const projectedNetIncome = totalProjectedRevenue - totalRealizedExpense
  const profitStatus: 'profit' | 'loss' | 'even' =
    projectedNetIncome > 0 ? 'profit' : projectedNetIncome < 0 ? 'loss' : 'even'

  return {
    year,
    summary: {
      totalRealizedInterest,
      totalRealizedOtherRevenue,
      totalRealizedRevenue,
      totalProjectedInterest,
      totalEstimatedFullYearInterest: totalRealizedInterest + totalProjectedInterest,
      totalProjectedRevenue,
      totalRealizedExpense,
      projectedNetIncome,
      profitStatus,
      totalProjectedPrincipal,
      totalProjectedCashInflow,
      totalProjectedInstallments,
    },
    revenueBreakdown,
    expenseBreakdown,
    monthlyBreakdown,
  }
}

export async function getAccountsReceivableReport(database: Db = defaultDb) {
  return await database.query(`
    SELECT 
      m.name as "memberName", 
      l.id as "loanId", 
      CAST(l.amount AS INT) as "principal", 
      CAST(COALESCE(l.totalAmount, l.amount) AS INT) as "totalAmount", 
      CAST(COALESCE(SUM(p.amount), 0) AS INT) as "paidAmount",
      CAST(COALESCE(l.totalAmount, l.amount) - COALESCE(SUM(p.amount), 0) AS INT) as "remainingAmount", 
      l.status
    FROM loans l
    JOIN members m ON l.memberId = m.id
    LEFT JOIN loan_payments p ON l.id = p.loanId
    WHERE l.status IN ('Disetujui', 'Macet') AND l.deletedAt IS NULL
    GROUP BY l.id, m.name
    ORDER BY "remainingAmount" DESC
  `).all()
}

export async function getSavingsMemberReport(database: Db = defaultDb) {
  return await database.query(`
    SELECT 
      name as "memberName", 
      CAST(simpananPokok AS INT) as "simpananPokok", 
      CAST(simpananWajib AS INT) as "simpananWajib", 
      CAST(simpananSukarela AS INT) as "simpananSukarela", 
      CAST(totalSavings AS INT) as "totalSavings"
    FROM members
    WHERE deletedAt IS NULL
    ORDER BY name ASC
  `).all()
}

const getDetailLabel = (category: string, counterCode: string, counterName: string, _refType: string) => {
  if (category === 'inflow') {
    switch (counterCode) {
      case '31101': return 'Penerimaan Simpanan Pokok Anggota'
      case '31102': return 'Penerimaan Simpanan Wajib Anggota'
      case '21101': return 'Penerimaan Simpanan Sukarela Anggota'
      case '11201': return 'Penerimaan Angsuran Pokok Pinjaman'
      case '41101': return 'Penerimaan Jasa / Bunga Pinjaman'
      case '41102': return 'Penerimaan Provisi & Administrasi Pinjaman'
      case '41103': return 'Penerimaan Biaya Layanan Gaji Awal (EWA)'
      case '11301': return 'Pelunasan Payroll Kasbon Gaji (EWA)'
      case '42101': return 'Penerimaan Jasa Giro / Bunga Bank'
      case '42102': return 'Penerimaan Pendapatan Denda'
      case '21201': return 'Penerimaan Kas Awal / Beban Yang Masih Harus Dibayar'
      default: return `Penerimaan: ${counterName}`
    }
  } else {
    switch (counterCode) {
      case '11201': return 'Pencairan Penyaluran Pinjaman Anggota'
      case '21101': return 'Penarikan Simpanan Sukarela Anggota'
      case '11301': return 'Pencairan Kasbon Gaji Awal (EWA)'
      case '61101': return 'Pembayaran Beban Gaji & Tunjangan'
      case '61201': return 'Pembayaran Beban Operasional Kantor'
      case '61301': return 'Pembayaran Beban Pelaksanaan RAT'
      case '12101': return 'Pengeluaran Pembelian Peralatan Kantor'
      case '11401': return 'Pengeluaran Pembelian Perlengkapan Kantor'
      default: return `Pengeluaran: ${counterName}`
    }
  }
}

export async function getCashflowStatementReport(startDate?: string, endDate?: string, database: Db = defaultDb) {
  let dateFilterJe = ''
  const params: string[] = []
  if (startDate && endDate) {
    dateFilterJe = `AND je.transaction_date >= ? AND je.transaction_date <= ?`
    params.push(startDate, endDate)
  } else if (startDate) {
    dateFilterJe = `AND je.transaction_date >= ?`
    params.push(startDate)
  } else if (endDate) {
    dateFilterJe = `AND je.transaction_date <= ?`
    params.push(endDate)
  }

  const query = `
    SELECT 
      CASE WHEN jl.debit > 0 THEN 'inflow' ELSE 'outflow' END as category, 
      COALESCE(a_counter.code, 'other') as counter_code,
      COALESCE(a_counter.name, 'Lain-lain') as counter_name,
      COALESCE(a_counter.type, 'OTHER') as counter_type,
      COALESCE(je.reference_type, 'jurnal_umum') as reference_type,
      SUM(CASE WHEN jl.debit > 0 THEN jl_counter.credit ELSE jl_counter.debit END) as total
    FROM journal_lines jl
    JOIN journal_entries je ON jl.journal_entry_id = je.id
    JOIN accounts a ON jl.account_id = a.id
    LEFT JOIN journal_lines jl_counter ON jl.journal_entry_id = jl_counter.journal_entry_id AND jl.id != jl_counter.id
    LEFT JOIN accounts a_counter ON jl_counter.account_id = a_counter.id
    WHERE a.code IN ('11101', '11102') AND (a_counter.code NOT IN ('11101', '11102') OR a_counter.code IS NULL) ${dateFilterJe}
    GROUP BY category, counter_code, counter_name, counter_type, reference_type
    ORDER BY category, total DESC
  `

  const rows = await database.query(query).all<CashflowAggregateRow>(...params)
  return rows.map((r) => ({
    category: r.category,
    subcategory: r.counter_name || r.reference_type,
    accountCode: r.counter_code,
    accountName: r.counter_name,
    label: getDetailLabel(r.category, r.counter_code, r.counter_name, r.reference_type),
    total: Number(r.total || 0)
  }))
}

export async function getIncomeStatementReport(startDate?: string, endDate?: string, database: Db = defaultDb) {
  let dateFilterJe = ''
  const params: string[] = []
  if (startDate && endDate) {
    dateFilterJe = `WHERE je.transaction_date >= ? AND je.transaction_date <= ?`
    params.push(startDate, endDate)
  } else if (startDate) {
    dateFilterJe = `WHERE je.transaction_date >= ?`
    params.push(startDate)
  } else if (endDate) {
    dateFilterJe = `WHERE je.transaction_date <= ?`
    params.push(endDate)
  }

  const query = `
    SELECT 
      a.code, a.name, a.type, a.normal_balance,
      COALESCE(SUM(jl.debit), 0) as total_debit, COALESCE(SUM(jl.credit), 0) as total_credit
    FROM accounts a
    LEFT JOIN (
      SELECT jl.* 
      FROM journal_lines jl 
      JOIN journal_entries je ON jl.journal_entry_id = je.id
      ${dateFilterJe}
    ) jl ON a.id = jl.account_id
    WHERE a.type IN ('REVENUE', 'EXPENSE')
    GROUP BY a.code, a.name, a.type, a.normal_balance
    ORDER BY a.code
  `
  const rows = await database.query(query).all<AccountBalanceRow>(...params)
  
  const revenues = rows.filter((r) => r.type === 'REVENUE').map((r) => ({ ...r, balance: Number(r.total_credit) - Number(r.total_debit) }))
  const expenses = rows.filter((r) => r.type === 'EXPENSE').map((r) => ({ ...r, balance: Number(r.total_debit) - Number(r.total_credit) }))
  
  const totalRevenue = revenues.reduce((sum, r) => sum + r.balance, 0)
  const totalExpense = expenses.reduce((sum, r) => sum + r.balance, 0)
  const netIncome = totalRevenue - totalExpense

  return { revenues, expenses, totalRevenue, totalExpense, netIncome }
}

export async function getBalanceSheetReport(endDate?: string, database: Db = defaultDb) {
  let dateFilterJe = ''
  const params: string[] = []
  if (endDate) {
    dateFilterJe = `WHERE je.transaction_date <= ?`
    params.push(endDate)
  }

  const query = `
    SELECT 
      a.code, a.name, a.type, a.normal_balance,
      COALESCE(SUM(jl.debit), 0) as total_debit, COALESCE(SUM(jl.credit), 0) as total_credit
    FROM accounts a
    LEFT JOIN (
      SELECT jl.* 
      FROM journal_lines jl 
      JOIN journal_entries je ON jl.journal_entry_id = je.id
      ${dateFilterJe}
    ) jl ON a.id = jl.account_id
    WHERE a.type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')
    GROUP BY a.code, a.name, a.type, a.normal_balance
    ORDER BY a.code
  `
  const rows = await database.query(query).all<AccountBalanceRow>(...params)
  
  const revenues = rows.filter((r) => r.type === 'REVENUE').map((r) => Number(r.total_credit) - Number(r.total_debit))
  const expenses = rows.filter((r) => r.type === 'EXPENSE').map((r) => Number(r.total_debit) - Number(r.total_credit))
  const netIncome = revenues.reduce((a, b) => a + b, 0) - expenses.reduce((a, b) => a + b, 0)

  const assets = rows.filter((r) => r.type === 'ASSET').map((r) => ({ ...r, balance: Number(r.total_debit) - Number(r.total_credit) }))
  const liabilities = rows.filter((r) => r.type === 'LIABILITY').map((r) => ({ ...r, balance: Number(r.total_credit) - Number(r.total_debit) }))
  const equity = rows.filter((r) => r.type === 'EQUITY').map((r) => ({ ...r, balance: Number(r.total_credit) - Number(r.total_debit) }))
  
  const shuTahunBerjalan = equity.find(e => e.code === '33102')
  if (shuTahunBerjalan) {
    shuTahunBerjalan.balance += netIncome
  } else {
    equity.push({ code: '33102', name: 'SHU Tahun Berjalan', type: 'EQUITY', normal_balance: 'CREDIT', total_debit: 0, total_credit: netIncome, balance: netIncome })
  }

  const totalAssets = assets.reduce((sum, r) => sum + r.balance, 0)
  const totalLiabilities = liabilities.reduce((sum, r) => sum + r.balance, 0)
  const totalEquity = equity.reduce((sum, r) => sum + r.balance, 0)

  return { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity }
}
