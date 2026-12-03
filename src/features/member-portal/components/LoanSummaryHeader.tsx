import React from 'react';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { formatRp } from '../../../utils/format';
import { semanticColors } from '../../../design/tokens';
import type { PortalLoan } from '../types';

interface LoanSummaryHeaderProps {
  loan: PortalLoan;
  remainingOnSchedule: number;
}

export const LoanSummaryHeader: React.FC<LoanSummaryHeaderProps> = ({
  loan,
  remainingOnSchedule,
}) => (
  <>
    <VStack gap={2}>
      <Heading level={4}>
        Detail Pinjaman — {loan.purpose || 'Pinjaman'}
      </Heading>
      <HStack gap={4} wrap="wrap">
        <Text type="supporting">
          Pokok: <Text type="body" weight="semibold">{formatRp(loan.amount)}</Text>
        </Text>
        <Text type="supporting">
          Total tagihan:{' '}
          <Text type="body" weight="semibold">
            {formatRp(loan.totalAmount || loan.amount)}
          </Text>
        </Text>
        {loan.monthlyPayment != null && (
          <Text type="supporting">
            Angsuran/bulan:{' '}
            <Text type="body" weight="semibold">
              {formatRp(loan.monthlyPayment)}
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

    {Boolean(loan.earlySettledAt) && (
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
              {new Date(loan.earlySettledAt as string).toLocaleDateString('id-ID', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              })}
            </Text>
          </VStack>
          {Boolean(
            loan.waivedInterestAmount && Number(loan.waivedInterestAmount) > 0
          ) && (
            <VStack gap={0} align="end">
              <Text type="supporting" size="sm" color="secondary">
                Bunga Dihapuskan
              </Text>
              <Text type="body" weight="semibold" style={{ color: semanticColors.textSuccess }}>
                {formatRp(Number(loan.waivedInterestAmount))}
              </Text>
            </VStack>
          )}
        </HStack>
      </div>
    )}
  </>
);
