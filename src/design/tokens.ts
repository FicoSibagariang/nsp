/**
 * Design tokens untuk Sistem Informasi Koperasi.
 * Selaras 1:1 dengan CSS custom properties kanonik di `src/index.css`
 * dan tema Astryx di `src/design/theme.ts`.
 */

export const semanticColors = {
  // Status colors
  success: 'var(--color-success-500)',
  successStrong: 'var(--color-success-700)',
  critical: 'var(--color-critical-500)',
  criticalStrong: 'var(--color-critical-700)',
  /** @deprecated Gunakan `critical` agar konsisten dengan konvensi token */
  error: 'var(--color-critical-500)',
  warning: 'var(--color-warning-500)',
  info: 'var(--color-primary-500)',

  // Text colors
  textPrimary: 'var(--color-text-primary)',
  textSecondary: 'var(--color-text-secondary)',
  textInfo: 'var(--color-text-info)',
  textSuccess: 'var(--color-text-success)',
  textWarning: 'var(--color-text-warning)',
  textCritical: 'var(--color-text-critical)',
  textOnPrimary: 'var(--color-text-on-primary)',
  textOnWarning: 'var(--color-text-on-warning)',
  textInverse: 'var(--color-text-inverse)',

  // Background colors
  bgPrimary: 'var(--color-background-primary)',
  bgSecondary: 'var(--color-background-secondary)',
  bgSubtle: 'var(--color-background-subtle)',
  bgSurface: 'var(--color-background-surface)',
  bgMedia: 'var(--color-surface-media)',
  bgPrimarySubtle: 'var(--color-background-primary-subtle)',
  bgSuccessSubtle: 'var(--color-background-success-subtle)',
  bgWarningSubtle: 'var(--color-background-warning-subtle)',
  bgCriticalSubtle: 'var(--color-background-critical-subtle)',
  bgPrimarySolid: 'var(--color-background-primary-solid)',
  bgSuccessSolid: 'var(--color-background-success-solid)',
  bgWarningSolid: 'var(--color-background-warning-solid)',
  bgCriticalSolid: 'var(--color-background-critical-solid)',
  bgNeutralSolid: 'var(--color-background-neutral-solid)',

  // Border colors
  borderPrimary: 'var(--color-border-primary)',
  borderInfo: 'var(--color-border-info)',
  borderSuccess: 'var(--color-border-success)',
  borderWarning: 'var(--color-border-warning)',
  borderCritical: 'var(--color-border-critical)',

  // Overlays
  overlayBackdrop: 'var(--color-overlay-backdrop)',
  overlayScrim: 'var(--color-overlay-scrim)',
  overlaySurface: 'var(--color-overlay-surface)',
  spinnerTrackInverse: 'var(--color-spinner-track-inverse)',

  // Data visualization (for charts)
  dataBlue: 'var(--color-data-categorical-blue)',
  dataOrange: 'var(--color-data-categorical-orange)',
  dataGreen: 'var(--color-data-categorical-green)',
  dataPurple: 'var(--color-data-categorical-purple)',
  dataPink: 'var(--color-data-categorical-pink)',
} as const;

export const shadows = {
  sm: 'var(--shadow-sm)',
  md: 'var(--shadow-md)',
  lg: 'var(--shadow-lg)',
  modal: 'var(--shadow-modal)',
  lightbox: 'var(--shadow-lightbox)',
  fab: 'var(--shadow-fab)',
  fabHover: 'var(--shadow-fab-hover)',
} as const;

export const spacing = {
  xxs: 'var(--spacing-1)',
  xs: 'var(--spacing-2)',
  sm: 'var(--spacing-3)',
  md: 'var(--spacing-4)',
  lg: 'var(--spacing-6)',
  xl: 'var(--spacing-8)',
} as const;

export const radius = {
  sm: 'var(--radius-sm)',
  md: 'var(--radius-md)',
  lg: 'var(--radius-lg)',
} as const;

export const typography = {
  sm: 'var(--font-size-sm)',
} as const;

// Helper functions
export function getStatusColor(status: 'success' | 'critical' | 'error' | 'warning' | 'info'): string {
  if (status === 'error') return semanticColors.critical;
  return semanticColors[status];
}

export function getCashflowColor(type: 'inflow' | 'outflow'): string {
  return type === 'inflow' ? semanticColors.dataGreen : semanticColors.critical;
}
