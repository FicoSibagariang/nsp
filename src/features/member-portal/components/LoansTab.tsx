import React, { useMemo, useState, useEffect } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { formatRp } from '../../../utils/format';
import { LoanAttachmentsModal } from './LoanAttachmentsModal';
import { EarlySettlementRequestModal } from './EarlySettlementRequestModal';
import type { PortalLoan, ScheduleRow, PaymentRow, MemberProfile } from '../types';
import type { EarlySettlementQuote, EarlySettlementRequestRow } from '@shared/types';
import { semanticColors } from '../../../design/tokens';

interface LoansTabProps {
  loans: PortalLoan[];
  selectedLoan: PortalLoan | null;
  setSelectedLoan: (loan: PortalLoan | null) => void;
  schedule: ScheduleRow[];
  scheduleLoading: boolean;
  payments: PaymentRow[];
  paymentsLoading: boolean;
  loadSchedule: (loan: PortalLoan) => void;
  setSchedule: (sched: ScheduleRow[]) => void;
  portalToken?: string | null;
  coopBank?: MemberProfile['coopBank'];
  memberName?: string;
  onReloadLoans?: () => void;
}

function EarlySettlementSimulationCard({
  loanId,
  loanPurpose,
  portalToken,
  coopBank,
  memberName,
  onReloadLoans,
}: {
  loanId: string;
  loanPurpose?: string;
  portalToken?: string | null;
  coopBank?: MemberProfile['coopBank'];
  memberName?: string;
  onReloadLoans?: () => void;
}) {
  const [quote, setQuote] = useState<EarlySettlementQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<EarlySettlementRequestRow[]>([]);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let mounted = true;
    const fetchQuoteAndRequests = async () => {
      setLoading(true);
      setError(null);
      try {
        const token =
          portalToken ||
          (typeof localStorage !== 'undefined' ? localStorage.getItem('portal_token') : null);
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const [quoteRes, reqRes] = await Promise.all([
          fetch(`/api/v1/portal/loans/${loanId}/early-settlement-quote`, {
            credentials: 'omit',
            headers,
          }),
          fetch(`/api/v1/portal/loans/early-settlement-requests?loanId=${encodeURIComponent(loanId)}`, {
            credentials: 'omit',
            headers,
          }),
        ]);
        const quoteJson = await quoteRes.json();
        const reqJson = await reqRes.json().catch(() => ({ success: false }));

        if (mounted) {
          if (quoteRes.ok && quoteJson.success) {
            setQuote(quoteJson.data);
          } else {
            setError(quoteJson.error || quoteJson.message || 'Gagal memuat simulasi pelunasan');
          }
          if (reqRes.ok && reqJson.success && Array.isArray(reqJson.data)) {
            setRequests(reqJson.data);
          }
        }
      } catch (err: unknown) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat simulasi pelunasan'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchQuoteAndRequests();
    return () => {
      mounted = false;
    };
  }, [loanId, portalToken, refreshTick]);

  const pendingRequest = requests.find((r) => r.status === 'Menunggu');
  const latestRejected = !pendingRequest
    ? requests.find((r) => r.status === 'Ditolak')
    : undefined;

  return (
    <VStack
      gap={3}
      style={{
        padding: '16px',
        borderRadius: '8px',
        border: '1px solid var(--color-border-primary)',
        backgroundColor: 'var(--color-background-secondary)',
      }}
    >
      <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
        <VStack gap={0}>
          <Heading level={5}>Simulasi Pelunasan Dipercepat</Heading>
          <Text type="supporting" color="secondary" size="sm">
            Estimasi pelunasan sisa pokok dengan penghapusan bunga sisa tenor yang belum berjalan.
          </Text>
        </VStack>
      </HStack>

      {loading ? (
        <HStack gap={2} vAlign="center" style={{ padding: '8px 0' }}>
          <Spinner size="sm" />
          <Text type="supporting" color="secondary">Menghitung simulasi pelunasan...</Text>
        </HStack>
      ) : error ? (
        <Text type="supporting" style={{ color: 'var(--color-text-critical)' }}>
          {error}
        </Text>
      ) : quote ? (
        <VStack gap={2}>
          <HStack justify="between" style={{ width: '100%' }}>
            <Text type="supporting" color="secondary">Sisa Pokok</Text>
            <Text type="body" weight="semibold">{formatRp(quote.remainingPrincipal)}</Text>
          </HStack>
          <HStack justify="between" style={{ width: '100%' }}>
            <Text type="supporting" color="secondary">Bunga Berjalan (Periode Aktif)</Text>
            <Text type="body" weight="semibold">{formatRp(quote.payableInterest)}</Text>
          </HStack>
          {quote.lateFeeAmount > 0 && (
            <HStack justify="between" style={{ width: '100%' }}>
              <Text type="supporting" style={{ color: 'var(--color-text-critical)' }}>Denda Keterlambatan</Text>
              <Text type="body" weight="semibold" style={{ color: 'var(--color-text-critical)' }}>
                {formatRp(quote.lateFeeAmount)}
              </Text>
            </HStack>
          )}
          {quote.penaltyAmount > 0 && (
            <HStack justify="between" style={{ width: '100%' }}>
              <Text type="supporting" color="secondary">Penalti Pelunasan ({quote.penaltyPercent}%)</Text>
              <Text type="body" weight="semibold">{formatRp(quote.penaltyAmount)}</Text>
            </HStack>
          )}

          {/* Waived Interest Saving Badge */}
          <div
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              backgroundColor: semanticColors.bgSuccessSubtle,
              border: `1px solid ${semanticColors.borderSuccess}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Text type="supporting" weight="bold" style={{ color: semanticColors.textSuccess }}>
              Hemat Bunga (Dihapuskan):
            </Text>
            <Text type="body" weight="bold" style={{ color: semanticColors.textSuccess }}>
              - {formatRp(quote.waivedInterestAmount)}
            </Text>
          </div>

          <div style={{ height: '1px', backgroundColor: 'var(--color-border-primary)', margin: '2px 0' }} />

          <HStack justify="between" style={{ width: '100%' }}>
            <Text type="body" weight="bold">Total Estimasi Pelunasan</Text>
            <Text type="body" weight="bold" color="accent" style={{ fontSize: '16px' }}>
              {formatRp(quote.totalPayoffAmount)}
            </Text>
          </HStack>

          {pendingRequest ? (
            <div
              style={{
                marginTop: '6px',
                padding: '10px 14px',
                borderRadius: '6px',
                backgroundColor: semanticColors.bgWarningSubtle,
                border: `1px solid ${semanticColors.borderWarning}`,
              }}
            >
              <VStack gap={1}>
                <Text type="supporting" weight="bold" style={{ color: semanticColors.textWarning }}>
                  ⏳ Pengajuan Pelunasan Dipercepat Menunggu Verifikasi Bendahara
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  Tanggal transfer: {pendingRequest.transferDate} • Nominal diajukan:{' '}
                  <strong>{formatRp(pendingRequest.quotedAmount)}</strong>
                </Text>
              </VStack>
            </div>
          ) : (
            <VStack gap={2} style={{ marginTop: '6px' }}>
              {latestRejected && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '6px',
                    backgroundColor: semanticColors.bgCriticalSubtle,
                    border: `1px solid ${semanticColors.borderCritical}`,
                  }}
                >
                  <VStack gap={1}>
                    <Text type="supporting" weight="bold" style={{ color: 'var(--color-text-error)' }}>
                      ❌ Pengajuan Sebelumnya Ditolak
                    </Text>
                    <Text type="supporting" size="sm" style={{ color: 'var(--color-text-error)' }}>
                      Alasan: {latestRejected.rejectionReason || '-'}
                    </Text>
                  </VStack>
                </div>
              )}

              <HStack justify="end" style={{ width: '100%' }}>
                <Button
                  label={
                    latestRejected
                      ? 'Ajukan Ulang Pelunasan Dipercepat'
                      : 'Ajukan Pelunasan Dipercepat'
                  }
                  size="sm"
                  variant="primary"
                  onClick={() => setShowRequestModal(true)}
                />
              </HStack>
            </VStack>
          )}
        </VStack>
      ) : null}

      <EarlySettlementRequestModal
        isOpen={showRequestModal}
        onClose={() => setShowRequestModal(false)}
        loanId={loanId}
        loanPurpose={loanPurpose}
        portalToken={
          portalToken ||
          (typeof localStorage !== 'undefined' ? localStorage.getItem('portal_token') : null)
        }
        coopBank={coopBank}
        initialSenderName={memberName}
        onSuccess={() => {
          setRefreshTick((t) => t + 1);
          onReloadLoans?.();
        }}
      />
    </VStack>
  );
}

export const LoansTab: React.FC<LoansTabProps> = ({
  loans,
  selectedLoan,
  setSelectedLoan,
  schedule,
  scheduleLoading,
  payments,
  paymentsLoading,
  loadSchedule,
  setSchedule,
  portalToken,
  coopBank,
  memberName,
  onReloadLoans,
}) => {
  const [attachmentsModalLoan, setAttachmentsModalLoan] = useState<PortalLoan | null>(null);
  const remainingOnSchedule = useMemo(() => {
    return schedule.reduce((sum, row) => {
      const due =
        Number(row.principalAmount || 0) +
        Number(row.interestAmount || 0) +
        Number(row.lateFee || 0);
      const paid = Number(row.paidAmount || 0);
      return sum + Math.max(0, due - paid);
    }, 0);
  }, [schedule]);

  const scheduleCols: TableColumn<ScheduleRow>[] = useMemo(
    () => [
      {
        key: 'installmentNo',
        header: 'Cicilan',
        width: pixel(80),
        renderCell: (i) => <Text type="body">#{i.installmentNo}</Text>,
      },
      {
        key: 'dueDate',
        header: 'Jatuh Tempo',
        width: pixel(120),
        renderCell: (i) => (
          <Text type="body">{new Date(i.dueDate).toLocaleDateString('id-ID')}</Text>
        ),
      },
      {
        key: 'principalAmount',
        header: 'Pokok',
        width: pixel(110),
        renderCell: (i) => formatRp(i.principalAmount),
      },
      {
        key: 'interestAmount',
        header: 'Biaya Admin',
        width: pixel(110),
        renderCell: (i) => formatRp(i.interestAmount),
      },
      {
        key: 'totalAmount',
        header: 'Total Angsuran',
        width: pixel(120),
        renderCell: (i) => formatRp(Number(i.principalAmount || 0) + Number(i.interestAmount || 0)),
      },
      {
        key: 'paidAmount',
        header: 'Sudah Bayar',
        width: pixel(120),
        renderCell: (i) => formatRp(i.paidAmount || 0),
      },
      {
        key: 'status',
        header: 'Status',
        width: pixel(100),
        renderCell: (i) => (
          <StatusBadge status={i.status} />
        ),
      },
    ],
    []
  );

  const paymentCols: TableColumn<PaymentRow>[] = useMemo(
    () => [
      {
        key: 'paymentDate',
        header: 'Tanggal Bayar',
        width: pixel(160),
        renderCell: (p) => (
          <Text type="body">
            {p.paymentDate
              ? new Date(p.paymentDate).toLocaleDateString('id-ID', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                })
              : '—'}
          </Text>
        ),
      },
      {
        key: 'amount',
        header: 'Jumlah Bayar',
        width: pixel(160),
        renderCell: (p) => (
          <Text type="body" weight="semibold" style={{ color: 'var(--color-text-success)' }}>
            {formatRp(p.amount)}
          </Text>
        ),
      },
      {
        key: 'method',
        header: 'Metode Pembayaran',
        width: pixel(140),
        renderCell: (p) => <Badge variant="neutral" label={p.method || 'Transfer'} />,
      },
    ],
    []
  );

  const loanCols: TableColumn<PortalLoan>[] = [
    {
      key: 'createdAt',
      header: 'Tgl Pengajuan',
      width: pixel(120),
      renderCell: (i) => new Date(i.createdAt).toLocaleDateString('id-ID'),
    },
    { key: 'purpose', header: 'Keperluan', width: proportional(1) },
    {
      key: 'amount',
      header: 'Pokok',
      width: pixel(120),
      renderCell: (i) => formatRp(i.amount),
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(140),
      renderCell: (i) => {
        return (
          <VStack gap={1}>
            <StatusBadge status={i.status} />
            {i.status === 'Ditolak' && i.rejectionReason && (
              <Text
                type="supporting"
                style={{ color: 'var(--color-text-critical)', fontSize: 11, wordBreak: 'break-word', maxWidth: 160 }}
              >
                Alasan: {i.rejectionReason}
              </Text>
            )}
          </VStack>
        );
      },
    },
    {
      key: 'attachment',
      header: 'Lampiran',
      width: pixel(180),
      renderCell: (i) => {
        const count = Number(i.attachmentCount ?? (i.attachmentUrl ? 1 : 0));
        return (
          <HStack gap={1} vAlign="center" wrap="wrap">
            {count > 0 ? (
              <Button
                label={`📎 ${count > 1 ? `${count} Berkas` : 'Buka'}`}
                size="sm"
                variant="secondary"
                onClick={() => setAttachmentsModalLoan(i)}
              />
            ) : (
              <Text type="supporting" color="secondary">—</Text>
            )}
            {i.status === 'Menunggu' && (
              <Button
                label="📎 Tambah Dokumen"
                size="sm"
                variant="ghost"
                onClick={() => setAttachmentsModalLoan(i)}
              />
            )}
          </HStack>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      width: pixel(120),
      renderCell: (i) =>
        i.status === 'Disetujui' || i.status === 'Lunas' ? (
          <Button
            label={selectedLoan?.id === i.id ? 'Tutup' : 'Jadwal'}
            size="sm"
            variant={selectedLoan?.id === i.id ? 'secondary' : 'primary'}
            onClick={() => {
              if (selectedLoan?.id === i.id) {
                setSelectedLoan(null);
                setSchedule([]);
              } else {
                loadSchedule(i);
              }
            }}
          />
        ) : (
          <Text type="supporting" color="secondary">—</Text>
        ),
    },
  ];

  if (loans.length === 0) {
    return <Text type="supporting">Belum ada pinjaman</Text>;
  }

  return (
    <VStack gap={4}>
      <Table data={loans} columns={loanCols} idKey="id" density="balanced" />

      {selectedLoan && (
        <VStack gap={4}>
          <VStack gap={2}>
            <Heading level={4}>
              Detail Pinjaman — {selectedLoan.purpose || 'Pinjaman'}
            </Heading>
            <HStack gap={4} wrap="wrap">
              <Text type="supporting">
                Pokok: <Text type="body" weight="semibold">{formatRp(selectedLoan.amount)}</Text>
              </Text>
              <Text type="supporting">
                Total tagihan:{' '}
                <Text type="body" weight="semibold">
                  {formatRp(selectedLoan.totalAmount || selectedLoan.amount)}
                </Text>
              </Text>
              {selectedLoan.monthlyPayment != null && (
                <Text type="supporting">
                  Angsuran/bulan:{' '}
                  <Text type="body" weight="semibold">
                    {formatRp(selectedLoan.monthlyPayment)}
                  </Text>
                </Text>
              )}
              <Text type="supporting">
                Sisa dari jadwal:{' '}
                <Text type="body" weight="semibold">
                  {formatRp(remainingOnSchedule)}
                </Text>
              </Text>
            </HStack>
          </VStack>

          {/* Status Pelunasan Dipercepat jika sudah lunas dipercepat */}
          {Boolean(selectedLoan.earlySettledAt) && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '8px',
                backgroundColor: semanticColors.bgSuccessSubtle,
                border: `1px solid ${semanticColors.borderSuccess}`,
              }}
            >
              <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                <VStack gap={1}>
                  <Text type="body" weight="bold" style={{ color: semanticColors.textSuccess }}>
                    Pinjaman Telah Dilunasi Dipercepat
                  </Text>
                  <Text type="supporting" color="secondary" size="sm">
                    Dilunasi pada{' '}
                    {new Date(selectedLoan.earlySettledAt as string).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </Text>
                </VStack>
                {Boolean(
                  selectedLoan.waivedInterestAmount && Number(selectedLoan.waivedInterestAmount) > 0
                ) && (
                  <VStack gap={0} align="end">
                    <Text type="supporting" size="sm" color="secondary">
                      Bunga Dihapuskan
                    </Text>
                    <Text type="body" weight="semibold" style={{ color: semanticColors.textSuccess }}>
                      {formatRp(Number(selectedLoan.waivedInterestAmount))}
                    </Text>
                  </VStack>
                )}
              </HStack>
            </div>
          )}

          {/* Simulasi Pelunasan Dipercepat untuk pinjaman aktif */}
          {(selectedLoan.status === 'Disetujui' || selectedLoan.status === 'Macet') &&
            !selectedLoan.earlySettledAt && (
              <EarlySettlementSimulationCard
                loanId={selectedLoan.id}
                loanPurpose={selectedLoan.purpose}
                portalToken={portalToken}
                coopBank={coopBank}
                memberName={memberName}
                onReloadLoans={onReloadLoans}
              />
            )}

          {/* Riwayat Pembayaran Masuk */}
          <VStack gap={2}>
            <HStack justify="between" vAlign="center">
              <Heading level={5}>Riwayat Pembayaran Masuk</Heading>
              {payments.length > 0 && (
                <Text type="supporting" color="secondary">
                  {payments.length} kali pembayaran (Total: {formatRp(payments.reduce((s, p) => s + Number(p.amount || 0), 0))})
                </Text>
              )}
            </HStack>
            {paymentsLoading ? (
              <Spinner size="md" />
            ) : payments.length > 0 ? (
              <Table data={payments} columns={paymentCols} idKey="id" density="balanced" />
            ) : (
              <Text type="supporting" color="secondary">
                Belum ada riwayat pembayaran yang tercatat.
              </Text>
            )}
          </VStack>

          {/* Jadwal Angsuran */}
          <VStack gap={2}>
            <Heading level={5}>Jadwal Angsuran</Heading>
            {scheduleLoading ? (
              <Spinner size="md" />
            ) : schedule.length > 0 ? (
              <Table data={schedule} columns={scheduleCols} idKey="id" density="balanced" />
            ) : (
              <Text type="supporting">
                Jadwal angsuran belum tersedia (pinjaman mungkin belum disetujui).
              </Text>
            )}
          </VStack>
        </VStack>
      )}

      <LoanAttachmentsModal
        isOpen={attachmentsModalLoan !== null}
        onClose={() => setAttachmentsModalLoan(null)}
        loan={attachmentsModalLoan}
        portalToken={portalToken || (typeof localStorage !== 'undefined' ? localStorage.getItem('portal_token') : null)}
        onUpdate={onReloadLoans}
      />
    </VStack>
  );
};
