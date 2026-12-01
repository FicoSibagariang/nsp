import React, { useState, useEffect } from 'react';
import { VStack, HStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { apiFetch } from '../../../config';
import { formatAmountInput, parseAmountInput } from '../../../utils/format';
import { maskName, maskNip, maskEmail } from '../../../utils/privacyMask';
import type { CompanyEmployee } from '../types';
import { semanticColors } from '../../../design/tokens';

interface PromoteEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees: CompanyEmployee[];
  isDemoMode: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 6,
  border: '1px solid var(--color-border-primary)',
  backgroundColor: 'var(--color-background-primary)',
  color: 'var(--color-text-primary)',
  fontFamily: 'inherit',
  fontSize: 13,
  width: '100%',
  boxSizing: 'border-box',
};

export function PromoteEmployeeModal({
  isOpen,
  onClose,
  employees,
  isDemoMode,
  onSuccess,
  onError,
}: PromoteEmployeeModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [joinDate, setJoinDate] = useState(today);
  const [simpananPokok, setSimpananPokok] = useState('0');
  const [simpananWajib, setSimpananWajib] = useState('0');
  const [simpananSukarela, setSimpananSukarela] = useState('0');
  const [nikOverrides, setNikOverrides] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setJoinDate(new Date().toISOString().slice(0, 10));
      setSimpananPokok('0');
      setSimpananWajib('0');
      setSimpananSukarela('0');
      const initialNiks: Record<string, string> = {};
      for (const emp of employees) {
        if (emp.nik) initialNiks[emp.id] = emp.nik;
      }
      setNikOverrides(initialNiks);
    }
  }, [isOpen, employees]);

  if (!isOpen || employees.length === 0) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate any entered NIK overrides (if non-empty, must be 16 digits)
    for (const emp of employees) {
      const val = (nikOverrides[emp.id] ?? emp.nik ?? '').trim();
      if (val && !/^\d{16}$/.test(val)) {
        onError(`NIK untuk ${emp.name} harus 16 digit angka.`);
        return;
      }
    }

    setLoading(true);
    try {
      const payload = {
        items: employees.map((emp) => {
          const override = (nikOverrides[emp.id] ?? '').trim();
          return {
            employeeId: String(emp.id),
            nik: override || emp.nik || null,
          };
        }),
        joinDate,
        simpananPokok: parseAmountInput(simpananPokok),
        simpananWajib: parseAmountInput(simpananWajib),
        simpananSukarela: parseAmountInput(simpananSukarela),
        reactivatePassive: true,
      };

      const res = await apiFetch('/api/v1/ewa/employees/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (res.ok && json.success) {
        onSuccess(json.message || 'Karyawan berhasil dipromosikan menjadi Anggota Koperasi');
        onClose();
      } else {
        onError(json.message || 'Gagal mempromosikan karyawan');
      }
    } catch (err: any) {
      onError(err?.message || 'Terjadi kesalahan jaringan saat mempromosikan karyawan');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Promosikan Karyawan menjadi Anggota Koperasi"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: semanticColors.overlayBackdrop,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px',
      }}
    >
      <Card style={{ width: 580, maxWidth: '95%', maxHeight: '90vh', overflowY: 'auto', padding: 24 }}>
        <form onSubmit={handleConfirm}>
          <VStack gap={4}>
            <VStack gap={1}>
              <Heading level={4}>
                Promosikan menjadi Anggota Koperasi ({employees.length} Karyawan)
              </Heading>
              <Text type="supporting" color="secondary">
                Karyawan terpilih akan didaftarkan sebagai Anggota Aktif, diaktifkan akses Portal Anggota, dan disinkronkan tarif EWA anggotanya.
              </Text>
            </VStack>

            {/* Daftar Karyawan Terpilih */}
            <VStack
              gap={2}
              style={{
                maxHeight: 220,
                overflowY: 'auto',
                padding: 12,
                borderRadius: 8,
                border: '1px solid var(--color-border-primary)',
                backgroundColor: 'var(--color-background-secondary)',
              }}
            >
              {employees.map((emp) => {
                const displayName = isDemoMode ? maskName(emp.id, emp.name) : emp.name;
                const displayNip = isDemoMode ? maskNip(emp.id, emp.nip) : emp.nip;
                const displayEmail = isDemoMode ? maskEmail(emp.id, emp.email) : emp.email;
                const needsNik = !emp.nik || !/^\d{16}$/.test(emp.nik);
                const endStr = emp.contractEndDate ? String(emp.contractEndDate).slice(0, 10) : null;
                const isContractExpired = Boolean(endStr && today > endStr);

                return (
                  <VStack
                    key={emp.id}
                    gap={2}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      backgroundColor: 'var(--color-background-primary)',
                      border: '1px solid var(--color-border-primary)',
                    }}
                  >
                    <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                      <VStack gap={0}>
                        <Text type="body" weight="semibold">{displayName}</Text>
                        <Text type="supporting" color="secondary" size="sm">
                          NIP: {displayNip} {displayEmail ? `• ${displayEmail}` : ''}
                        </Text>
                      </VStack>
                      {isContractExpired && (
                        <Badge variant="warning" label={`Kontrak Berakhir (${endStr})`} />
                      )}
                    </HStack>

                    {needsNik && (
                      <VStack gap={1}>
                        <Text type="supporting" size="sm" color="secondary">
                          Lengkapi NIK 16 digit (Opsional):
                        </Text>
                        <input
                          type="text"
                          maxLength={16}
                          placeholder="Masukkan 16 digit NIK..."
                          value={nikOverrides[emp.id] ?? ''}
                          onChange={(e) =>
                            setNikOverrides((prev) => ({
                              ...prev,
                              [emp.id]: e.target.value.replace(/\D/g, ''),
                            }))
                          }
                          style={inputStyle}
                        />
                      </VStack>
                    )}
                  </VStack>
                );
              })}
            </VStack>

            {/* Tanggal Bergabung */}
            <VStack gap={1}>
              <Text type="supporting" weight="semibold">Tanggal Bergabung</Text>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                style={inputStyle}
                required
              />
            </VStack>

            {/* Simpanan Awal Opsional */}
            <VStack gap={2}>
              <Text type="supporting" weight="semibold">Simpanan Awal (Opsional)</Text>
              <HStack gap={3} wrap="wrap">
                <div style={{ flex: 1, minWidth: 140 }}>
                  <TextInput
                    label="Simpanan Pokok (Rp)"
                    value={simpananPokok}
                    onChange={(raw) => setSimpananPokok(formatAmountInput(String(raw)) || '0')}
                    isDisabled={loading}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <TextInput
                    label="Simpanan Wajib (Rp)"
                    value={simpananWajib}
                    onChange={(raw) => setSimpananWajib(formatAmountInput(String(raw)) || '0')}
                    isDisabled={loading}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <TextInput
                    label="Simpanan Sukarela (Rp)"
                    value={simpananSukarela}
                    onChange={(raw) => setSimpananSukarela(formatAmountInput(String(raw)) || '0')}
                    isDisabled={loading}
                  />
                </div>
              </HStack>
              <Text type="supporting" color="secondary" size="sm">
                Catatan: Nominal &gt; Rp 0 akan otomatis membuat transaksi setoran awal dan jurnal kas koperasi.
              </Text>
            </VStack>

            <HStack gap={2} justify="end" style={{ width: '100%', marginTop: 8 }}>
              <Button
                type="button"
                label="Batal"
                variant="secondary"
                onClick={onClose}
                isDisabled={loading}
              />
              <Button
                type="submit"
                label={loading ? 'Memproses...' : 'Konfirmasi Promosi Anggota'}
                variant="primary"
                isDisabled={loading}
              />
            </HStack>
          </VStack>
        </form>
      </Card>
    </div>
  );
}
