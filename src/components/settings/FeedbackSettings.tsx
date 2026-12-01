import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowPathIcon,
  ArrowsPointingOutIcon,
  TrashIcon,
  XMarkIcon,
  EyeIcon,
} from '@heroicons/react/24/outline';
import { api } from '../../services/api';
import { useToast } from '@astryxdesign/core/Toast';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { Text, Heading } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { AppDialog, FormLabel, SelectField, TextareaField } from '../common';

export interface FeedbackItem {
  id: string;
  type: 'bug' | 'feature' | 'general';
  title: string | null;
  description: string;
  screenshot_url: string | null;
  page_url: string | null;
  user_agent: string | null;
  screen_resolution: string | null;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  status: 'open' | 'in_review' | 'resolved' | 'closed';
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeedbackStats {
  total: number;
  statusCounts: {
    open: number;
    in_review: number;
    resolved: number;
    closed: number;
  };
  typeCounts: {
    bug: number;
    feature: number;
    general: number;
  };
}

export interface FeedbackSettingsProps {
  hideHeader?: boolean;
}

export const FeedbackSettings: React.FC<FeedbackSettingsProps> = ({ hideHeader = false }) => {
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [stats, setStats] = useState<FeedbackStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected item for detail / status update dialog
  const [selectedItem, setSelectedItem] = useState<FeedbackItem | null>(null);
  const [editStatus, setEditStatus] = useState<string>('open');
  const [adminNotes, setAdminNotes] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);

  // Fullscreen image preview lightbox
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const toast = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // Build query string
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.append('type', typeFilter);
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      params.append('limit', '100');

      const [listRes, statsRes] = await Promise.all([
        api.get<{ feedbacks: FeedbackItem[]; total: number }>(`/api/feedbacks?${params.toString()}`),
        api.get<FeedbackStats>('/api/feedbacks/stats'),
      ]);

