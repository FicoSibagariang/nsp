'use client';

import { useState, useMemo, useCallback } from 'react';
import { VStack, HStack, StackItem } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { StatusBadge } from '../common/StatusBadge';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { useToast } from '@astryxdesign/core/Toast';
import { useApiQuery } from '../../hooks/useApiQuery';
import { api } from '../../services/api';
import { formatRp } from '../../utils/format';
import { getAuthenticatedFileUrl } from '../../utils/fileUrl';
import { Pagination } from '../Pagination';
import { DataStateView } from '../DataStateView';
import { useA11yDialog } from '../../hooks/useA11yDialog';
import { useAuth } from '../../hooks/useAuth';
import { useDemoMode } from '../../contexts/DemoModeContextDef';
import { maskName, maskNik } from '../../utils/privacyMask';
import {
  ApproveEarlySettlementRequestDialogContent,
  RejectEarlySettlementRequestDialogContent,
} from './VerifyEarlySettlementRequestDialog';
import type { EarlySettlementRequestRow, PaginatedResponse } from '@shared/types';
import { semanticColors } from '../../design/tokens';

interface EarlySettlementRequestsTabProps {
  onMutationSuccess?: () => void;
}

const statusOptions = [
  { value: 'Semua', label: 'Semua Status' },
  { value: 'Menunggu', label: 'Menunggu Verifikasi' },
  { value: 'Disetujui', label: 'Disetujui' },
  { value: 'Ditolak', label: 'Ditolak' },
];

