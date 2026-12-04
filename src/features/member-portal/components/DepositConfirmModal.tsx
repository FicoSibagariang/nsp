import React, { useState, useEffect } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { DateInput } from '@astryxdesign/core/DateInput';
import { Spinner } from '@astryxdesign/core/Spinner';
import { FormField } from '../../../components/common';
import { useDemoMode } from '../../../contexts/DemoModeContextDef';
import { maskName } from '../../../utils/privacyMask';
import { formatRp } from '../../../utils/format';
import { Grid } from '@astryxdesign/core/Grid';
import type { MemberProfile, SavingsDeposit } from '../types';
import { portalApi } from '../services/portalApi';

interface DepositConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: MemberProfile | null;
  portalToken: string | null;
  initialSenderName?: string;
  editingDeposit?: SavingsDeposit | null;
  onSuccess: () => void;
}

export const DepositConfirmModal: React.FC<DepositConfirmModalProps> = ({
  isOpen,
  onClose,
  profile,
  portalToken,
  initialSenderName = '',
  editingDeposit = null,
  onSuccess,
}) => {
  const { isDemoMode } = useDemoMode();
  const effectiveInitialSenderName = isDemoMode && initialSenderName ? maskName(initialSenderName, initialSenderName) : initialSenderName;
  const isEditMode = Boolean(editingDeposit);

  const [depositSavingsType, setDepositSavingsType] = useState<'pokok' | 'wajib' | 'sukarela'>('wajib');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositTransferDate, setDepositTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [depositSenderBank, setDepositSenderBank] = useState('');
  const [depositSenderAccount, setDepositSenderAccount] = useState('');
  const [depositSenderName, setDepositSenderName] = useState(effectiveInitialSenderName);
  const [depositNotes, setDepositNotes] = useState('');
  const [depositProofUrl, setDepositProofUrl] = useState('');
  const [depositProofName, setDepositProofName] = useState('');
  const [depositUploadingProof, setDepositUploadingProof] = useState(false);
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositError, setDepositError] = useState('');
  const [depositSuccess, setDepositSuccess] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDepositError('');
    setDepositSuccess('');
    if (editingDeposit) {
      setDepositSavingsType(editingDeposit.savingsType);
      setDepositAmount(Number(editingDeposit.amount || 0).toLocaleString('id-ID'));
      setDepositTransferDate(
        (editingDeposit.transferDate || new Date().toISOString().slice(0, 10)).slice(0, 10)
      );
      setDepositSenderBank(editingDeposit.senderBank || '');
      setDepositSenderAccount(editingDeposit.senderAccount || '');
      setDepositSenderName(editingDeposit.senderName || effectiveInitialSenderName);
      setDepositNotes(editingDeposit.notes || '');
      setDepositProofUrl(editingDeposit.proofUrl || '');
      setDepositProofName(editingDeposit.proofName || '');
    } else {
      setDepositSavingsType('wajib');
      setDepositAmount('');
      setDepositTransferDate(new Date().toISOString().slice(0, 10));
      setDepositSenderBank('');
      setDepositSenderAccount('');
      setDepositSenderName(effectiveInitialSenderName);
      setDepositNotes('');
      setDepositProofUrl('');
      setDepositProofName('');
    }
  }, [isOpen, editingDeposit, effectiveInitialSenderName]);

  if (!isOpen) return null;

  const handleUploadDepositProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setDepositError('Ukuran file bukti transfer maksimal 5MB');
      return;
    }

    try {
      setDepositUploadingProof(true);
      setDepositError('');
      const formData = new FormData();
      formData.append('file', file);

      const res = await portalApi.upload<{ url: string; filename?: string }>(
        '/api/v1/upload/savings-proof',
        formData,
        { token: portalToken }
      );

      if (res.success && res.data) {
        setDepositProofUrl(res.data.url);
        setDepositProofName(res.data.filename || file.name);
      } else {
        setDepositError(res.message || 'Gagal mengunggah bukti transfer');
      }
    } catch {
      setDepositError('Terjadi kesalahan jaringan saat mengunggah bukti');
    } finally {
      setDepositUploadingProof(false);
    }
  };

  const handleApplyDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalToken) return;

    setDepositLoading(true);
    setDepositError('');
    setDepositSuccess('');

    try {
      const numericAmount = parseFloat(depositAmount.replace(/\D/g, '')) || 0;
      if (numericAmount <= 0) {
        setDepositError('Nominal setoran harus lebih besar dari Rp 0');
        setDepositLoading(false);
        return;
      }

      const payload = {
        savingsType: depositSavingsType,
        amount: numericAmount,
        transferDate: depositTransferDate,
        senderBank: depositSenderBank.trim() || null,
        senderAccount: depositSenderAccount.trim() || null,
        senderName: depositSenderName.trim() || null,
        proofUrl: depositProofUrl || null,
        proofName: depositProofName || null,
        notes: depositNotes.trim() || null,
      };

      const res = isEditMode && editingDeposit
        ? await portalApi.patch(
            `/api/v1/portal/savings/deposits/${editingDeposit.id}`,
            payload,
            { token: portalToken }
          )
        : await portalApi.post(
            '/api/v1/portal/savings/deposit',
            payload,
            { token: portalToken }
          );

      if (res.success) {
        setDepositSuccess(
          res.message ||
            (isEditMode
              ? 'Konfirmasi setoran simpanan berhasil diperbarui!'
              : 'Konfirmasi setoran simpanan berhasil dikirim!')
        );
        if (!isEditMode) {
          setDepositAmount('');
          setDepositNotes('');
          setDepositProofUrl('');
          setDepositProofName('');
          const fileInput = document.getElementById('deposit-proof-file') as HTMLInputElement | null;
          if (fileInput) fileInput.value = '';
        }

        onSuccess();
        setTimeout(() => {
          onClose();
          setDepositSuccess('');
        }, isEditMode ? 1200 : 3500);
      } else {
        setDepositError(
          res.message ||
            (isEditMode
              ? 'Gagal memperbarui konfirmasi setoran'
              : 'Gagal mengirim konfirmasi setoran')
        );
      }
    } catch {
      setDepositError('Terjadi kesalahan jaringan saat mengirim konfirmasi setoran');
    } finally {
      setDepositLoading(false);
    }
  };

  return (
    <Card style={{ padding: 20, backgroundColor: 'var(--color-background-secondary)', border: '1px solid var(--color-border-primary)' }}>
      <form onSubmit={handleApplyDeposit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <VStack gap={1}>
          <Heading level={4}>
            {isEditMode
              ? 'Ubah Konfirmasi Setoran Simpanan'
              : 'Konfirmasi Setoran Simpanan (Transfer Bank)'}
          </Heading>
          <Text type="supporting" color="secondary">
            Gunakan formulir ini untuk mengonfirmasi setoran yang telah Anda transfer ke rekening {profile?.coopBank?.bankName || 'Bank Mandiri'} resmi koperasi ({profile?.coopBank?.accountNumber || '1060022716008'}). Setoran akan diverifikasi oleh bendahara dan otomatis dibukukan ke saldo simpanan Anda.
          </Text>
        </VStack>

        {depositError && (
          <Text type="supporting" style={{ color: 'var(--color-text-critical)', fontWeight: 600 }}>
            ⚠️ {depositError}
          </Text>
        )}

        {depositSuccess && (
          <Text type="supporting" style={{ color: 'var(--color-text-success)', fontWeight: 600 }}>
            ✅ {depositSuccess}
          </Text>
        )}

        {/* Info Rekening Bank Resmi Koperasi */}
        <Card style={{ padding: 14, backgroundColor: 'var(--color-background-primary-subtle)', border: '1px solid var(--color-primary-200)' }}>
          <VStack gap={2}>
            <Text type="supporting" weight="bold" color="primary">
              🏦 Rekening Tujuan Transfer Koperasi:
            </Text>
            <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
              <VStack gap={0}>
                <Text type="body" weight="bold">
                  {profile?.coopBank?.bankName || 'Bank Mandiri'}: {profile?.coopBank?.accountNumber || '1060022716008'}
                </Text>
                <Text type="supporting" color="secondary">
                  a.n. {profile?.coopBank?.accountName || 'Koperasi Jasa Nusa Sejahtera Prima'}
                </Text>
              </VStack>
              <Text type="supporting" size="sm" color="secondary">
                Pastikan nominal transfer sesuai dengan mutasi rekening.
              </Text>
            </HStack>
          </VStack>
        </Card>

        <Grid columns={{ minWidth: 200 }} gap={4}>
          <VStack gap={1}>
            <Selector
              label="Jenis Simpanan"
              value={depositSavingsType}
              onChange={(val) => setDepositSavingsType(val as 'pokok' | 'wajib' | 'sukarela')}
              options={[
                {
                  value: 'pokok',
                  label: `Simpanan Pokok ${(profile?.simpananPokok || 0) >= 500000 ? '(Sudah Lunas Rp 500.000)' : `(Sisa: ${formatRp(500000 - (profile?.simpananPokok || 0))})`}`,
                  disabled: (profile?.simpananPokok || 0) >= 500000,
                },
                { value: 'wajib', label: 'Simpanan Wajib' },
                { value: 'sukarela', label: 'Simpanan Sukarela' },
              ]}
              width="100%"
            />
            <Text type="supporting" size="sm" color="secondary">
              <strong>Pokok:</strong> setoran awal wajib 1x (maks. Rp 500.000).{' '}
              <strong>Wajib:</strong> iuran rutin bulanan.{' '}
              <strong>Sukarela:</strong> simpanan fleksibel yang dapat disetor &amp; ditarik kapan saja.
            </Text>
          </VStack>

          <FormField
            label="Nominal Setoran (Rp)"
            required
            placeholder="Contoh: 100.000"
            value={depositAmount}
            onChange={(val) => {
              const digits = val.replace(/\D/g, '');
              setDepositAmount(digits ? Number(digits).toLocaleString('id-ID') : '');
            }}
          />

          <DateInput
            label="Tanggal Transfer"
            value={depositTransferDate as any}
            max={new Date().toISOString().slice(0, 10) as any}
            onChange={(val) => setDepositTransferDate(val ?? new Date().toISOString().slice(0, 10))}
            isRequired
          />

          <FormField
            label="Bank Pengirim (Opsional)"
            placeholder="Contoh: Bank Mandiri / BCA / BRI"
            value={depositSenderBank}
            onChange={setDepositSenderBank}
          />

          <FormField
            label="Nomor Rekening Pengirim (Opsional)"
            placeholder="Contoh: 1234567890"
            value={depositSenderAccount}
            onChange={setDepositSenderAccount}
          />

          <FormField
            label="Nama Pemilik Rekening Pengirim (Opsional)"
            placeholder="Nama pengirim sesuai rekening"
            value={depositSenderName}
            onChange={setDepositSenderName}
          />
        </Grid>

        {/* Bukti Transfer (Opsional) */}
        <VStack gap={2}>
          <Text type="supporting" weight="semibold">
            Unggah Bukti Transfer / Resi ATM / Tangkapan Layar (Opsional):
          </Text>
          <HStack gap={3} vAlign="center" wrap="wrap">
            <input
              type="file"
              id="deposit-proof-file"
              accept="image/png,image/jpeg,image/webp,image/jpg,application/pdf"
              onChange={handleUploadDepositProof}
              disabled={depositUploadingProof}
              style={{ fontSize: 14 }}
            />
            {depositUploadingProof && (
              <HStack gap={1} vAlign="center">
                <Spinner size="sm" />
                <Text type="supporting" color="secondary">Mengunggah file...</Text>
              </HStack>
            )}
            {depositProofUrl && !depositUploadingProof && (
              <HStack gap={2} vAlign="center">
                <Text type="supporting" weight="medium" style={{ color: 'var(--color-text-success)' }}>
                  ✓ Bukti terunggah: {depositProofName}
                </Text>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDepositProofUrl('');
                    setDepositProofName('');
                  }}
                  label="Hapus"
                />
              </HStack>
            )}
          </HStack>
          <Text type="supporting" size="sm" color="secondary">
            Format: JPG, PNG, WEBP, atau PDF. Maksimal 5MB. Unggah bukti bersifat opsional namun membantu mempercepat verifikasi bendahara.
          </Text>
        </VStack>

        <FormField
          label="Catatan Tambahan (Opsional)"
          placeholder="Contoh: Setoran simpanan wajib bulan September 2026"
          value={depositNotes}
          onChange={setDepositNotes}
        />

        <HStack justify="end" gap={2}>
          <Button
            label="Batal"
            variant="ghost"
            onClick={onClose}
            isDisabled={depositLoading || depositUploadingProof}
          />
          <Button
            label={
              depositLoading
                ? isEditMode
                  ? 'Menyimpan Perubahan...'
                  : 'Mengirim Konfirmasi...'
                : isEditMode
                ? 'Simpan Perubahan'
                : 'Kirim Konfirmasi Setoran'
            }
            variant="primary"
            type="submit"
            isDisabled={depositLoading || depositUploadingProof}
          />
        </HStack>
      </form>
    </Card>
  );
};
