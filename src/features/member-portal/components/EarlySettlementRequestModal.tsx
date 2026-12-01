import React, { useState, useEffect } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Spinner } from '@astryxdesign/core/Spinner';
import { formatRp } from '../../../utils/format';
import { Grid } from '@astryxdesign/core/Grid';
import type { EarlySettlementQuote } from '@shared/types';
import type { MemberProfile } from '../types';
import { semanticColors } from '../../../design/tokens';

interface EarlySettlementRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  loanId: string;
  loanPurpose?: string;
  portalToken: string | null;
  coopBank?: MemberProfile['coopBank'];
  initialSenderName?: string;
  onSuccess: () => void;
}

const inputStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border-primary)',
  borderRadius: 'var(--radius-md, 6px)',
  backgroundColor: 'var(--color-background-primary)',
  color: 'var(--color-text-primary)',
  fontFamily: 'inherit',
  fontSize: '14px',
  width: '100%',
  boxSizing: 'border-box',
};

export const EarlySettlementRequestModal: React.FC<EarlySettlementRequestModalProps> = ({
  isOpen,
  onClose,
  loanId,
  loanPurpose,
  portalToken,
  coopBank,
  initialSenderName = '',
  onSuccess,
}) => {
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [senderBank, setSenderBank] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [senderName, setSenderName] = useState(initialSenderName);
  const [notes, setNotes] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofName, setProofName] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);

  const [quote, setQuote] = useState<EarlySettlementQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (isOpen && initialSenderName && !senderName) {
      setSenderName(initialSenderName);
    }
  }, [isOpen, initialSenderName, senderName]);

  useEffect(() => {
    if (!isOpen || !loanId) return;
    let mounted = true;
    const fetchQuote = async () => {
      setQuoteLoading(true);
      setQuoteError('');
      try {
        const headers: Record<string, string> = {};
        if (portalToken) headers['Authorization'] = `Bearer ${portalToken}`;
        const res = await fetch(
          `/api/v1/portal/loans/${loanId}/early-settlement-quote?date=${encodeURIComponent(transferDate)}`,
          { credentials: 'omit', headers }
        );
        const json = await res.json();
        if (mounted) {
          if (res.ok && json.success) {
            setQuote(json.data);
          } else {
            setQuoteError(json.message || json.error || 'Gagal memuat simulasi pelunasan');
          }
        }
      } catch {
        if (mounted) setQuoteError('Terjadi kesalahan saat menghitung simulasi pelunasan');
      } finally {
        if (mounted) setQuoteLoading(false);
      }
    };
    fetchQuote();
    return () => {
      mounted = false;
    };
  }, [isOpen, loanId, transferDate, portalToken]);

  if (!isOpen) return null;

  const transferDay = parseInt(transferDate.slice(8, 10), 10) || 1;
  const isPayrollCutoffPeriod = transferDay >= 25;

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setSubmitError('Ukuran file bukti transfer maksimal 5MB');
      return;
    }

    try {
      setUploadingProof(true);
      setSubmitError('');
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/v1/upload/savings-proof', {
        method: 'POST',
        headers: portalToken ? { Authorization: `Bearer ${portalToken}` } : {},
        body: formData,
      }).then((r) => r.json());

      if (res.success && res.data) {
        setProofUrl(res.data.url);
        setProofName(res.data.filename || file.name);
      } else {
        setSubmitError(res.message || 'Gagal mengunggah bukti transfer');
      }
    } catch {
      setSubmitError('Terjadi kesalahan jaringan saat mengunggah bukti transfer');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalToken) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const res = await fetch(`/api/v1/portal/loans/${loanId}/early-settlement-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify({
          transferDate,
          senderBank: senderBank.trim() || null,
          senderAccount: senderAccount.trim() || null,
          senderName: senderName.trim() || null,
          proofUrl: proofUrl || null,
          proofName: proofName || null,
          notes: notes.trim() || null,
        }),
      }).then((r) => r.json());

      if (res.success) {
        onSuccess();
        onClose();
      } else {
        setSubmitError(res.message || 'Gagal mengirim pengajuan pelunasan dipercepat');
      }
    } catch {
      setSubmitError('Terjadi kesalahan jaringan saat mengirim pengajuan');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card style={{ padding: 20, marginBottom: 16, border: '1px solid var(--color-primary-300)' }}>
      <form onSubmit={handleSubmit}>
        <VStack gap={4}>
          <HStack justify="between" vAlign="center" style={{ width: '100%' }}>
            <VStack gap={0}>
              <Heading level={4}>Ajukan Pelunasan Pinjaman Dipercepat</Heading>
              {loanPurpose && (
                <Text type="supporting" color="secondary" size="sm">
                  Pinjaman: {loanPurpose}
                </Text>
              )}
            </VStack>
            <Button type="button" label="Tutup" size="sm" variant="ghost" onClick={onClose} />
          </HStack>

          {submitError && (
            <Text type="supporting" style={{ color: 'var(--color-text-error)', fontWeight: 600 }}>
              ⚠️ {submitError}
            </Text>
          )}

          {/* Rekening Tujuan Transfer Koperasi */}
          <Card
            style={{
              padding: 14,
              backgroundColor: semanticColors.bgPrimarySubtle,
              border: '1px solid var(--color-primary-200)',
            }}
          >
            <VStack gap={1}>
              <Text type="supporting" weight="bold" color="primary">
                🏦 Rekening Tujuan Transfer Koperasi:
              </Text>
              <Text type="body" weight="bold">
                {coopBank?.bankName || 'Bank Mandiri'}: {coopBank?.accountNumber || '1060022716008'}
              </Text>
              <Text type="supporting" color="secondary">
                a.n. {coopBank?.accountName || 'Koperasi Jasa Nusa Sejahtera Prima'}
              </Text>
            </VStack>
          </Card>

          <Grid columns={{ minWidth: 200 }} gap={4}>
            <VStack gap={2}>
              <Text type="supporting" weight="semibold">Tanggal Transfer / Pelunasan:</Text>
              <input
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                style={inputStyle}
                required
              />
            </VStack>

            <VStack gap={2}>
              <Text type="supporting" weight="semibold">Bank Pengirim (Opsional):</Text>
              <input
                type="text"
                placeholder="Contoh: BCA / Mandiri / BNI"
                value={senderBank}
                onChange={(e) => setSenderBank(e.target.value)}
                style={inputStyle}
              />
            </VStack>

            <VStack gap={2}>
              <Text type="supporting" weight="semibold">No. Rekening Pengirim (Opsional):</Text>
              <input
                type="text"
                placeholder="Contoh: 1234567890"
                value={senderAccount}
                onChange={(e) => setSenderAccount(e.target.value)}
                style={inputStyle}
              />
            </VStack>

            <VStack gap={2}>
              <Text type="supporting" weight="semibold">Nama Pemilik Rekening (Opsional):</Text>
              <input
                type="text"
                placeholder="Nama sesuai rekening pengirim"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                style={inputStyle}
              />
            </VStack>
          </Grid>

          {isPayrollCutoffPeriod && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '6px',
                backgroundColor: semanticColors.bgWarningSubtle,
                border: `1px solid ${semanticColors.borderWarning}`,
              }}
            >
              <Text type="supporting" size="sm" style={{ color: semanticColors.textWarning }}>
                <strong>Peringatan Cut-off Payroll:</strong> Tanggal transfer berada pada periode cut-off payroll akhir bulan (tanggal 25 ke atas). Pastikan Anda berkoordinasi dengan bendahara agar tidak terjadi pemotongan gaji ganda di periode berjalan.
              </Text>
            </div>
          )}

          {/* Ringkasan Nominal Quote */}
          <Card
            style={{
              padding: 14,
              backgroundColor: 'var(--color-background-secondary)',
              border: '1px solid var(--color-border-primary)',
            }}
          >
            {quoteLoading ? (
              <HStack gap={2} vAlign="center">
                <Spinner size="sm" />
                <Text type="supporting" color="secondary">Menghitung nominal pelunasan...</Text>
              </HStack>
            ) : quoteError ? (
              <Text type="supporting" style={{ color: 'var(--color-text-error)' }}>
                {quoteError}
              </Text>
            ) : quote ? (
              <VStack gap={1}>
                <HStack justify="between" style={{ width: '100%' }}>
                  <Text type="supporting" color="secondary">Sisa Pokok:</Text>
                  <Text type="body" weight="semibold">{formatRp(quote.remainingPrincipal)}</Text>
                </HStack>
                <HStack justify="between" style={{ width: '100%' }}>
                  <Text type="supporting" color="secondary">Bunga Berjalan:</Text>
                  <Text type="body" weight="semibold">{formatRp(quote.payableInterest)}</Text>
                </HStack>
                {quote.lateFeeAmount > 0 && (
                  <HStack justify="between" style={{ width: '100%' }}>
                    <Text type="supporting" style={{ color: 'var(--color-text-error)' }}>Denda Keterlambatan:</Text>
                    <Text type="body" weight="semibold" style={{ color: 'var(--color-text-error)' }}>
                      {formatRp(quote.lateFeeAmount)}
                    </Text>
                  </HStack>
                )}
                {quote.penaltyAmount > 0 && (
                  <HStack justify="between" style={{ width: '100%' }}>
                    <Text type="supporting" color="secondary">Penalti ({quote.penaltyPercent}%):</Text>
                    <Text type="body" weight="semibold">{formatRp(quote.penaltyAmount)}</Text>
                  </HStack>
                )}
                <HStack justify="between" style={{ width: '100%' }}>
                  <Text type="supporting" style={{ color: semanticColors.textSuccess }}>Hemat Bunga Sisa Tenor:</Text>
                  <Text type="body" weight="bold" style={{ color: semanticColors.textSuccess }}>
                    - {formatRp(quote.waivedInterestAmount)}
                  </Text>
                </HStack>
                <div style={{ height: '1px', backgroundColor: 'var(--color-border-primary)', margin: '4px 0' }} />
                <HStack justify="between" style={{ width: '100%' }}>
                  <Text type="body" weight="bold">Total Nominal Transfer:</Text>
                  <Text type="body" weight="bold" color="accent">{formatRp(quote.totalPayoffAmount)}</Text>
                </HStack>
              </VStack>
            ) : null}
          </Card>

          {/* Upload Bukti Transfer */}
          <VStack gap={2}>
            <Text type="supporting" weight="semibold">Unggah Bukti Transfer (JPG/PNG/PDF, maks 5MB):</Text>
            <input
              type="file"
              accept="image/*,.pdf"
              onChange={handleUploadProof}
              disabled={uploadingProof}
              style={{ fontSize: '13px' }}
            />
            {uploadingProof && (
              <HStack gap={2} vAlign="center">
                <Spinner size="sm" />
                <Text type="supporting" color="secondary">Mengunggah bukti transfer...</Text>
              </HStack>
            )}
            {proofName && (
              <Text type="supporting" size="sm" style={{ color: semanticColors.textSuccess }}>
                ✅ Terunggah: {proofName}
              </Text>
            )}
          </VStack>

          <VStack gap={2}>
            <Text type="supporting" weight="semibold">Catatan Tambahan (Opsional):</Text>
            <input
              type="text"
              placeholder="Contoh: Transfer pelunasan dipercepat via m-banking"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={inputStyle}
            />
          </VStack>

          <HStack gap={2} justify="end" style={{ width: '100%' }}>
            <Button type="button" label="Batal" variant="secondary" onClick={onClose} isDisabled={submitting} />
            <Button
              type="submit"
              label={submitting ? 'Mengirim...' : 'Kirim Pengajuan Pelunasan'}
              variant="primary"
              isDisabled={submitting || uploadingProof || quoteLoading || !quote}
            />
          </HStack>
        </VStack>
      </form>
    </Card>
  );
};
