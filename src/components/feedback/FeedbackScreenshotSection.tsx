import React, { useRef } from 'react';
import {
  CameraIcon,
  ArrowsPointingOutIcon,
  TrashIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { AppDialog } from '../common';

interface FeedbackScreenshotSectionProps {
  screenshotData: string | null;
  includeScreenshot: boolean;
  showFullImage: boolean;
  isRetaking: boolean;
  onToggleInclude: (checked: boolean) => void;
  onRetake?: () => void;
  onSelectFile: (file: File) => void;
  onRemoveScreenshot: () => void;
  onSetShowFullImage: (show: boolean) => void;
}

export const FeedbackScreenshotSection: React.FC<FeedbackScreenshotSectionProps> = ({
  screenshotData,
  includeScreenshot,
  showFullImage,
  isRetaking,
  onToggleInclude,
  onRetake,
  onSelectFile,
  onRemoveScreenshot,
  onSetShowFullImage,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    e.target.value = '';
  };

  return (
    <>
      <div
        className="surface-card-subtle"
        style={{
          padding: 'var(--spacing-3)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--spacing-2)',
        }}
      >
        <HStack justify="between" vAlign="center">
          <label
            className="text-sm"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--spacing-2)',
              cursor: screenshotData ? 'pointer' : 'default',
              fontWeight: 600,
            }}
          >
            <input
              type="checkbox"
              checked={includeScreenshot && !!screenshotData}
              disabled={!screenshotData}
              onChange={(e) => onToggleInclude(e.target.checked)}
              style={{ cursor: screenshotData ? 'pointer' : 'default' }}
            />
            <span>Sertakan tangkapan layar tampilan saat ini</span>
          </label>

          {onRetake && (
            <button
              type="button"
              onClick={onRetake}
              disabled={isRetaking}
              className="text-sm text-info"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--spacing-1)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 'var(--spacing-1) var(--spacing-2)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <ArrowPathIcon
                style={{
                  width: '14px',
                  height: '14px',
                  animation: isRetaking ? 'spin 1s linear infinite' : 'none',
                }}
              />
              <span>{isRetaking ? 'Mengambil...' : 'Ambil Ulang'}</span>
            </button>
          )}
        </HStack>

        {screenshotData && includeScreenshot ? (
          <div
            className="surface-card"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--spacing-3)',
              padding: 'var(--spacing-2)',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100px',
                height: '60px',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
                border: '1px solid var(--color-border-primary)',
                flexShrink: 0,
              }}
            >
              <img
                src={screenshotData}
                alt="Tangkapan layar"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <Text type="supporting" className="text-sm" style={{ margin: 0, fontWeight: 500 }}>
                Tangkapan Layar Halaman
              </Text>
              <Text
                type="supporting"
                color="secondary"
                className="text-sm"
                style={{ margin: '2px 0 0 0', display: 'block' }}
              >
                Membantu tim melihat tampilan persis saat laporan dibuat
              </Text>
            </div>

            <HStack gap={1}>
              <button
                type="button"
                onClick={() => onSetShowFullImage(true)}
                title="Lihat ukuran penuh"
                className="feedback-icon-btn text-secondary"
              >
                <ArrowsPointingOutIcon style={{ width: '16px', height: '16px' }} />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Ganti dengan unggah gambar"
                className="feedback-icon-btn text-secondary"
              >
                <ArrowUpTrayIcon style={{ width: '16px', height: '16px' }} />
              </button>

              <button
                type="button"
                onClick={onRemoveScreenshot}
                title="Hapus tangkapan layar"
                className="feedback-icon-btn text-critical"
              >
                <TrashIcon style={{ width: '16px', height: '16px' }} />
              </button>
            </HStack>
          </div>
        ) : (
          <VStack gap={2}>
            <Text
              type="supporting"
              color="secondary"
              className="text-sm"
              style={{ margin: 0, fontStyle: 'italic' }}
            >
              {!screenshotData
                ? 'Tangkapan layar tidak tersedia atau dihapus.'
                : 'Tangkapan layar dinonaktifkan untuk laporan ini.'}
            </Text>
            {!screenshotData && (
              <HStack wrap="wrap" gap={2} vAlign="center">
                {onRetake && (
                  <button
                    type="button"
                    onClick={onRetake}
                    disabled={isRetaking}
                    className="feedback-chip-btn text-info"
                    style={{ cursor: isRetaking ? 'wait' : 'pointer' }}
                  >
                    <CameraIcon style={{ width: '14px', height: '14px' }} />
                    <span>{isRetaking ? 'Mengambil Layar...' : 'Ambil Layar'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="feedback-chip-btn"
                >
                  <ArrowUpTrayIcon style={{ width: '14px', height: '14px' }} />
                  <span>Unggah Gambar</span>
                </button>
                <Text type="supporting" color="secondary" className="text-sm">
                  atau tempel gambar dengan{' '}
                  <kbd
                    style={{
                      padding: '1px 5px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--color-background-secondary)',
                      border: '1px solid var(--color-border-primary)',
                    }}
                  >
                    Ctrl+V
                  </kbd>
                </Text>
              </HStack>
            )}
          </VStack>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          style={{ display: 'none' }}
          aria-label="Pilih gambar tangkapan layar"
        />
      </div>

      {showFullImage && screenshotData && (
        <AppDialog
          variant="lightbox"
          onClose={() => onSetShowFullImage(false)}
          ariaLabel="Pratinjau Tangkapan Layar"
        >
          <div className="lightbox-frame" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-close-btn">
              <IconButton
                icon={<Icon icon={XMarkIcon} />}
                label="Tutup preview"
                variant="secondary"
                size="sm"
                onClick={() => onSetShowFullImage(false)}
              />
            </div>
            <img src={screenshotData} alt="Pratinjau Layar Penuh" className="lightbox-image" />
          </div>
        </AppDialog>
      )}
    </>
  );
};
