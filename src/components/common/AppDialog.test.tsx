import { describe, it, expect, mock, afterEach } from 'bun:test';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AppDialog } from './AppDialog';

describe('AppDialog', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders accessible dialog semantics and children when open', () => {
    render(
      <AppDialog ariaLabel="Dialog Uji">
        <button type="button">Aksi Utama</button>
      </AppDialog>
    );

    const dialog = screen.getByRole('dialog', { name: 'Dialog Uji' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('Aksi Utama')).toBeTruthy();
  });

  it('renders nothing when isOpen is false', () => {
    render(
      <AppDialog isOpen={false} ariaLabel="Dialog Tertutup">
        <div>Konten</div>
      </AppDialog>
    );

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('invokes onClose when Escape is pressed', () => {
    const onClose = mock(() => {});
    render(
      <AppDialog onClose={onClose} ariaLabel="Dialog Escape">
        <button type="button">Tutup</button>
      </AppDialog>
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on backdrop click only when closeOnBackdropClick is enabled or variant is lightbox', () => {
    const onCloseDialog = mock(() => {});
    render(
      <AppDialog onClose={onCloseDialog} ariaLabel="Dialog Standar">
        <button type="button">Konten</button>
      </AppDialog>
    );
    fireEvent.click(screen.getByRole('dialog', { name: 'Dialog Standar' }));
    expect(onCloseDialog).toHaveBeenCalledTimes(0);

    cleanup();

    const onCloseLightbox = mock(() => {});
    render(
      <AppDialog variant="lightbox" onClose={onCloseLightbox} ariaLabel="Pratinjau Gambar">
        <button type="button">Tutup</button>
      </AppDialog>
    );
    fireEvent.click(screen.getByRole('dialog', { name: 'Pratinjau Gambar' }));
    expect(onCloseLightbox).toHaveBeenCalledTimes(1);
  });
});
