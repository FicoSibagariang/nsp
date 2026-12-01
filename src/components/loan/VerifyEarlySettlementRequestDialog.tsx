'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { DateInput } from '@astryxdesign/core/DateInput';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Spinner } from '@astryxdesign/core/Spinner';
import { useApiQuery } from '../../hooks/useApiQuery';
import { formatRp } from '../../utils/format';
import { getAuthenticatedFileUrl } from '../../utils/fileUrl';
import { useDemoMode } from '../../contexts/DemoModeContextDef';
import { maskName } from '../../utils/privacyMask';
import type { EarlySettlementRequestRow, EarlySettlementQuote } from '@shared/types';
import { semanticColors } from '../../design/tokens';

interface ApproveProps {
  request: EarlySettlementRequestRow;
  onClose: () => void;
  onConfirm: (payload: {
    paymentTargetAccountId?: string;
    paymentDate?: string;
    waiveCurrentInterest?: boolean;
    notes?: string;
  }) => Promise<void> | void;
  isLoading?: boolean;
}

export function ApproveEarlySettlementRequestDialogContent({
  request,
  onClose,
  onConfirm,
  isLoading = false,
}: ApproveProps) {
  const { isDemoMode } = useDemoMode();
  const displayName = isDemoMode
    ? maskName(request.memberId || request.memberName, request.memberName)
    : request.memberName || 'Anggota Koperasi';

  const [paymentDate, setPaymentDate] = useState(
    request.transferDate || new Date().toISOString().slice(0, 10)
  );
  const [waiveCurrentInterest, setWaiveCurrentInterest] = useState(false);
  const [notes, setNotes] = useState('');

  const { data: paymentSourcesRes } = useApiQuery<{
    success: boolean;
    data: Array<{ id: string; code: string; name: string; type: string }>;
  }>('/api/loans/payment-sources');

  const paymentSources = useMemo(
    () => paymentSourcesRes?.data || [],
    [paymentSourcesRes?.data]
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  useEffect(() => {
    if (!selectedAccountId && paymentSources.length > 0) {
      const mandiri = paymentSources.find((a) => a.code === '11102');
      if (mandiri) setSelectedAccountId(mandiri.id);
      else setSelectedAccountId(paymentSources[0].id);
    }
  }, [paymentSources, selectedAccountId]);

  const actualQuoteUrl = `/api/v1/loans/${request.loanId}/early-settlement-quote?date=${encodeURIComponent(paymentDate)}${waiveCurrentInterest ? '&waiveCurrentInterest=true' : ''}`;
  const { data: actualQuoteRes, isLoading: actualQuoteLoading } = useApiQuery<{
    success: boolean;
    data: EarlySettlementQuote;
  }>(actualQuoteUrl);

  const actualQuote = actualQuoteRes?.data;
  const quoteDiff = actualQuote ? actualQuote.totalPayoffAmount - request.quotedAmount : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      paymentTargetAccountId: selectedAccountId || undefined,
      paymentDate,
      waiveCurrentInterest,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit}>
      <VStack padding={4} gap={4}>
        <VStack gap={1}>
          <Heading level={3}>Verifikasi Pelunasan Dipercepat</Heading>
          <Text type="supporting" color="secondary">
            Persetujuan akan membukukan pelunasan pinjaman dipercepat, menandai pinjaman Lunas, menghapus bunga sisa tenor, dan mencatat jurnal otomatis.
          </Text>
        </VStack>

        <VStack
          gap={2}
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--color-background-secondary)',
            borderRadius: 8,
            border: '1px solid var(--color-border-primary)',
          }}
        >
          <HStack justify="between" vAlign="center">
            <Text type="supporting" color="secondary">Anggota:</Text>
            <Text type="body" weight="semibold">{displayName}</Text>
          </HStack>
          {request.loanPurpose && (
            <HStack justify="between" vAlign="center">
              <Text type="supporting" color="secondary">Pinjaman:</Text>
              <Text type="body" weight="medium">{request.loanPurpose}</Text>
            </HStack>
          )}
          <HStack justify="between" vAlign="center">
            <Text type="supporting" color="secondary">Tanggal Transfer Pengajuan:</Text>
            <Text type="body" weight="medium">{request.transferDate}</Text>
          </HStack>
          {(request.senderBank || request.senderAccount || request.senderName) && (
            <HStack justify="between" vAlign="center">
              <Text type="supporting" color="secondary">Rekening Pengirim:</Text>
              <Text type="body" weight="medium">
                {request.senderBank || '-'} {request.senderAccount ? `(${request.senderAccount})` : ''}{' '}
                {request.senderName ? `a.n. ${request.senderName}` : ''}
              </Text>
            </HStack>
          )}
          {request.proofUrl && (
            <HStack justify="between" vAlign="center">
              <Text type="supporting" color="secondary">Bukti Transfer:</Text>
              <a
                href={getAuthenticatedFileUrl(request.proofUrl)}
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--color-primary-600)', fontWeight: 600, fontSize: 13 }}
              >
                {request.proofName || 'Lihat Bukti Transfer'} ↗
              </a>
            </HStack>
          )}
        </VStack>

        {/* Perbandingan Quote Pengajuan vs Quote Aktual */}
        <VStack
          gap={2}
          style={{
            padding: '12px 16px',
            borderRadius: 8,
            border: '1px solid var(--color-border-primary)',
            backgroundColor: 'var(--color-background-primary)',
          }}
        >
          <Text type="supporting" weight="bold">Perbandingan Nilai Pelunasan</Text>
          <HStack justify="between" vAlign="center">
            <Text type="supporting" color="secondary">Quote Saat Pengajuan ({request.transferDate}):</Text>
            <Text type="body" weight="bold">{formatRp(request.quotedAmount)}</Text>
          </HStack>
          <HStack justify="between" vAlign="center">
            <Text type="supporting" color="secondary">Hemat Bunga (Pengajuan):</Text>
            <Text type="body" weight="semibold" style={{ color: semanticColors.textSuccess }}>
              {formatRp(request.waivedInterestAmount)}
            </Text>
          </HStack>

          <div style={{ height: 1, backgroundColor: 'var(--color-border-primary)', margin: '4px 0' }} />

          <HStack justify="between" vAlign="center">
            <Text type="supporting" color="secondary">Quote Aktual ({paymentDate}):</Text>
            {actualQuoteLoading ? (
              <Spinner size="sm" />
            ) : actualQuote ? (
              <Text type="body" weight="bold" color="accent">
                {formatRp(actualQuote.totalPayoffAmount)}
              </Text>
            ) : (
              <Text type="supporting" color="secondary">-</Text>
            )}
          </HStack>

          {actualQuote && (
            <HStack justify="between" vAlign="center">
              <Text type="supporting" color="secondary">Hemat Bunga (Aktual):</Text>
              <Text type="body" weight="semibold" style={{ color: semanticColors.textSuccess }}>
                {formatRp(actualQuote.waivedInterestAmount)}
              </Text>
            </HStack>
          )}

          {actualQuote && quoteDiff !== 0 && (
            <Text type="supporting" size="sm" style={{ color: semanticColors.textWarning }}>
              ⚠️ Selisih terhadap quote pengajuan:{' '}
              <strong>
                {quoteDiff > 0 ? `+${formatRp(quoteDiff)}` : `-${formatRp(Math.abs(quoteDiff))}`}
              </strong>
            </Text>
          )}
        </VStack>

        <DateInput
          label="Tanggal Efektif Pembukuan / Transfer Aktual"
          value={paymentDate as any}
          onChange={(val) => setPaymentDate(val ?? request.transferDate)}
          isRequired
        />

        {paymentSources.length > 0 && (
          <Selector
            label="Rekening Penerimaan (Kas / Bank)"
            value={selectedAccountId}
            onChange={(val) => setSelectedAccountId(val)}
            options={paymentSources.map((acc) => ({
              label: `${acc.code} - ${acc.name}`,
              value: acc.id,
            }))}
          />
        )}

        <CheckboxInput
          label="Bebaskan bunga periode berjalan (kebijakan/toleransi pengurus)"
          description="Bila dicentang, bunga angsuran periode berjalan ikut dihapuskan tanpa memundurkan tanggal pembukuan. Angsuran menunggak (jika ada) tetap ditagih."
          value={waiveCurrentInterest}
          onChange={setWaiveCurrentInterest}
          isDisabled={isLoading}
        />

        <TextInput
          label="Catatan Admin (Opsional)"
          placeholder="Contoh: Toleransi keterlambatan awal bulan disetujui pengurus"
          value={notes}
          onChange={setNotes}
        />

        <HStack gap={2} hAlign="end" style={{ marginTop: 8 }}>
          <Button label="Batal" variant="secondary" onClick={onClose} isDisabled={isLoading} />
          <Button
            type="submit"
            label={isLoading ? 'Memproses...' : 'Setujui & Bukukan'}
            variant="primary"
            isDisabled={isLoading || actualQuoteLoading}
          />
        </HStack>
      </VStack>
    </form>
  );
}

