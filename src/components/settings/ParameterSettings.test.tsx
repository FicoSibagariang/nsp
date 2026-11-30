import { describe, it, expect, mock, afterEach } from 'bun:test';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ParameterSettings } from './ParameterSettings';

describe('ParameterSettings Component', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders all interest and penalty fields including early settlement penalty', () => {
    const onSave = mock(() => {});
    const onBungaPinjamanChange = mock(() => {});
    const onBungaSimpananChange = mock(() => {});
    const onDendaChange = mock(() => {});
    const onEarlySettlementPenaltyPctChange = mock(() => {});

    render(
      <ParameterSettings
        bungaPinjaman="1.5"
        bungaSimpanan="4.0"
        denda="0.5"
        earlySettlementPenaltyPct="2.5"
        canUpdate={true}
        onBungaPinjamanChange={onBungaPinjamanChange}
        onBungaSimpananChange={onBungaSimpananChange}
        onDendaChange={onDendaChange}
        onEarlySettlementPenaltyPctChange={onEarlySettlementPenaltyPctChange}
        onSave={onSave}
      />
    );

    expect(screen.getByText('Parameter Bunga & Penalti')).toBeTruthy();
    expect(screen.getByLabelText('Bunga Pinjaman (% per Tahun)')).toBeTruthy();
    expect(screen.getByLabelText('Bunga Simpanan (%)')).toBeTruthy();
    expect(screen.getByLabelText('Denda Keterlambatan (%)')).toBeTruthy();
    expect(screen.getByLabelText('Penalti Pelunasan Dipercepat (%)')).toBeTruthy();

    const penaltyInput = screen.getByLabelText('Penalti Pelunasan Dipercepat (%)') as HTMLInputElement;
    expect(penaltyInput.value).toBe('2.5');

    fireEvent.change(penaltyInput, { target: { value: '3.0' } });
    expect(onEarlySettlementPenaltyPctChange).toHaveBeenCalledWith('3.0');

    const saveBtn = screen.getByRole('button', { name: 'Simpan Parameter' });
    fireEvent.click(saveBtn);
    expect(onSave).toHaveBeenCalled();
  });

  it('disables inputs when canUpdate is false', () => {
    render(
      <ParameterSettings
        bungaPinjaman="1.5"
        bungaSimpanan="4.0"
        denda="0.5"
        earlySettlementPenaltyPct="0"
        canUpdate={false}
        onBungaPinjamanChange={() => {}}
        onBungaSimpananChange={() => {}}
        onDendaChange={() => {}}
        onSave={() => {}}
      />
    );

    const penaltyInput = screen.getByLabelText('Penalti Pelunasan Dipercepat (%)') as HTMLInputElement;
    expect(penaltyInput.hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Simpan Parameter' })).toBeNull();
  });
});
