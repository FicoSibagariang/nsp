import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text, Heading } from '@astryxdesign/core/Text';
import { formatRp } from '../../../utils/format';
import type { RevenueProjectionData } from '../types';

interface RevenueProjectionReportProps {
  data: RevenueProjectionData;
}

interface ProjectionKpiCardProps {
  label: string;
  value: string;
  hint: string;
  valueClassName?: string;
}

function ProjectionKpiCard({ label, value, hint, valueClassName = '' }: ProjectionKpiCardProps) {
  return (
    <div className="kpi-stat-card">
      <Text type="supporting" color="secondary" className="kpi-stat-label">
        {label}
      </Text>
      <div className={`kpi-stat-value ${valueClassName}`}>{value}</div>
      <Text type="supporting" color="secondary" className="text-sm" style={{ marginTop: 'var(--spacing-1)' }}>
        {hint}
      </Text>
    </div>
  );
}

export function RevenueProjectionReport({ data }: RevenueProjectionReportProps) {
  const netIncome = data.summary.projectedNetIncome ?? 0;
  const isProfit = netIncome > 0;
  const isLoss = netIncome < 0;
  const totalRev =
    data.summary.totalProjectedRevenue ?? data.summary.totalEstimatedFullYearInterest;
  const totalExp = data.summary.totalRealizedExpense ?? 0;

  const statusBg = isProfit
    ? 'var(--color-background-success-subtle)'
    : isLoss
    ? 'var(--color-background-critical-subtle)'
    : 'var(--color-background-subtle)';
  const statusBorder = isProfit
    ? 'var(--color-success-500)'
    : isLoss
    ? 'var(--color-critical-500)'
    : 'var(--color-border-primary)';
  const statusTextClass = isProfit ? 'text-success' : isLoss ? 'text-critical' : 'text-secondary';
  const statusPillBg = isProfit
    ? 'var(--color-background-success-solid)'
    : isLoss
    ? 'var(--color-background-critical-solid)'
    : 'var(--color-background-neutral-solid)';
  const statusLabel = isProfit
    ? '🟢 ESTIMASI UNTUNG (SURPLUS SHU)'
    : isLoss
    ? '🔴 ESTIMASI RUGI (DEFISIT)'
    : '⚪ ESTIMASI IMPAS (BREAK-EVEN)';

  return (
    <VStack gap={4}>
      <Text type="body">
        Laporan ini menyajikan analisis komprehensif proyeksi keuangan akhir tahun {data.year},
        memperhitungkan pendapatan yang telah masuk, proyeksi bunga pinjaman sisa tahun, dan seluruh
        beban operasional/pengeluaran yang telah dicatat di jurnal.
      </Text>

      {/* Banner Estimasi Laba/Rugi Akhir Tahun */}
      <div
        className="projection-banner"
        style={{
          border: `2px solid ${statusBorder}`,
          backgroundColor: statusBg,
        }}
      >
        <HStack justify="between" align="center" wrap="wrap" gap={2}>
          <div>
            <Text type="supporting" color="secondary" className="kpi-stat-label" style={{ fontWeight: 600 }}>
              Proyeksi Hasil Akhir Tahun Buku {data.year}
            </Text>
            <div className={statusTextClass} style={{ fontSize: '1.625rem', fontWeight: 800, marginTop: '2px' }}>
              {isProfit ? `+${formatRp(netIncome)}` : isLoss ? `-${formatRp(Math.abs(netIncome))}` : formatRp(0)}
            </div>
          </div>
          <div
            className="projection-pill"
            style={{
              backgroundColor: statusPillBg,
              color: 'var(--color-text-on-primary)',
            }}
          >
            {statusLabel}
          </div>
        </HStack>
        <Text type="supporting" color="secondary" className="text-sm" style={{ lineHeight: 1.5 }}>
          Berdasarkan estimasi total pendapatan <strong>{formatRp(totalRev)}</strong> (Realisasi:{' '}
          {formatRp(data.summary.totalRealizedRevenue ?? data.summary.totalRealizedInterest)} + Proyeksi Bunga:{' '}
          {formatRp(data.summary.totalProjectedInterest)}) dikurangi seluruh pengeluaran/beban tercatat senilai{' '}
          <strong>{formatRp(totalExp)}</strong>.
        </Text>
      </div>

      {/* KPI Highlight Summary Cards */}
      <div className="kpi-stat-grid">
        <ProjectionKpiCard
          label="Pendapatan Masuk (Realisasi)"
          value={formatRp(data.summary.totalRealizedRevenue ?? data.summary.totalRealizedInterest)}
          valueClassName="text-success"
          hint={`Bunga: ${formatRp(data.summary.totalRealizedInterest)}${
            (data.summary.totalRealizedOtherRevenue ?? 0) > 0
              ? ` + Lain: ${formatRp(data.summary.totalRealizedOtherRevenue!)}`
              : ''
          }`}
        />
        <ProjectionKpiCard
          label="Proyeksi Bunga Sisa Tahun"
          value={formatRp(data.summary.totalProjectedInterest)}
          valueClassName="text-info"
          hint={`Dari ${data.summary.totalProjectedInstallments} angsuran terjadwal`}
        />
        <ProjectionKpiCard
          label="Total Estimasi Pendapatan"
          value={formatRp(
            data.summary.totalProjectedRevenue ?? data.summary.totalEstimatedFullYearInterest
          )}
          hint="Realisasi Masuk + Proyeksi Bunga"
        />
        <ProjectionKpiCard
          label="Pengeluaran Tercatat (Beban)"
          value={formatRp(data.summary.totalRealizedExpense ?? 0)}
          valueClassName={(data.summary.totalRealizedExpense ?? 0) > 0 ? 'text-critical' : ''}
          hint={`Beban operasional di jurnal ${data.year}`}
        />
        <ProjectionKpiCard
          label="Proyeksi Kas Masuk Sisa Tahun"
          value={formatRp(data.summary.totalProjectedCashInflow)}
          valueClassName="text-success"
          hint={`Pokok: ${formatRp(data.summary.totalProjectedPrincipal)} + Bunga`}
        />
      </div>

      {/* Tabel 1: Simulasi Perhitungan Laba / Rugi Akhir Tahun */}
      <VStack gap={2} style={{ marginTop: 'var(--spacing-3)' }}>
        <Heading level={4}>
          Simulasi Perhitungan Laba / Rugi Akhir Tahun ({data.year})
        </Heading>
        <table className="data-table">
          <thead>
            <tr className="data-table-header-row data-table-section-row">
              <th className="data-table-th">Komponen Keuangan</th>
              <th className="data-table-th text-right" style={{ width: '220px' }}>
                Nominal
              </th>
              <th className="data-table-th" style={{ width: '42%' }}>
                Keterangan / Sumber
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="data-table-row">
              <td className="data-table-td" style={{ fontWeight: 500 }}>
                1. Pendapatan yang Sudah Masuk (Realisasi)
              </td>
              <td className="data-table-td text-right text-success" style={{ fontWeight: 600 }}>
                {formatRp(data.summary.totalRealizedRevenue ?? data.summary.totalRealizedInterest)}
              </td>
              <td className="data-table-td text-secondary text-sm">
                Pendapatan bunga pinjaman ({formatRp(data.summary.totalRealizedInterest)}) dan pos
                pendapatan lain yang telah tercatat
              </td>
            </tr>
            <tr className="data-table-row">
              <td className="data-table-td" style={{ fontWeight: 500 }}>
                2. Proyeksi Pendapatan Bunga Sisa Tahun
              </td>
              <td className="data-table-td text-right text-info" style={{ fontWeight: 600 }}>
                +{formatRp(data.summary.totalProjectedInterest)}
              </td>
              <td className="data-table-td text-secondary text-sm">
                Dari {data.summary.totalProjectedInstallments} tagihan angsuran pending s.d 31 Desember
              </td>
            </tr>
            <tr className="data-table-subtotal-row">
              <td className="data-table-td">Subtotal Total Estimasi Pendapatan (1 + 2)</td>
              <td className="data-table-td text-right" style={{ fontWeight: 700 }}>
                {formatRp(
                  data.summary.totalProjectedRevenue ?? data.summary.totalEstimatedFullYearInterest
                )}
              </td>
              <td className="data-table-td text-secondary text-sm">
                Asumsi tidak ada pendapatan baru selain sisa bunga pinjaman berjalan
              </td>
            </tr>
            <tr className="data-table-row">
              <td className="data-table-td" style={{ fontWeight: 500 }}>
                3. Pengeluaran yang Sudah Tercatat (Beban)
              </td>
              <td
                className={`data-table-td text-right ${
                  (data.summary.totalRealizedExpense ?? 0) > 0 ? 'text-critical' : ''
                }`}
                style={{ fontWeight: 600 }}
              >
                -{formatRp(data.summary.totalRealizedExpense ?? 0)}
              </td>
              <td className="data-table-td text-secondary text-sm">
                Beban operasional, gaji, dan biaya lain yang telah dibukukan di jurnal tahun berjalan
              </td>
            </tr>
            <tr className="data-table-grand-total-row">
              <td className="data-table-td">Estimasi Laba / Rugi Akhir Tahun (Proyeksi Bersih)</td>
              <td
                className={`data-table-td text-right ${
                  netIncome >= 0 ? 'text-success' : 'text-critical'
                }`}
              >
                {netIncome >= 0 ? '+' : ''}
                {formatRp(netIncome)}
              </td>
              <td className="data-table-td">
                <span
                  className={`projection-pill ${
                    isProfit ? 'text-success' : isLoss ? 'text-critical' : ''
                  }`}
                  style={{
                    backgroundColor: isProfit
                      ? 'var(--color-background-success-subtle)'
                      : isLoss
                      ? 'var(--color-background-critical-subtle)'
                      : 'var(--color-background-secondary)',
                  }}
                >
                  {isProfit
                    ? '🟢 UNTUNG (Laba Bersih)'
                    : isLoss
                    ? '🔴 RUGI (Defisit Bersih)'
                    : '⚪ IMPAS'}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <div className="report-note-box">
          ℹ️ <strong>Catatan Asumsi:</strong> Perhitungan mengasumsikan seluruh jadwal cicilan pinjaman
          sisa tahun terbayar tepat waktu, tidak ada pendapatan lain selain bunga pinjaman terjadwal,
          dan tidak ada pengeluaran/beban baru selain yang telah tercatat.
        </div>
      </VStack>

      {/* Tabel 2: Rekapitulasi Bulanan */}
      <VStack gap={2} style={{ marginTop: 'var(--spacing-3)' }}>
        <Heading level={4}>
          Rekapitulasi Bulanan Pendapatan & Kas Masuk ({data.year})
        </Heading>
        <table className="data-table">
          <thead>
            <tr className="data-table-header-row data-table-section-row">
              <th className="data-table-th">Bulan</th>
              <th className="data-table-th text-right">Realisasi Bunga</th>
              <th className="data-table-th text-center">Jml Cicilan</th>
              <th className="data-table-th text-right">Proyeksi Bunga</th>
              <th className="data-table-th text-right">Proyeksi Pokok</th>
              <th className="data-table-th text-right">Total Kas Masuk</th>
            </tr>
          </thead>
          <tbody>
            {data.monthlyBreakdown.map((row) => (
              <tr key={row.monthKey} className="data-table-row">
                <td className="data-table-td" style={{ fontWeight: 500 }}>
                  {row.monthName}
                </td>
                <td
                  className={`data-table-td text-right ${
                    row.realizedInterest > 0 ? 'text-success' : ''
                  }`}
                >
                  {formatRp(row.realizedInterest)}
                </td>
                <td className="data-table-td text-center">
                  {row.installmentsCount > 0 ? `${row.installmentsCount} tagihan` : '-'}
                </td>
                <td
                  className={`data-table-td text-right ${
                    row.projectedInterest > 0 ? 'text-info' : ''
                  }`}
                >
                  {formatRp(row.projectedInterest)}
                </td>
                <td className="data-table-td text-right">{formatRp(row.projectedPrincipal)}</td>
                <td
                  className={`data-table-td text-right ${
                    row.projectedTotal > 0 ? 'text-success' : ''
                  }`}
                  style={{ fontWeight: 500 }}
                >
                  {formatRp(row.projectedTotal)}
                </td>
              </tr>
            ))}
            <tr className="data-table-grand-total-row">
              <td className="data-table-td">Total ({data.year})</td>
              <td className="data-table-td text-right text-success">
                {formatRp(data.summary.totalRealizedInterest)}
              </td>
              <td className="data-table-td text-center">
                {data.summary.totalProjectedInstallments} tagihan
              </td>
              <td className="data-table-td text-right text-info">
                {formatRp(data.summary.totalProjectedInterest)}
              </td>
              <td className="data-table-td text-right">
                {formatRp(data.summary.totalProjectedPrincipal)}
              </td>
              <td className="data-table-td text-right text-success">
                {formatRp(data.summary.totalProjectedCashInflow)}
              </td>
            </tr>
          </tbody>
        </table>
      </VStack>
    </VStack>
  );
}
