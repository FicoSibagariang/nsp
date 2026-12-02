import React, { useState } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Button } from '@astryxdesign/core/Button';
import { ConfirmDialog, StatusBadge } from '../../../components/common';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { getEwaPaycycleDates } from '../../../utils/exportUtils';
import { getDefaultSettleDate } from '../utils';
import { apiFetch } from '../../../config';
import type { PayrollRecapData, PayrollRecapItem } from '../types';

interface PayrollTabProps {
  payrollMonth: string;
  handlePayrollMonthChange: (month: string) => void;
  payrollRecap: PayrollRecapData | null;
  payrollLoading: boolean;
  formatRp: (val: number) => string;
  isDemoMode: boolean;
  maskNip: (id: string, nip: string) => string;
  maskName: (id: string, name: string) => string;
  onPayrollSettled: (message: string) => void;
  onError: (message: string) => void;
}

export function PayrollTab({
  payrollMonth,
  handlePayrollMonthChange,
  payrollRecap,
  payrollLoading,
  formatRp,
  isDemoMode,
  maskNip,
  maskName,
  onPayrollSettled,
  onError,
}: PayrollTabProps) {
  const [settleDate, setSettleDate] = useState<string>(() => getDefaultSettleDate(payrollMonth));
  const [settleLoading, setSettleLoading] = useState(false);
  const [confirmSettleOpen, setConfirmSettleOpen] = useState(false);

  const onMonthChange = (newMonth: string) => {
    handlePayrollMonthChange(newMonth);
    setSettleDate(getDefaultSettleDate(newMonth));
  };

  const handleSettlePayroll = () => {
    if (!payrollRecap || payrollRecap.totalEmployees === 0) return;
    setConfirmSettleOpen(true);
  };

  const confirmSettlePayroll = async () => {
    if (!payrollRecap || payrollRecap.totalEmployees === 0) return;
    const effectiveDate = settleDate || getDefaultSettleDate(payrollMonth);
    setSettleLoading(true);
    try {
      const res = await apiFetch('/api/v1/ewa/payroll/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodMonth: payrollMonth,
          transactionDate: effectiveDate,
        }),
      });
      const data = await res.json();

      if (data.success) {
        setConfirmSettleOpen(false);
        onPayrollSettled(data.message || 'Pelunasan payroll berhasil dibukukan!');
      } else {
        onError(data.message || 'Gagal memproses pelunasan payroll');
      }
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Terjadi kesalahan jaringan');
    } finally {
      setSettleLoading(false);
    }
  };

  return (
    <VStack gap={4}>
      <Card>
        <VStack gap={4}>
          <HStack justify="between" vAlign="center" wrap="wrap" gap={3}>
            <VStack gap={1}>
              <Heading level={4}>Rekap Tagihan Potongan Gaji ke HRD</Heading>
              <Text type="supporting" color="secondary">
                Rekapitulasi total dana kasbon & fee yang wajib dipotong dari slip gaji karyawan periode ini (Siklus Cut-off: {getEwaPaycycleDates(payrollMonth).label})
              </Text>
            </VStack>

            <HStack gap={3} vAlign="center">
              <Text type="supporting">Pilih Periode:</Text>
              <input
                type="month"
                value={payrollMonth}
                onChange={(e) => onMonthChange(e.target.value)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--color-border-primary)',
                  backgroundColor: 'var(--color-background-primary)',
                  color: 'var(--color-text-primary)',
                }}
              />
            </HStack>
          </HStack>

          {/* Summary Metric Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 16,
            }}
          >
            <Card style={{ padding: 16 }}>
              <VStack gap={1}>
                <Text type="supporting">Total Karyawan Menggunakan EWA</Text>
                <Heading level={3}>{payrollRecap?.totalEmployees || 0} Orang</Heading>
              </VStack>
            </Card>
            <Card style={{ padding: 16 }}>
              <VStack gap={1}>
                <Text type="supporting">Total Pokok Kasbon EWA</Text>
                <Heading level={3}>{formatRp(payrollRecap?.totalDisbursed || 0)}</Heading>
              </VStack>
            </Card>
            <Card style={{ padding: 16 }}>
              <VStack gap={1}>
                <Text type="supporting">Total Fee Administrasi EWA</Text>
                <Heading level={3} color="primary">{formatRp(payrollRecap?.totalFee || 0)}</Heading>
              </VStack>
            </Card>
            <Card style={{ padding: 16, backgroundColor: 'var(--color-background-secondary)' }}>
              <VStack gap={1}>
                <Text type="supporting">Total Tagihan Potong Payroll</Text>
                <Heading level={3} color="primary">{formatRp(payrollRecap?.totalDeduction || 0)}</Heading>
              </VStack>
            </Card>
          </div>

          {payrollLoading ? (
            <Spinner size="md" />
          ) : payrollRecap?.items && payrollRecap.items.length > 0 ? (
            <VStack gap={4}>
              <Table<PayrollRecapItem & Record<string, unknown>>
                data={payrollRecap.items as Array<PayrollRecapItem & Record<string, unknown>>}
                idKey="employeeId"
                density="balanced"
                dividers="rows"
                columns={[
                  {
                    key: 'nip',
                    header: 'NIP',
                    width: pixel(120),
                    renderCell: (it) => (
                      <Text type="body">{isDemoMode ? maskNip(it.employeeId, it.nip || '') : it.nip || '-'}</Text>
                    ),
                  },
                  {
                    key: 'name',
                    header: 'Nama Karyawan',
                    width: proportional(1.5),
                    renderCell: (it) => (
                      <Text type="body" weight="semibold">
                        {isDemoMode ? maskName(it.employeeId, it.name) : it.name}
                      </Text>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status Anggota',
                    width: pixel(130),
                    renderCell: (it) => (
                      <StatusBadge status={it.isMember ? 'Anggota' : 'Non-Anggota'} />
                    ),
                  },
                  {
                    key: 'totalAdvances',
                    header: 'Total Kasbon EWA',
                    width: pixel(150),
                    renderCell: (it) => <Text type="body">{formatRp(it.totalAdvances ?? it.principalAmount ?? 0)}</Text>,
                  },
                  {
                    key: 'txCount',
                    header: 'Transaksi',
                    width: pixel(90),
                    renderCell: (it) => (
                      <Text type="body">{it.txCount ? `${it.txCount}x` : '1x'}</Text>
                    ),
                  },
                  {
                    key: 'totalFee',
                    header: 'Fee Layanan',
                    width: pixel(130),
                    renderCell: (it) => <Text type="body">{formatRp(it.totalFee ?? it.feeAmount ?? 0)}</Text>,
                  },
                  {
                    key: 'totalDeduction',
                    header: 'Total Potong Gaji',
                    width: pixel(160),
                    renderCell: (it) => (
                      <Text type="body" weight="bold">{formatRp(it.totalDeduction)}</Text>
                    ),
                  },
                ] as TableColumn<PayrollRecapItem & Record<string, unknown>>[]}
              />

              <HStack justify="end" gap={3} vAlign="center" wrap="wrap">
                {payrollRecap.isSettled || payrollRecap.isFullySettled ? (
                  <StatusBadge status="Lunas Payroll" label="✅ Periode Ini Sudah Lunas Payroll" />
                ) : (
                  <>
                    <HStack gap={2} vAlign="center">
                      <Text type="supporting" weight="medium">
                        Tanggal Transaksi:
                      </Text>
                      <input
                        type="date"
                        value={settleDate}
                        onChange={(e) => setSettleDate(e.target.value)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--color-border-primary)',
                          backgroundColor: 'var(--color-background-primary)',
                          color: 'var(--color-text-primary)',
                          fontSize: '13px',
                        }}
                      />
                    </HStack>
                    <Button
                      label={settleLoading ? 'Memproses...' : 'Bukukan Pelunasan Payroll Dari Perusahaan'}
                      variant="primary"
                      isDisabled={settleLoading || !settleDate}
                      onClick={handleSettlePayroll}
                    />
                  </>
                )}
              </HStack>
            </VStack>
          ) : (
            <Text type="supporting" color="secondary">
              Tidak ada tagihan penarikan EWA untuk periode {payrollMonth}.
            </Text>
          )}
        </VStack>
      </Card>

      <ConfirmDialog
        isOpen={confirmSettleOpen}
        title="Konfirmasi Pelunasan Payroll"
        message={
          payrollRecap
            ? `Konfirmasi pembukuan pelunasan payroll periode ${payrollMonth} sebesar ${formatRp(
                payrollRecap.totalDeduction
              )} dengan tanggal transaksi jurnal ${
                settleDate || getDefaultSettleDate(payrollMonth)
              }? Seluruh tagihan piutang EWA periode ini akan ditutup lunas.`
            : ''
        }
        confirmLabel="Bukukan Pelunasan"
        isLoading={settleLoading}
        onConfirm={confirmSettlePayroll}
        onCancel={() => setConfirmSettleOpen(false)}
      />
    </VStack>
  );
}
