import React from 'react';
import { VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { formatRp } from '../../../utils/format';
import type {
  CashflowRow,
  IncomeStatementData,
  BalanceSheetData,
  ReportType,
} from '../types';

interface FinancialStatementsReportProps {
  selectedReport: 'cashflow_statement' | 'income_statement' | 'balance_sheet' | ReportType;
  cashflowData?: CashflowRow[] | null;
  incomeData?: IncomeStatementData | null;
  balanceData?: BalanceSheetData | null;
  hideZeroBalance: boolean;
}

export function FinancialStatementsReport({
  selectedReport,
  cashflowData,
  incomeData,
  balanceData,
  hideZeroBalance,
}: FinancialStatementsReportProps) {
  if (selectedReport === 'cashflow_statement' && cashflowData) {
    const totalInflow = cashflowData
      .filter((c) => c.category === 'inflow')
      .reduce((sum, item) => sum + Number(item.total || 0), 0);
    const totalOutflow = cashflowData
      .filter((c) => c.category === 'outflow')
      .reduce((sum, item) => sum + Number(item.total || 0), 0);
    const netCashflow = totalInflow - totalOutflow;

    return (
      <VStack gap={4}>
        <Text type="body">
          Laporan arus kas masuk (Inflow) dan keluar (Outflow) riil berdasarkan pos aktivitas
          transaksi.
        </Text>
        <table className="data-table">
          <thead>
            <tr className="data-table-header-row">
              <th className="data-table-th">Pos Transaksi Arus Kas</th>
              <th className="data-table-th text-right">Total Nominal</th>
            </tr>
          </thead>
          <tbody>
            {['inflow', 'outflow'].map((cat) => {
              const isCatInflow = cat === 'inflow';
              const items = cashflowData.filter((c) => c.category === cat);
              const catTotal = isCatInflow ? totalInflow : totalOutflow;
              const amountClass = isCatInflow ? 'text-success' : 'text-critical';

              return (
                <React.Fragment key={cat}>
                  <tr className="data-table-section-row">
                    <td colSpan={2} className="data-table-th" style={{ textTransform: 'uppercase' }}>
                      {isCatInflow ? '🟢 ARUS KAS MASUK (INFLOW)' : '🔴 ARUS KAS KELUAR (OUTFLOW)'}
                    </td>
                  </tr>
                  {items.map((item, idx) => (
                    <tr key={idx} className="data-table-row">
                      <td className="data-table-td" style={{ fontWeight: 500 }}>
                        {item.label || item.subcategory}
                      </td>
                      <td className={`data-table-td text-right ${amountClass}`} style={{ fontWeight: 600 }}>
                        {isCatInflow ? '+' : '-'}
                        {formatRp(item.total)}
                      </td>
                    </tr>
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={2} className="data-table-empty">
                        Tidak ada transaksi kas pada periode ini.
                      </td>
                    </tr>
                  )}
                  <tr className="data-table-subtotal-row">
                    <td className="data-table-td text-right">
                      Total {isCatInflow ? 'Kas Masuk' : 'Kas Keluar'}
                    </td>
                    <td className={`data-table-td text-right ${amountClass}`} style={{ fontWeight: 700 }}>
                      {formatRp(catTotal)}
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}

            <tr className="data-table-grand-total-row">
              <td className="data-table-td">ARUS KAS BERSIH (NET CASH FLOW)</td>
              <td className="data-table-td text-right">{formatRp(netCashflow)}</td>
            </tr>
          </tbody>
        </table>
      </VStack>
    );
  }

  if (selectedReport === 'income_statement' && incomeData) {
    const revenues = hideZeroBalance
      ? incomeData.revenues.filter((item) => Number(item.balance) !== 0)
      : incomeData.revenues;
    const expenses = hideZeroBalance
      ? incomeData.expenses.filter((item) => Number(item.balance) !== 0)
      : incomeData.expenses;

    return (
      <VStack gap={4}>
        <Text type="body">
          Laporan Pendapatan dan Beban untuk mengetahui sisa hasil usaha periode berjalan.
        </Text>
        <table className="data-table">
          <thead>
            <tr className="data-table-header-row">
              <th className="data-table-th">Kode Akun</th>
              <th className="data-table-th">Nama Akun</th>
              <th className="data-table-th text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            <tr className="data-table-section-row">
              <td colSpan={3} className="data-table-th" style={{ textTransform: 'uppercase' }}>
                PENDAPATAN (REVENUE)
              </td>
            </tr>
            {revenues.map((item, idx) => (
              <tr key={idx} className="data-table-row">
                <td className="data-table-td font-mono">{item.code}</td>
                <td className="data-table-td">{item.name}</td>
                <td className="data-table-td text-right text-success">{formatRp(item.balance)}</td>
              </tr>
            ))}
            {revenues.length === 0 && (
              <tr>
                <td colSpan={3} className="data-table-empty">
                  Tidak ada pos pendapatan bersaldo pada periode ini.
                </td>
              </tr>
            )}
            <tr className="data-table-subtotal-row">
              <td colSpan={2} className="data-table-td text-right">
                Total Pendapatan
              </td>
              <td className="data-table-td text-right text-success">
                {formatRp(incomeData.totalRevenue)}
              </td>
            </tr>

            <tr className="data-table-section-row">
              <td colSpan={3} className="data-table-th" style={{ textTransform: 'uppercase' }}>
                BEBAN (EXPENSE)
              </td>
            </tr>
            {expenses.map((item, idx) => (
              <tr key={idx} className="data-table-row">
                <td className="data-table-td font-mono">{item.code}</td>
                <td className="data-table-td">{item.name}</td>
                <td className="data-table-td text-right text-critical">{formatRp(item.balance)}</td>
              </tr>
            ))}
            {expenses.length === 0 && (
              <tr>
                <td colSpan={3} className="data-table-empty">
                  Tidak ada pos beban bersaldo pada periode ini.
                </td>
              </tr>
            )}
            <tr className="data-table-subtotal-row">
              <td colSpan={2} className="data-table-td text-right">
                Total Beban
              </td>
              <td className="data-table-td text-right text-critical">
                {formatRp(incomeData.totalExpense)}
              </td>
            </tr>

            <tr className="data-table-grand-total-row">
              <td colSpan={2} className="data-table-td">
                LABA BERSIH (NET INCOME)
              </td>
              <td className="data-table-td text-right">{formatRp(incomeData.netIncome)}</td>
            </tr>
          </tbody>
        </table>
      </VStack>
    );
  }

  if (selectedReport === 'balance_sheet' && balanceData) {
    const assets = hideZeroBalance
      ? balanceData.assets.filter((item) => Number(item.balance) !== 0)
      : balanceData.assets;
    const liabilities = hideZeroBalance
      ? balanceData.liabilities.filter((item) => Number(item.balance) !== 0)
      : balanceData.liabilities;
    const equity = hideZeroBalance
      ? balanceData.equity.filter((item) => Number(item.balance) !== 0)
      : balanceData.equity;
    const isBalanced =
      balanceData.totalAssets === balanceData.totalLiabilities + balanceData.totalEquity;

    return (
      <VStack gap={3}>
        <Text type="supporting" color="secondary">
          Laporan Posisi Keuangan (Neraca) menyajikan perbandingan antara Aset (Aktiva) di sisi kiri
          dengan Kewajiban & Ekuitas (Pasiva) di sisi kanan.
        </Text>

        <div className="balance-sheet-grid">
          {/* SISI KIRI: ASET (AKTIVA) */}
          <div className="balance-sheet-panel">
            <table className="balance-sheet-table">
              <thead>
                <tr className="data-table-section-row">
                  <th colSpan={3} className="balance-sheet-title">
                    ASET (AKTIVA)
                  </th>
                </tr>
                <tr className="balance-sheet-subhead">
                  <th className="balance-sheet-cell" style={{ width: '65px', fontWeight: 600 }}>
                    Kode
                  </th>
                  <th className="balance-sheet-cell" style={{ fontWeight: 600 }}>
                    Nama Akun
                  </th>
                  <th
                    className="balance-sheet-cell text-right"
                    style={{ width: '110px', fontWeight: 600 }}
                  >
                    Saldo
                  </th>
                </tr>
              </thead>
              <tbody>
                {assets.map((item, idx) => (
                  <tr key={idx} className="data-table-row">
                    <td className="balance-sheet-cell font-mono">{item.code}</td>
                    <td className="balance-sheet-cell">{item.name}</td>
                    <td className="balance-sheet-cell text-right">{formatRp(item.balance)}</td>
                  </tr>
                ))}
                {assets.length === 0 && (
                  <tr>
                    <td colSpan={3} className="data-table-empty">
                      Tidak ada pos aset bersaldo pada periode ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* TOTAL ASET */}
            <div className="balance-sheet-footer">
              <span>TOTAL ASET</span>
              <span className="text-info">{formatRp(balanceData.totalAssets)}</span>
            </div>
          </div>

          {/* SISI KANAN: KEWAJIBAN & EKUITAS (PASIVA) */}
          <div className="balance-sheet-panel">
            <table className="balance-sheet-table">
              <thead>
                <tr className="data-table-section-row">
                  <th colSpan={3} className="balance-sheet-title">
                    KEWAJIBAN & EKUITAS (PASIVA)
                  </th>
                </tr>
                <tr className="balance-sheet-subhead">
                  <th className="balance-sheet-cell" style={{ width: '65px', fontWeight: 600 }}>
                    Kode
                  </th>
                  <th className="balance-sheet-cell" style={{ fontWeight: 600 }}>
                    Nama Akun
                  </th>
                  <th
                    className="balance-sheet-cell text-right"
                    style={{ width: '110px', fontWeight: 600 }}
                  >
                    Saldo
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={3} className="balance-sheet-section">
                    1. KEWAJIBAN (LIABILITIES)
                  </td>
                </tr>
                {liabilities.map((item, idx) => (
                  <tr key={idx} className="data-table-row">
                    <td className="balance-sheet-cell font-mono">{item.code}</td>
                    <td className="balance-sheet-cell">{item.name}</td>
                    <td className="balance-sheet-cell text-right">{formatRp(item.balance)}</td>
                  </tr>
                ))}
                {liabilities.length === 0 && (
                  <tr>
                    <td colSpan={3} className="data-table-empty">
                      Tidak ada pos kewajiban bersaldo.
                    </td>
                  </tr>
                )}
                <tr className="data-table-row" style={{ fontWeight: 600 }}>
                  <td colSpan={2} className="balance-sheet-cell text-right">
                    Total Kewajiban:
                  </td>
                  <td className="balance-sheet-cell text-right">
                    {formatRp(balanceData.totalLiabilities)}
                  </td>
                </tr>

                <tr>
                  <td colSpan={3} className="balance-sheet-section">
                    2. EKUITAS (EQUITY)
                  </td>
                </tr>
                {equity.map((item, idx) => (
                  <tr key={idx} className="data-table-row">
                    <td className="balance-sheet-cell font-mono">{item.code}</td>
                    <td className="balance-sheet-cell">
                      {item.name}
                      {item.code === '33102' && (
                        <Text type="supporting" color="secondary" style={{ display: 'block' }}>
                          * Termasuk Laba Bersih Tahun Berjalan
                        </Text>
                      )}
                    </td>
                    <td className="balance-sheet-cell text-right">{formatRp(item.balance)}</td>
                  </tr>
                ))}
                {equity.length === 0 && (
                  <tr>
                    <td colSpan={3} className="data-table-empty">
                      Tidak ada pos ekuitas bersaldo.
                    </td>
                  </tr>
                )}
                <tr className="data-table-row" style={{ fontWeight: 600 }}>
                  <td colSpan={2} className="balance-sheet-cell text-right">
                    Total Ekuitas:
                  </td>
                  <td className="balance-sheet-cell text-right">
                    {formatRp(balanceData.totalEquity)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* TOTAL KEWAJIBAN & EKUITAS */}
            <div className={`balance-sheet-footer ${isBalanced ? '' : 'text-critical'}`}>
              <span>TOTAL KEWAJIBAN & EKUITAS</span>
              <span>{formatRp(balanceData.totalLiabilities + balanceData.totalEquity)}</span>
            </div>
          </div>
        </div>
      </VStack>
    );
  }

  return null;
}
