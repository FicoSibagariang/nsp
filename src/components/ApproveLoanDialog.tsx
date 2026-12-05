import {useMemo, useState, useEffect} from 'react';
import {VStack, HStack} from '@astryxdesign/core/Layout';
import {Text, Heading} from '@astryxdesign/core/Text';
import {DateInput} from '@astryxdesign/core/DateInput';
import type {ISODateString} from '@astryxdesign/core/Calendar';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Button} from '@astryxdesign/core/Button';
import {Selector} from '@astryxdesign/core/Selector';
import {formatRp, formatDate} from '../utils/format';
import {useApiQuery} from '../hooks/useApiQuery';
import {CopyableAccountNumber} from './CopyableAccountNumber';
import type {LoanRow, SettingsData} from '@shared/types';
import {useDemoMode} from '../contexts/DemoModeContextDef';
import {maskName} from '../utils/privacyMask';
import {
  getDefaultFirstDueDate,
  computeScheduleDueDates,
  getEndOfMonth,
  isEndOfMonthStr,
} from '../utils/loanDueDates';

function todayIsoDate(): ISODateString {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}` as ISODateString;
}

function simulateAnnuity(amount: number, tenorMonths: number, annualRatePercent: number) {
  const tenor = Math.max(1, tenorMonths || 1);
  if (amount <= 0) return null;

  if (annualRatePercent <= 0) {
    return {
      interestAmount: 0,
      totalRepayment: amount,
      monthlyInstallment: Math.ceil(amount / tenor),
    };
  }

  const i = annualRatePercent / 1200;
  const power = Math.pow(1 + i, tenor);
  const monthlyInstallment = Math.ceil((amount * (i * power)) / (power - 1));
  const totalRepayment = monthlyInstallment * tenor;
  const interestAmount = totalRepayment - amount;

  return {interestAmount, totalRepayment, monthlyInstallment};
}

function parseRateInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return n;
}

interface Props {
  loan: LoanRow;
  onClose: () => void;
  onConfirm: (payload: {
    approvedDate: string;
    interestRate: number;
    paymentSourceAccountId?: string;
    firstInstallmentDate?: string;
  }) => void;
}

export function ApproveLoanDialogContent({loan, onClose, onConfirm}: Props) {
  const { isDemoMode } = useDemoMode();
  const displayName = isDemoMode ? maskName(loan.memberId || loan.id, loan.name) : loan.name;
  const {data: settings} = useApiQuery<SettingsData>('/api/settings');
  const defaultRate = parseFloat(settings?.bungaPinjaman || '0') || 0;

  const {data: paymentSourcesRes} = useApiQuery<{success: boolean; data: Array<{id: string; code: string; name: string; type: string}>}>('/api/loans/payment-sources');
  const paymentSources = useMemo(() => paymentSourcesRes?.data || [], [paymentSourcesRes?.data]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  useEffect(() => {
    if (!selectedAccountId && paymentSources.length > 0) {
      const mandiri = paymentSources.find((a) => a.code === '11102');
      if (mandiri) setSelectedAccountId(mandiri.id);
      else setSelectedAccountId(paymentSources[0].id);
    }
  }, [paymentSources, selectedAccountId]);

  const [approvedDate, setApprovedDate] = useState<ISODateString>(() => todayIsoDate());
  const [firstInstallmentDate, setFirstInstallmentDate] = useState<ISODateString>(() => getDefaultFirstDueDate(todayIsoDate()) as ISODateString);
  const [rateInput, setRateInput] = useState<string | null>(null);
  const [rateError, setRateError] = useState('');

  const handleApprovedDateChange = (val: ISODateString | undefined) => {
    const nextApproved = val ?? todayIsoDate();
    setApprovedDate(nextApproved);
    setFirstInstallmentDate(getDefaultFirstDueDate(nextApproved) as ISODateString);
  };

  // Once settings load, seed the input if user has not typed yet
  const rateStr =
    rateInput !== null
      ? rateInput
      : settings
        ? String(defaultRate)
        : '';

  const parsedRate = parseRateInput(rateStr);
  const tenorMonths = Math.max(1, Number(loan.tenor) || 1);
  const simulation = useMemo(
    () =>
      parsedRate != null
        ? simulateAnnuity(Number(loan.amount), tenorMonths, parsedRate)
        : null,
    [loan.amount, tenorMonths, parsedRate]
  );

  return (
    <VStack padding={4} gap={4}>
      <VStack gap={1}>
        <Heading level={3}>Setujui Pinjaman</Heading>
        <Text type="supporting" color="secondary">
          Pilih tanggal pencairan dan biaya admin (% per tahun). Nilai ini dipakai untuk
          membuat jadwal angsuran pinjaman ini (bisa beda dari pengaturan global).
        </Text>
      </VStack>

      <VStack gap={2}>
        <Text type="body" weight="semibold">
          {displayName}
        </Text>
        <Text type="supporting" color="secondary">
          Pokok {formatRp(loan.amount)} · Tenor {loan.tenor} bulan
        </Text>
      </VStack>

      {(loan.destinationBank || loan.destinationAccount) && (
        <VStack
          gap={1}
          style={{
            padding: '10px 14px',
            backgroundColor: 'var(--color-background-secondary)',
            borderRadius: 6,
            border: '1px solid var(--color-border-primary)',
          }}
        >
          <Text type="supporting" color="secondary" weight="medium">
            Rekening Tujuan Pencairan:
          </Text>
          <CopyableAccountNumber
            bankName={loan.destinationBank}
            accountNumber={loan.destinationAccount}
            accountHolder={loan.destinationName || loan.name}
          />
        </VStack>
      )}

      <DateInput
        label="Tanggal Pencairan / Persetujuan"
        description="Tanggal ini dipakai di Arus Kas (pencairan) dan jadwal angsuran"
        value={approvedDate}
        onChange={handleApprovedDateChange}
        max={todayIsoDate()}
        isRequired
      />

      <VStack gap={2}>
        <DateInput
          label="Tanggal Angsuran Pertama"
          description="Pilih tanggal jatuh tempo angsuran ke-1. Jika memilih akhir bulan, angsuran berikutnya otomatis jatuh di setiap akhir bulan."
          value={firstInstallmentDate}
          onChange={(val) => setFirstInstallmentDate(val ?? todayIsoDate())}
          isRequired
        />

        {/* Shortcut buttons */}
        {(() => {
          const parts = approvedDate.split('-').map(Number);
          const y = parts[0] || new Date().getFullYear();
          const m = parts[1] || (new Date().getMonth() + 1);
          const endOfThisMonth = getEndOfMonth(y, m) as ISODateString;
          const endOfNextMonth = getEndOfMonth(y, m + 1) as ISODateString;

          return (
            <HStack gap={2} wrap="wrap">
              <Button
                size="sm"
                variant={firstInstallmentDate === endOfThisMonth ? 'primary' : 'secondary'}
                onClick={() => setFirstInstallmentDate(endOfThisMonth)}
                label={`Akhir Bulan Ini (${formatDate(endOfThisMonth)})`}
              />
              <Button
                size="sm"
                variant={firstInstallmentDate === endOfNextMonth ? 'primary' : 'secondary'}
                onClick={() => setFirstInstallmentDate(endOfNextMonth)}
                label={`Akhir Bulan Depan (${formatDate(endOfNextMonth)})`}
              />
            </HStack>
          );
        })()}

        {/* Pattern Explanation Callout */}
        {isEndOfMonthStr(firstInstallmentDate) ? (
          <div style={{
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: 'var(--color-background-success-subtle)',
            border: '1px solid var(--color-success-500)',
            fontSize: '12px',
            color: 'var(--color-text-success)',
            lineHeight: 1.4,
          }}>
            ✨ <strong>Pola Akhir Bulan Terdeteksi:</strong> Tanggal yang dipilih adalah akhir bulan. Seluruh angsuran berikutnya akan otomatis jatuh pada <strong>setiap akhir bulan</strong> (30/31 atau 28/29).
          </div>
        ) : (
          <div style={{
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: 'var(--color-background-secondary)',
            border: '1px solid var(--color-border-primary)',
            fontSize: '12px',
            color: 'var(--color-text-secondary)',
            lineHeight: 1.4,
          }}>
            ℹ️ <strong>Pola Tanggal Tetap:</strong> Angsuran berikutnya akan otomatis jatuh pada <strong>tanggal {Number(firstInstallmentDate.split('-')[2]) || 1}</strong> setiap bulannya.
          </div>
        )}
      </VStack>

      <VStack gap={1}>
        <TextInput
          label="Biaya Admin (% per tahun)"
          description={
            settings
              ? `Default dari Pengaturan: ${defaultRate}% p.a. Bisa diubah khusus untuk pinjaman ini.`
              : 'Memuat default dari pengaturan…'
          }
          type="text"
          value={rateStr}
          onChange={(raw) => {
            setRateInput(raw.replace(/[^\d.,]/g, ''));
            setRateError('');
          }}
          placeholder="Contoh: 18"
          isRequired
        />
        {rateError ? (
          <Text type="supporting" style={{ color: 'var(--color-text-critical)' }}>
            {rateError}
          </Text>
        ) : null}
      </VStack>

      <VStack gap={1}>
        <Text type="body" weight="medium">
          Sumber Dana Pencairan
        </Text>
        <Text type="supporting" color="secondary">
          Akun kas/bank yang akan dikreditkan saat pinjaman dicairkan
        </Text>
        <Selector
          label="Sumber Dana Pencairan"
          isLabelHidden
          value={selectedAccountId}
          onChange={setSelectedAccountId}
          options={
            paymentSources.length > 0
              ? paymentSources.map((acc) => ({ value: acc.id, label: `${acc.name} (${acc.code})` }))
              : [
                  { value: 'ed0ad424-aff5-4a79-8fa2-24eaa541d6fc', label: 'Bank Mandiri (11102)' },
                  { value: '64fa79d2-cd8f-414a-80ac-7daae0e3fd1f', label: 'Kas Kecil (11101)' },
                ]
          }
          width="100%"
        />
      </VStack>

      {simulation && parsedRate != null ? (
        <VStack
          gap={2}
          style={{
            padding: 'var(--spacing-3)',
            backgroundColor: 'var(--color-background-secondary, var(--color-background-primary))',
            borderRadius: 'var(--radius-md, 8px)',
            border: '1px solid var(--color-border-primary, var(--color-border-primary))',
            width: '100%',
          }}
        >
          <Text type="body" weight="bold">
            Pratinjau angsuran ({parsedRate}% p.a.)
          </Text>
          <HStack hAlign="between" style={{width: '100%'}}>
            <Text type="supporting" color="secondary">
              Total biaya admin
            </Text>
            <Text type="body" weight="semibold">
              {formatRp(simulation.interestAmount)}
            </Text>
          </HStack>
          <HStack hAlign="between" style={{width: '100%'}}>
            <Text type="supporting" color="secondary">
              Total pengembalian
            </Text>
            <Text type="body" weight="semibold">
              {formatRp(simulation.totalRepayment)}
            </Text>
          </HStack>
          <HStack hAlign="between" style={{width: '100%'}}>
            <Text type="body" weight="bold">
              Angsuran / bulan
            </Text>
            <Text type="body" weight="bold" color="accent">
              {formatRp(simulation.monthlyInstallment)}
            </Text>
          </HStack>

          {/* Pratinjau Jadwal Jatuh Tempo */}
          {(() => {
            const previewDueDates = computeScheduleDueDates(firstInstallmentDate, tenorMonths);
            if (previewDueDates.length === 0) return null;
            return (
              <div style={{
                marginTop: '6px',
                paddingTop: '8px',
                borderTop: '1px solid var(--color-border-primary)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}>
                <Text type="supporting" color="secondary" weight="semibold">
                  Jadwal Jatuh Tempo ({tenorMonths} bulan):
                </Text>
                <HStack hAlign="between" style={{ width: '100%' }}>
                  <Text type="supporting" color="secondary">Angsuran #1 (Pertama):</Text>
                  <Text type="body" weight="semibold">{formatDate(previewDueDates[0])}</Text>
                </HStack>
                {previewDueDates.length > 1 && (
                  <HStack hAlign="between" style={{ width: '100%' }}>
                    <Text type="supporting" color="secondary">Angsuran #2:</Text>
                    <Text type="body">{formatDate(previewDueDates[1])}</Text>
                  </HStack>
                )}
                {previewDueDates.length > 2 && (
                  <HStack hAlign="between" style={{ width: '100%' }}>
                    <Text type="supporting" color="secondary">Angsuran #{tenorMonths} (Terakhir):</Text>
                    <Text type="body" weight="semibold">{formatDate(previewDueDates[previewDueDates.length - 1])}</Text>
                  </HStack>
                )}
              </div>
            );
          })()}
        </VStack>
      ) : null}

      <HStack gap={2} hAlign="end">
        <Button label="Batal" variant="secondary" onClick={onClose} />
        <Button
          label="Setujui & Catat Pencairan"
          variant="primary"
          onClick={() => {
            if (!approvedDate) return;
            const rate = parseRateInput(rateStr);
            if (rate == null) {
              setRateError('Isi biaya admin 0–100 (% per tahun)');
              return;
            }
            onConfirm({
              approvedDate,
              interestRate: rate,
              paymentSourceAccountId: selectedAccountId || undefined,
              firstInstallmentDate: firstInstallmentDate || undefined,
            });
          }}
        />
      </HStack>
    </VStack>
  );
}
