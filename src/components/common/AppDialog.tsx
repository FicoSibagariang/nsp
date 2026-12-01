import React, { useEffect, type CSSProperties, type ReactNode } from 'react';
import FocusTrap from 'focus-trap-react';
import { semanticColors } from '../../design/tokens';

export type AppDialogLayer = 'base' | 'elevated' | 'lightbox';

const LAYER_Z_INDEX: Record<AppDialogLayer, number> = {
  base: 1000,
  elevated: 9999,
  lightbox: 10000,
};

export interface AppDialogProps {
  /** Whether the dialog is open. Defaults to `true` for conditionally rendered dialogs. */
  isOpen?: boolean;
  /** Callback invoked on Escape key or backdrop click (when enabled). */
  onClose?: () => void;
  /** Accessible label for the dialog container. */
  ariaLabel?: string;
  /** Accessible labelledby ID for the dialog container. */
  ariaLabelledBy?: string;
  /** Visual variant: standard modal dialog or full-screen media lightbox. */
  variant?: 'dialog' | 'lightbox';
  /** Whether clicking the backdrop invokes `onClose`. Defaults to `false` for `dialog`, `true` for `lightbox`. */
  closeOnBackdropClick?: boolean;
  /** Whether pressing Escape invokes `onClose`. Defaults to `true`. */
  closeOnEscape?: boolean;
  /** Whether to apply subtle blur to the backdrop. */
  blurBackdrop?: boolean;
  /** Standardized z-index stacking layer. */
  layer?: AppDialogLayer;
  /** Additional styles merged onto the backdrop container. */
  overlayStyle?: CSSProperties;
  /** Optional `data-*` attributes forwarded to the backdrop container. */
  dataAttributes?: Record<string, string>;
  children: ReactNode;
}

/**
 * Standardized accessible declarative dialog wrapper.
 * Provides consistent backdrop styling, z-index layering, focus trapping,
 * Escape-key dismissal, and ARIA dialog semantics across the application.
 */
export function AppDialog({
  isOpen = true,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  variant = 'dialog',
  closeOnBackdropClick,
  closeOnEscape = true,
  blurBackdrop = false,
  layer,
  overlayStyle,
  dataAttributes,
  children,
}: AppDialogProps) {
  const effectiveBackdropClose = closeOnBackdropClick ?? variant === 'lightbox';
  const effectiveLayer: AppDialogLayer = layer ?? (variant === 'lightbox' ? 'lightbox' : 'base');

  useEffect(() => {
    if (!isOpen || !closeOnEscape || !onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen) return null;

  return (
    <FocusTrap
      active={isOpen}
      focusTrapOptions={{
        fallbackFocus: () => document.body,
        allowOutsideClick: true,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        {...dataAttributes}
        onClick={(e) => {
          if (effectiveBackdropClose && onClose && e.target === e.currentTarget) {
            onClose();
          }
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: LAYER_Z_INDEX[effectiveLayer],
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: variant === 'lightbox' ? '24px' : '16px',
          backgroundColor:
            variant === 'lightbox' ? semanticColors.overlayScrim : semanticColors.overlayBackdrop,
          ...(blurBackdrop ? { backdropFilter: 'blur(3px)' } : {}),
          ...(variant === 'lightbox' ? { cursor: 'zoom-out' } : {}),
          ...overlayStyle,
        }}
      >
        {children}
      </div>
    </FocusTrap>
  );
}