export function EarlySettlementRequestsTab({
  onMutationSuccess,
}: EarlySettlementRequestsTabProps) {
  const toast = useToast();
  const dialog = useA11yDialog({ purpose: 'form', width: 600, maxHeight: '85vh' });
  const { hasPermission } = useAuth();
  const { isDemoMode } = useDemoMode();

  const [statusFilter, setStatusFilter] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [limit] = useState<number>(20);
  const [isMutating, setIsMutating] = useState(false);

  const queryUrl = useMemo(() => {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (statusFilter !== 'Semua') params.set('status', statusFilter);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    return `/api/v1/loans/early-settlement-requests?${params.toString()}`;
  }, [page, limit, statusFilter, searchQuery]);

  const {
    data: response,
    isLoading,
    error,
    refetch,
  } = useApiQuery<PaginatedResponse<EarlySettlementRequestRow>>(queryUrl);

  const handleOpenApprove = useCallback((item: EarlySettlementRequestRow) => {
    dialog.show(
      <ApproveEarlySettlementRequestDialogContent
        request={item}
        isLoading={isMutating}
        onClose={() => dialog.hide()}
        onConfirm={async (payload) => {
          setIsMutating(true);
          try {
            await api.post(`/api/v1/loans/early-settlement-requests/${item.id}/approve`, payload);
            toast({
              body: 'Pengajuan pelunasan dipercepat berhasil disetujui & dibukukan',
              type: 'info',
            });
            dialog.hide();
            refetch();
            onMutationSuccess?.();
          } catch (err: any) {
            toast({
              body: err?.message || 'Gagal menyetujui pengajuan pelunasan dipercepat',
              type: 'error',
            });
          } finally {
            setIsMutating(false);
          }
        }}
      />
    );
  }, [dialog, isMutating, onMutationSuccess, refetch, toast]);

  const handleOpenReject = useCallback((item: EarlySettlementRequestRow) => {
    dialog.show(
      <RejectEarlySettlementRequestDialogContent
        request={item}
        isLoading={isMutating}
        onClose={() => dialog.hide()}
        onConfirm={async (rejectionReason) => {
          setIsMutating(true);
          try {
            await api.post(`/api/v1/loans/early-settlement-requests/${item.id}/reject`, {
              rejectionReason,
            });
            toast({ body: 'Pengajuan pelunasan dipercepat ditolak', type: 'info' });
            dialog.hide();
            refetch();
            onMutationSuccess?.();
          } catch (err: any) {
            toast({
              body: err?.message || 'Gagal menolak pengajuan pelunasan dipercepat',
              type: 'error',
            });
          } finally {
            setIsMutating(false);
          }
        }}
      />
    );
  }, [dialog, isMutating, onMutationSuccess, refetch, toast]);

  const columns: TableColumn<EarlySettlementRequestRow>[] = useMemo(() => {
    const cols: TableColumn<EarlySettlementRequestRow>[] = [
      {
        key: 'transferDate',
        header: 'Tgl Transfer',
        width: pixel(120),
        renderCell: (item) => <Text type="body">{item.transferDate || '-'}</Text>,
      },
      {
        key: 'memberName',
        header: 'Anggota',
        width: proportional(2),
        renderCell: (item) => {
          const displayName = isDemoMode
            ? maskName(item.memberId || item.memberName, item.memberName)
            : item.memberName || 'Anggota Koperasi';
          const displayNik = isDemoMode
            ? maskNik(item.memberId || item.memberName, item.memberNik)
            : item.memberNik;
          return (
            <VStack gap={0}>
              <Text type="body" weight="semibold">{displayName}</Text>
              {item.memberNik && (
                <Text type="supporting" color="secondary" size="sm">
                  NIK: {displayNik}
                </Text>
              )}
              {item.loanPurpose && (
                <Text type="supporting" color="secondary" size="sm">
                  {item.loanPurpose}
                </Text>
              )}
            </VStack>
          );
        },
      },
      {
        key: 'quotedAmount',
        header: 'Nominal Quote',
        width: pixel(170),
        renderCell: (item) => (
          <VStack gap={0}>
            <Text type="body" weight="bold">{formatRp(item.quotedAmount)}</Text>
            <Text type="supporting" size="sm" style={{ color: semanticColors.textSuccess }}>
              Hemat bunga: {formatRp(item.waivedInterestAmount)}
            </Text>
          </VStack>
        ),
      },
      {
        key: 'proof',
        header: 'Pengirim & Bukti',
        width: proportional(2),
        renderCell: (item) => (
          <VStack gap={0}>
            <Text type="body">
              {item.senderBank || '-'} {item.senderAccount ? `(${item.senderAccount})` : ''}
            </Text>
            {item.senderName && (
              <Text type="supporting" color="secondary" size="sm">
                a.n. {item.senderName}
              </Text>
            )}
            {item.proofUrl && (
              <a
                href={getAuthenticatedFileUrl(item.proofUrl)}
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--color-primary-600)', fontSize: 12, fontWeight: 600 }}
              >
                {item.proofName || 'Lihat Bukti Transfer'} ↗
              </a>
            )}
          </VStack>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        width: pixel(120),
        renderCell: (item) => (
          <VStack gap={1}>
            <StatusBadge status={item.status} />
            {item.status === 'Ditolak' && item.rejectionReason && (
              <Text type="supporting" size="sm" style={{ color: 'var(--color-text-error)' }}>
                {item.rejectionReason}
              </Text>
            )}
          </VStack>
        ),
      },
    ];

    if (hasPermission('create:payments')) {
      cols.push({
        key: 'actions',
        header: 'Aksi',
        width: pixel(180),
        renderCell: (item) =>
          item.status === 'Menunggu' ? (
            <HStack gap={2}>
              <Button
                label="Verifikasi"
                size="sm"
                variant="primary"
                onClick={() => handleOpenApprove(item)}
              />
              <Button
                label="Tolak"
                size="sm"
                variant="destructive"
                onClick={() => handleOpenReject(item)}
              />
            </HStack>
          ) : (
            <Text type="supporting" color="secondary">—</Text>
          ),
      });
    }

    return cols;
  }, [handleOpenApprove, handleOpenReject, hasPermission, isDemoMode]);

  const rows = response?.data || [];

  return (
    <>
      <VStack gap={4}>
        <HStack gap={3} vAlign="center" style={{ width: '100%' }}>
          <StackItem size="fill">
            <TextInput
              label="Cari Pengajuan"
              isLabelHidden
              placeholder="Cari nama anggota, NIK, atau keperluan pinjaman..."
              value={searchQuery}
              onChange={(val) => {
                setSearchQuery(val);
                setPage(1);
              }}
              hasClear
            />
          </StackItem>
          <StackItem style={{ width: '220px' }}>
            <Selector
              label="Filter Status"
              isLabelHidden
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              options={statusOptions}
            />
          </StackItem>
        </HStack>

        <DataStateView
          isLoading={isLoading}
          error={error}
          onRetry={refetch}
          errorTitle="Gagal Memuat Antrean Pelunasan Dipercepat"
        >
          <VStack gap={4}>
            <Table<EarlySettlementRequestRow>
              data={rows}
              columns={columns}
              idKey="id"
              density="balanced"
              dividers="rows"
              hasHover
            />
            <Pagination
              page={response?.page || 1}
              limit={response?.limit || limit}
              total={response?.total || 0}
              onPageChange={setPage}
            />
          </VStack>
        </DataStateView>
      </VStack>
      {dialog.element}
    </>
  );
}
