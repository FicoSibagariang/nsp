'use client';

import { useState, useMemo, useEffect } from 'react';
import { Layout, LayoutContent, LayoutFooter, VStack, HStack } from '@astryxdesign/core/Layout';
import { DialogHeader } from '@astryxdesign/core/Dialog';
import { Text, Heading } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { DateInput } from '@astryxdesign/core/DateInput';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Center } from '@astryxdesign/core/Center';
import { useToast } from '@astryxdesign/core/Toast';
import { api, ApiError } from '../../services/api';
import { useApiQuery } from '../../hooks/useApiQuery';
import { formatRp } from '../../utils/format';
import type { EarlySettlementQuote } from '@shared/types';
import { semanticColors } from '../../design/tokens';

function todayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

interface EarlySettlementDialogProps {
  loanId: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function EarlySettlementDialog({
  loanId,
  onClose,
  onSuccess,
}: EarlySettlementDialogProps) {
  const toast = useToast();
  const [settlementDate, setSettlementDate] = useState(todayIsoDate());
  const [method, setMethod] = useState<'Transfer Bank' | 'Tunai' | 'Potong Gaji'>('Transfer Bank');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [waiveCurrentInterest, setWaiveCurrentInterest] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch accounts for Kas/Bank
  const { data: paymentSourcesRes } = useApiQuery<
    Array<{ id: string; code: string; name: string; type: string }>
  >('/api/loans/payment-sources');

  const paymentSources = useMemo(() => paymentSourcesRes || [], [paymentSourcesRes]);

  useEffect(() => {
    if (!selectedAccountId && paymentSources.length > 0) {
      const mandiri = paymentSources.find((a) => a.code === '11102');
      if (mandiri) setSelectedAccountId(mandiri.id);
      else setSelectedAccountId(paymentSources[0].id);
    }
  }, [paymentSources, selectedAccountId]);

  const quoteUrl = `/api/v1/loans/${loanId}/early-settlement-quote?date=${encodeURIComponent(settlementDate)}${waiveCurrentInterest ? '&waiveCurrentInterest=true' : ''}`;

  // Fetch early settlement quote for chosen settlement date
  const {
    data: quote,
    isLoading: isLoadingQuote,
    error: quoteError,
  } = useApiQuery<EarlySettlementQuote>(quoteUrl);

  const handleConfirm = async () => {
    if (!quote || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await api.post(`/api/v1/loans/${loanId}/early-settlement`, {
        paymentDate: settlementDate,
        settlementDate,
        method,
        paymentSourceAccountId: selectedAccountId || undefined,
        accountId: selectedAccountId || undefined,
        notes: notes.trim() || undefined,
        waiveCurrentInterest,
      });
      toast({ body: 'Pelunasan pinjaman dipercepat berhasil diproses', type: 'info' });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof ApiError && err.message
          ? err.message
          : err instanceof Error
          ? err.message
          : 'Gagal memproses pelunasan dipercepat';
      toast({ body: msg, type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Layout
      header={
        <DialogHeader
          title="Pelunasan Pinjaman Dipercepat"
          subtitle="Pelunasan sisa pokok sekaligus dengan penghapusan bunga sisa tenor yang belum berjalan."
          hasDivider
          onOpenChange={() => onClose()}
        />
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={4}>
            {/* Date & Method Inputs */}
      <VStack gap={3}>
        <DateInput
          label="Tanggal Pelunasan"
          description="Tanggal eksekusi pelunasan dipercepat"
          value={settlementDate as any}
          onChange={(val) => {
            const nextDate = val ?? todayIsoDate();
            setSettlementDate(nextDate);
          }}
          isRequired
        />

        <Selector
          label="Metode Pembayaran"
          value={method}
          onChange={(val) => setMethod(val as any)}
          options={[
            { label: 'Transfer Bank', value: 'Transfer Bank' },
            { label: 'Tunai / Kas', value: 'Tunai' },
            { label: 'Potong Gaji', value: 'Potong Gaji' },
          ]}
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

        <TextInput
          label="Keterangan / Catatan (Opsional)"
          placeholder="Contoh: Pelunasan dipercepat via transfer Mandiri"
          value={notes}
          onChange={(val) => setNotes(val)}
        />

        <CheckboxInput
          label="Bebaskan bunga periode berjalan (kebijakan/toleransi pengurus)"
          description="Bila dicentang, bunga angsuran periode berjalan ikut dihapuskan (berguna jika pelunasan masuk 1–2 hari setelah akhir bulan). Angsuran menunggak tetap ditagih."
          value={waiveCurrentInterest}
          onChange={setWaiveCurrentInterest}
          isDisabled={isSubmitting}
        />
      </VStack>

      {/* Quote Breakdown Card */}
      <VStack
        gap={3}
        style={{
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid var(--color-border-primary)',
          backgroundColor: 'var(--color-background-secondary)',
        }}
      >
        <Heading level={4}>Rincian Simulasi Pelunasan</Heading>

        {isLoadingQuote ? (
          <Center style={{ padding: '24px 0' }}>
            <Spinner size="md" />
          </Center>
        ) : quoteError ? (
          <Text type="body" style={{ color: 'var(--color-text-critical)' }}>
            Gagal memuat rincian pelunasan: {String(quoteError)}
          </Text>
        ) : quote ? (
          <VStack gap={2}>
            <HStack hAlign="between" style={{ width: '100%' }}>
              <Text type="body" color="secondary">Sisa Pokok Pinjaman</Text>
              <Text type="body" weight="semibold">{formatRp(quote.remainingPrincipal)}</Text>
            </HStack>

            <HStack hAlign="between" style={{ width: '100%' }}>
              <Text type="body" color="secondary">Bunga Berjalan (Periode Aktif)</Text>
              <Text type="body" weight="semibold">{formatRp(quote.payableInterest)}</Text>
            </HStack>

            {quote.lateFeeAmount > 0 && (
              <HStack hAlign="between" style={{ width: '100%' }}>
                <Text type="body" style={{ color: 'var(--color-text-critical)' }}>
                  Denda Keterlambatan ({quote.overdueInstallmentsCount} periode jatuh tempo)
                </Text>
                <Text type="body" weight="semibold" style={{ color: 'var(--color-text-critical)' }}>
                  {formatRp(quote.lateFeeAmount)}
                </Text>
              </HStack>
            )}

            {quote.penaltyAmount > 0 && (
              <HStack hAlign="between" style={{ width: '100%' }}>
                <Text type="body" color="secondary">
                  Penalti Pelunasan Dipercepat ({quote.penaltyPercent}%)
                </Text>
                <Text type="body" weight="semibold">{formatRp(quote.penaltyAmount)}</Text>
              </HStack>
            )}

            {/* Waived Interest Banner */}
            <div
              style={{
                marginTop: '6px',
                marginBottom: '6px',
                padding: '10px 14px',
                borderRadius: '6px',
                backgroundColor: semanticColors.bgSuccessSubtle,
                border: `1px solid ${semanticColors.borderSuccess}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <VStack gap={0}>
                <Text type="body" weight="bold" style={{ color: semanticColors.textSuccess }}>
                  Hemat Bunga Sisa Tenor
                </Text>
                <Text type="supporting" size="sm" style={{ color: semanticColors.successStrong }}>
                  {waiveCurrentInterest
                    ? `${quote.futureInstallmentsCount} angsuran masa depan & periode berjalan dihapuskan bunganya`
                    : `${quote.futureInstallmentsCount} angsuran masa depan dihapuskan bunganya`}
                </Text>
              </VStack>
              <Text type="body" weight="bold" style={{ color: semanticColors.textSuccess }}>
                - {formatRp(quote.waivedInterestAmount)}
              </Text>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--color-border-primary)', margin: '4px 0' }} />

            <HStack hAlign="between" style={{ width: '100%' }}>
              <VStack gap={0}>
                <Text type="body" weight="bold">Total Pembayaran Pelunasan</Text>
                <Text type="supporting" color="secondary" size="sm">
                  Pokok + Bunga Berjalan + Denda + Penalti
                </Text>
              </VStack>
              <Text type="body" weight="bold" color="accent" style={{ fontSize: '18px' }}>
                {formatRp(quote.totalPayoffAmount)}
              </Text>
            </HStack>
          </VStack>
        ) : null}
      </VStack>

      <div
        style={{
          padding: '10px 12px',
          borderRadius: '6px',
          backgroundColor: 'var(--color-background-secondary)',
          border: '1px solid var(--color-border-primary)',
        }}
      >
            <Text type="supporting" color="secondary" size="sm">
              Perhatian: Setelah pelunasan dipercepat diproses, pinjaman otomatis berstatus <strong>Lunas</strong>, seluruh sisa jadwal ditandai lunas, dan transaksi jurnal otomatis akan dibukukan ke buku besar.
            </Text>
          </div>
          </VStack>
        </LayoutContent>
      }
      footer={
        <LayoutFooter hasDivider padding={4}>
          <HStack gap={2} hAlign="end">
            <Button label="Batal" variant="secondary" onClick={onClose} isDisabled={isSubmitting} />
            <Button
              label={isSubmitting ? 'Memproses...' : 'Konfirmasi Pelunasan Dipercepat'}
              variant="primary"
              onClick={handleConfirm}
              isDisabled={isSubmitting || isLoadingQuote || !quote}
            />
          </HStack>
        </LayoutFooter>
      }
    />
  );
}
