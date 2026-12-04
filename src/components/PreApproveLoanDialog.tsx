import React, { useState } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { TextareaField } from './common';
import { formatRp } from '../utils/format';
import type { LoanRow } from '@shared/types';
import { useDemoMode } from '../contexts/DemoModeContextDef';
import { maskName } from '../utils/privacyMask';

interface Props {
  loan: LoanRow;
  onClose: () => void;
  onConfirm: (approvalNotes?: string) => void;
}

export function PreApproveLoanDialogContent({ loan, onClose, onConfirm }: Props) {
  const { isDemoMode } = useDemoMode();
  const displayName = isDemoMode ? maskName(loan.memberId || loan.id, loan.name) : loan.name;
  const [approvalNotes, setApprovalNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(approvalNotes.trim() || undefined);
  };

  return (
    <form onSubmit={handleSubmit}>
      <VStack padding={4} gap={4}>
        <VStack gap={1}>
          <Heading level={3}>Persetujuan Awal Pinjaman</Heading>
          <Text type="supporting" color="secondary">
            Status pinjaman akan berubah menjadi <strong>Menunggu Pencairan</strong>. Jadwal angsuran dan jurnal kas keluar belum dibuat hingga bendahara mengeksekusi pencairan dana.
          </Text>
        </VStack>

        <VStack
          gap={1}
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--color-background-secondary)',
            borderRadius: 8,
            border: '1px solid var(--color-border-primary)',
          }}
        >
          <Text type="body" weight="semibold">{displayName}</Text>
          <Text type="supporting" color="secondary">
            Nominal: <strong>{formatRp(loan.amount)}</strong> • Tenor: {loan.tenor} bulan
          </Text>
          {loan.purpose && (
            <Text type="supporting" color="secondary">Keperluan: {loan.purpose}</Text>
          )}
        </VStack>

        <TextareaField
          label="Catatan Persetujuan (Opsional)"
          placeholder="Contoh: Disetujui komite kredit, menunggu tanda tangan surat perjanjian."
          rows={3}
          value={approvalNotes}
          onChange={setApprovalNotes}
        />

        <HStack justify="end" gap={2}>
          <Button label="Batal" variant="ghost" onClick={onClose} />
          <Button label="Setujui Awal" variant="primary" type="submit" />
        </HStack>
      </VStack>
    </form>
  );
}
