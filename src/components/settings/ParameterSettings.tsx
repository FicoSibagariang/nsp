'use client';

import { VStack, HStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { Grid } from '@astryxdesign/core/Grid';

interface ParameterSettingsProps {
  bungaPinjaman: string;
  bungaSimpanan: string;
  denda: string;
  earlySettlementPenaltyPct?: string;
  canUpdate: boolean;
  onBungaPinjamanChange: (v: string) => void;
  onBungaSimpananChange: (v: string) => void;
  onDendaChange: (v: string) => void;
  onEarlySettlementPenaltyPctChange?: (v: string) => void;
  onSave: () => void;
}

/**
 * Interest rate parameters: loan rate, savings rate, late penalty, and early settlement penalty.
 * Controlled component — all state lives in parent (Settings.tsx).
 */
export function ParameterSettings({
  bungaPinjaman,
  bungaSimpanan,
  denda,
  earlySettlementPenaltyPct = '0',
  canUpdate,
  onBungaPinjamanChange,
  onBungaSimpananChange,
  onDendaChange,
  onEarlySettlementPenaltyPctChange,
  onSave,
}: ParameterSettingsProps) {
  const normalizeChange = (cb?: (v: string) => void) => (val: any) => {
    if (!cb) return;
    const str = typeof val === 'string' ? val : val?.target?.value ?? String(val ?? '');
    cb(str);
  };

  return (
    <Grid columns={{ minWidth: 320 }} gap={10}>
      <VStack gap={1}>
        <Heading level={3}>Parameter Bunga & Penalti</Heading>
        <Text type="supporting" color="secondary">
          Atur besaran persentase bunga untuk pinjaman, simpanan, denda keterlambatan, dan penalti pelunasan dipercepat.
        </Text>
      </VStack>
      <VStack gap={4}>
        <Grid columns={{ minWidth: 200 }} gap={4}>
          <TextInput
            label="Bunga Pinjaman (% per Tahun)"
            value={bungaPinjaman}
            onChange={normalizeChange(onBungaPinjamanChange)}
            isDisabled={!canUpdate}
          />
          <TextInput
            label="Bunga Simpanan (%)"
            value={bungaSimpanan}
            onChange={normalizeChange(onBungaSimpananChange)}
            isDisabled={!canUpdate}
          />
          <TextInput
            label="Denda Keterlambatan (%)"
            value={denda}
            onChange={normalizeChange(onDendaChange)}
            isDisabled={!canUpdate}
          />
          <TextInput
            label="Penalti Pelunasan Dipercepat (%)"
            value={earlySettlementPenaltyPct}
            onChange={normalizeChange(onEarlySettlementPenaltyPctChange)}
            isDisabled={!canUpdate}
          />
        </Grid>
        {canUpdate && (
          <HStack>
            <Button label="Simpan Parameter" variant="primary" onClick={onSave} />
          </HStack>
        )}
      </VStack>
    </Grid>
  );
}
