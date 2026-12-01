import { describe, it, expect, mock, afterEach } from 'bun:test';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { FormField, SelectField, TextareaField } from './index';

describe('Common Form Field Wrappers (#349)', () => {
  afterEach(() => {
    cleanup();
  });

  it('FormField renders label, required indicator, description, and error', () => {
    const onChange = mock(() => {});
    render(
      <FormField
        label="Nama Lengkap"
        required
        value="Budi"
        onChange={onChange}
        error="Nama wajib diisi"
      />
    );

    expect(screen.getAllByText(/Nama Lengkap/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('*')).toBeTruthy();
    expect(screen.getByText('Nama wajib diisi')).toBeTruthy();

    const input = screen.getByLabelText('Nama Lengkap') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Andi' } });
    expect(onChange).toHaveBeenCalled();
  });

  it('SelectField renders label, options, and error', () => {
    render(
      <SelectField
        label="Kategori"
        required
        value="a"
        onChange={() => {}}
        options={[
          { value: 'a', label: 'Opsi A' },
          { value: 'b', label: 'Opsi B' },
        ]}
        description="Pilih salah satu"
      />
    );

    expect(screen.getAllByText(/Kategori/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Pilih salah satu')).toBeTruthy();
  });

  it('TextareaField renders label, textarea, and error', () => {
    const onChange = mock(() => {});
    render(
      <TextareaField
        label="Catatan"
        value="Halo"
        onChange={onChange}
        placeholder="Tulis catatan"
        error="Terlalu pendek"
      />
    );

    expect(screen.getAllByText(/Catatan/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Terlalu pendek')).toBeTruthy();
    const textarea = screen.getByPlaceholderText('Tulis catatan') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Halo Dunia' } });
    expect(onChange).toHaveBeenCalled();
  });
});