interface RejectProps {
  request: EarlySettlementRequestRow;
  onClose: () => void;
  onConfirm: (rejectionReason: string) => Promise<void> | void;
  isLoading?: boolean;
}

export function RejectEarlySettlementRequestDialogContent({
  request,
  onClose,
  onConfirm,
  isLoading = false,
}: RejectProps) {
  const { isDemoMode } = useDemoMode();
  const displayName = isDemoMode
    ? maskName(request.memberId || request.memberName, request.memberName)
    : request.memberName || 'Anggota Koperasi';

  const [rejectionReason, setRejectionReason] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectionReason.trim()) return;
    onConfirm(rejectionReason.trim());
  };

  return (
    <form onSubmit={handleSubmit}>
      <VStack padding={4} gap={4}>
        <VStack gap={1}>
          <Heading level={3}>Tolak Pengajuan Pelunasan Dipercepat</Heading>
          <Text type="supporting" color="secondary">
            Pengajuan dari <strong>{displayName}</strong> sebesar{' '}
            <strong>{formatRp(request.quotedAmount)}</strong> akan ditolak dan alasan akan ditampilkan ke anggota.
          </Text>
        </VStack>

        <TextInput
          label="Alasan Penolakan"
          placeholder="Contoh: Nominal transfer tidak sesuai / bukti transfer tidak terbaca"
          value={rejectionReason}
          onChange={setRejectionReason}
          isRequired
        />

        <HStack gap={2} hAlign="end" style={{ marginTop: 8 }}>
          <Button label="Batal" variant="secondary" onClick={onClose} isDisabled={isLoading} />
          <Button
            type="submit"
            label={isLoading ? 'Memproses...' : 'Tolak Pengajuan'}
            variant="destructive"
            isDisabled={isLoading || !rejectionReason.trim()}
          />
        </HStack>
      </VStack>
    </form>
  );
}