      setFeedbacks(listRes.feedbacks || []);
      setStats(statsRes || null);
    } catch (err: any) {
      console.error('Error loading feedbacks:', err);
      toast({ body: err?.message || 'Gagal memuat data masukan', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, searchQuery, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenDetail = (item: FeedbackItem) => {
    setSelectedItem(item);
    setEditStatus(item.status);
    setAdminNotes(item.admin_notes || '');
  };

  const handleSaveStatus = async () => {
    if (!selectedItem) return;
    setIsUpdating(true);
    try {
      await api.put(`/api/feedbacks/${selectedItem.id}/status`, {
        status: editStatus,
        adminNotes: adminNotes.trim() || undefined,
      });

      toast({ body: 'Status masukan berhasil diperbarui', type: 'info' });
      setSelectedItem(null);
      loadData();
    } catch (err: any) {
      console.error('Error updating feedback status:', err);
      toast({ body: err?.message || 'Gagal memperbarui status', type: 'error' });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (item: FeedbackItem) => {
    if (!window.confirm('Yakin ingin menghapus laporan masukan ini?')) return;
    try {
      await api.delete(`/api/feedbacks/${item.id}`);
      toast({ body: 'Laporan berhasil dihapus', type: 'info' });
      if (selectedItem?.id === item.id) {
        setSelectedItem(null);
      }
      loadData();
    } catch (err: any) {
      console.error('Error deleting feedback:', err);
      toast({ body: err?.message || 'Gagal menghapus laporan', type: 'error' });
    }
  };

  const getTypeBadge = (type: string) => <StatusBadge status={type} />;

  const getStatusBadge = (status: string) => <StatusBadge status={status} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Description */}
      {!hideHeader && (
        <VStack gap={1}>
          <Heading level={3}>
            Laporan Masukan, Bug & Usulan Fitur
          </Heading>
          <Text type="supporting" color="secondary">
            Kelola seluruh feedback dan kendala yang dilaporkan oleh anggota koperasi dan pengguna sistem lengkap dengan tangkapan layar.
          </Text>
        </VStack>
      )}

      {/* Stats Summary Cards */}
      {stats && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              border: '1px solid var(--color-border-primary)',
              backgroundColor: 'var(--color-background-primary)',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
              Total Laporan
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '4px' }}>
              {stats.total}
            </div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              border: '1px solid var(--color-border-primary)',
              backgroundColor: 'var(--color-background-primary)',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--color-warning-500)' }}>
              Menunggu / Open
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '4px', color: 'var(--color-warning-500)' }}>
              {stats.statusCounts.open}
            </div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              border: '1px solid var(--color-border-primary)',
              backgroundColor: 'var(--color-background-primary)',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--color-critical-500)' }}>
              Kendala (Bug)
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '4px', color: 'var(--color-critical-500)' }}>
              {stats.typeCounts.bug}
            </div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              border: '1px solid var(--color-border-primary)',
              backgroundColor: 'var(--color-background-primary)',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--color-primary-500)' }}>
              Usulan Fitur
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '4px', color: 'var(--color-primary-500)' }}>
              {stats.typeCounts.feature}
            </div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              border: '1px solid var(--color-border-primary)',
              backgroundColor: 'var(--color-background-primary)',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--color-success-500)' }}>
              Terselesaikan
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '4px', color: 'var(--color-success-500)' }}>
              {stats.statusCounts.resolved}
            </div>
          </div>
        </div>
      )}

      {/* Filters & Actions Bar */}
      <HStack
        gap={3}
        vAlign="end"
        wrap="wrap"
        style={{
          padding: '12px 16px',
          borderRadius: '12px',
          backgroundColor: 'var(--color-background-secondary)',
          border: '1px solid var(--color-border-primary)',
        }}
      >
        <div style={{ minWidth: '170px' }}>
          <Selector
            label="Tipe"
            size="sm"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: 'all', label: 'Semua Tipe' },
              { value: 'bug', label: 'Bug / Kendala' },
              { value: 'feature', label: 'Usulan Fitur' },
              { value: 'general', label: 'Masukan Umum' },
            ]}
          />
        </div>

        <div style={{ minWidth: '170px' }}>
          <Selector
            label="Status"
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: 'Semua Status' },
              { value: 'open', label: 'Baru (Open)' },
              { value: 'in_review', label: 'Ditinjau' },
              { value: 'resolved', label: 'Selesai' },
              { value: 'closed', label: 'Ditutup' },
            ]}
          />
        </div>

        <div style={{ flex: 1, minWidth: '200px' }}>
          <TextInput
            label="Cari masukan"
            isLabelHidden
            size="sm"
            placeholder="Cari judul, deskripsi, pelapor..."
            value={searchQuery}
            onChange={setSearchQuery}
            hasClear
          />
        </div>

        <Button
          label="Segarkan"
          variant="secondary"
          onClick={loadData}
          isDisabled={loading}
        >
          <HStack gap={1} vAlign="center">
            <ArrowPathIcon
              style={{
                width: '16px',
                height: '16px',
                animation: loading ? 'spin 1s linear infinite' : 'none',
              }}
            />
            <span>Segarkan</span>
          </HStack>
        </Button>
      </HStack>

      {/* Feedbacks List Table */}
      <div
        style={{
          border: '1px solid var(--color-border-primary)',
          borderRadius: '12px',
          overflow: 'hidden',
          backgroundColor: 'var(--color-background-primary)',
        }}
      >
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
            Memuat data masukan...
          </div>
        ) : feedbacks.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
            Tidak ada laporan masukan yang sesuai dengan filter.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr
                  style={{
                    backgroundColor: 'var(--color-background-secondary)',
                    borderBottom: '1px solid var(--color-border-primary)',
                    color: 'var(--color-text-secondary)',
                    fontSize: '0.8rem',
                  }}
                >
                  <th style={{ padding: '12px 16px' }}>Kategori & Tanggal</th>
                  <th style={{ padding: '12px 16px' }}>Judul & Masukan</th>
                  <th style={{ padding: '12px 16px' }}>Pelapor</th>
                  <th style={{ padding: '12px 16px' }}>Tangkapan Layar</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {feedbacks.map((item) => (
                  <tr
                    key={item.id}
                    style={{
                      borderBottom: '1px solid var(--color-border-primary)',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    <td style={{ padding: '12px 16px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div>{getTypeBadge(item.type)}</div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                          {new Date(item.created_at).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'top', maxWidth: '300px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '4px' }}>
                        {item.title || '(Tanpa Judul)'}
                      </div>
                      <div
                        style={{
                          fontSize: '0.8rem',
                          color: 'var(--color-text-secondary)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {item.description}
                      </div>
                      {item.page_url && (
                        <div
                          style={{
                            marginTop: '4px',
                            fontSize: '0.75rem',
                            color: 'var(--color-primary-500)',
                          }}
                        >
                          Halaman: {item.page_url}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 500 }}>{item.user_name || 'Anonim'}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                        {item.user_email || item.user_role || 'Pengguna'}
                      </div>
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      {item.screenshot_url ? (
                        <div
                          onClick={() => setPreviewImage(item.screenshot_url)}
                          style={{
                            cursor: 'pointer',
                            position: 'relative',
                            width: '64px',
                            height: '40px',
                            borderRadius: '6px',
                            overflow: 'hidden',
                            border: '1px solid var(--color-border-primary)',
                          }}
                        >
                          <img
                            src={item.screenshot_url}
                            alt="Screenshot"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                          Tidak ada
                        </span>
                      )}
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'top' }}>
                      {getStatusBadge(item.status)}
                    </td>

                    <td style={{ padding: '12px 16px', verticalAlign: 'top', textAlign: 'right' }}>
                      <HStack gap={1} hAlign="end">
                        <Button
                          label="Detail"
                          size="sm"
                          variant="secondary"
                          onClick={() => handleOpenDetail(item)}
                        >
                          <HStack gap={1} vAlign="center">
                            <EyeIcon width={14} />
                            <span>Detail</span>
                          </HStack>
                        </Button>

                        <IconButton
                          icon={<Icon icon={TrashIcon} />}
                          label="Hapus masukan"
                          tooltip="Hapus masukan"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(item)}
                        />
                      </HStack>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail and Status Update Modal */}
      {selectedItem && (
        <AppDialog
          onClose={() => setSelectedItem(null)}
          closeOnEscape={!previewImage}
          ariaLabel="Detail dan Pembaruan Status Feedback"
          layer="elevated"
          blurBackdrop
        >
          <div
            style={{
              width: '100%',
              maxWidth: '650px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: 'var(--color-background-primary)',
              color: 'var(--color-text-primary)',
              borderRadius: '16px',
              boxShadow: 'var(--shadow-modal)',
              border: '1px solid var(--color-border-primary)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderBottom: '1px solid var(--color-border-primary)',
              }}
            >
              <HStack vAlign="center" gap={2}>
                {getTypeBadge(selectedItem.type)}
                <Heading level={3} style={{ margin: 0 }}>
                  {selectedItem.title || 'Detail Masukan'}
                </Heading>
              </HStack>
              <IconButton
                icon={<Icon icon={XMarkIcon} />}
                label="Tutup Modal"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedItem(null)}
              />
            </div>

            {/* Modal Body */}
            <div
              style={{
                padding: '20px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {/* Reporter Info */}
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-background-secondary)',
                  fontSize: '0.85rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '8px',
                }}
              >
                <div>
                  <strong>Pelapor:</strong> {selectedItem.user_name || 'Anonim'} ({selectedItem.user_role || 'Pengguna'})
                </div>
                <div>
                  <strong>Email:</strong> {selectedItem.user_email || '-'}
                </div>
                <div>
                  <strong>Waktu:</strong>{' '}
                  {new Date(selectedItem.created_at).toLocaleString('id-ID')}
                </div>
                <div>
                  <strong>Halaman:</strong> {selectedItem.page_url || '-'}
                </div>
              </div>

              {/* Description */}
              <VStack gap={1}>
                <FormLabel>Deskripsi Lengkap</FormLabel>
                <div
                  style={{
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid var(--color-border-primary)',
                    backgroundColor: 'var(--color-background-subtle)',
                    fontSize: '0.9rem',
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {selectedItem.description}
                </div>
              </VStack>

              {/* Screenshot Preview */}
              {selectedItem.screenshot_url && (
                <VStack gap={1}>
                  <HStack hAlign="between" vAlign="center" style={{ width: '100%' }}>
                    <FormLabel>Tangkapan Layar</FormLabel>
                    <Button
                      label="Perbesar Layar Penuh"
                      icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />}
                      variant="ghost"
                      size="sm"
                      onClick={() => setPreviewImage(selectedItem.screenshot_url)}
                    />
                  </HStack>
                  <div
                    onClick={() => setPreviewImage(selectedItem.screenshot_url)}
                    style={{
                      cursor: 'pointer',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      border: '1px solid var(--color-border-primary)',
                      maxHeight: '220px',
                      backgroundColor: 'var(--color-surface-media)',
                    }}
                  >
                    <img
                      src={selectedItem.screenshot_url}
                      alt="Tangkapan Layar"
                      style={{
                        width: '100%',
                        height: '100%',
                        maxHeight: '220px',
                        objectFit: 'contain',
                        display: 'block',
                      }}
                    />
                  </div>
                </VStack>
              )}

              {/* Technical Environment Info */}
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--color-border-primary)',
                  fontSize: '0.75rem',
                  color: 'var(--color-text-secondary)',
                  lineHeight: 1.5,
                }}
              >
                <div><strong>Resolusi Layar:</strong> {selectedItem.screen_resolution || '-'}</div>
                <div style={{ wordBreak: 'break-all' }}><strong>User Agent:</strong> {selectedItem.user_agent || '-'}</div>
              </div>

              {/* Status and Admin Notes Form */}
              <VStack
                gap={3}
                style={{
                  borderTop: '1px solid var(--color-border-primary)',
                  paddingTop: '14px',
                }}
              >
                <SelectField
                  label="Ubah Status"
                  value={editStatus}
                  onChange={setEditStatus}
                  options={[
                    { value: 'open', label: 'Baru (Open)' },
                    { value: 'in_review', label: 'Sedang Ditinjau (In Review)' },
                    { value: 'resolved', label: 'Selesai (Resolved)' },
                    { value: 'closed', label: 'Ditutup (Closed)' },
                  ]}
                />

                <TextareaField
                  label="Catatan Admin / Tindak Lanjut"
                  rows={3}
                  placeholder="Tuliskan catatan perbaikan, rilis terkait, atau verifikasi..."
                  value={adminNotes}
                  onChange={setAdminNotes}
                />
              </VStack>
            </div>

            {/* Footer Actions */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                padding: '16px 20px',
                borderTop: '1px solid var(--color-border-primary)',
              }}
            >
              <Button
                variant="secondary"
                onClick={() => setSelectedItem(null)}
                label="Tutup"
              />

              <Button
                variant="primary"
                onClick={handleSaveStatus}
                isLoading={isUpdating}
                label="Simpan Perubahan"
              />
            </div>
          </div>
        </AppDialog>
      )}

      {/* Lightbox for Fullscreen Image Preview */}
      {previewImage && (
        <AppDialog
          variant="lightbox"
          onClose={() => setPreviewImage(null)}
          ariaLabel="Pratinjau Gambar Lampiran"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              borderRadius: '12px',
              overflow: 'hidden',
              boxShadow: 'var(--shadow-lightbox)',
              backgroundColor: 'var(--color-surface-media)',
            }}
          >
            <div style={{ position: 'absolute', top: '12px', right: '12px', zIndex: 2 }}>
              <IconButton
                icon={<Icon icon={XMarkIcon} />}
                label="Tutup pratinjau"
                variant="secondary"
                size="sm"
                onClick={() => setPreviewImage(null)}
              />
            </div>
            <img
              src={previewImage}
              alt="Pratinjau Layar Penuh"
              style={{
                display: 'block',
                maxWidth: '90vw',
                maxHeight: '90vh',
                objectFit: 'contain',
              }}
            />
          </div>
        </AppDialog>
      )}
    </div>
  );
};

export default FeedbackSettings;
