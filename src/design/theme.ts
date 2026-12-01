import { neutralTheme } from '@astryxdesign/theme-neutral';
import { semanticColors, shadows, spacing, radius, typography } from './tokens';

/**
 * Konfigurasi tema terpusat untuk Sistem Informasi Koperasi.
 *
 * Arsitektur single source of truth:
 * - Komponen `@astryxdesign/core` menggunakan `koperasiTheme` (berbasis `neutralTheme`)
 *   yang di-pass ke `<Theme theme={koperasiTheme} mode={mode}>` di `src/RootApp.tsx`.
 * - Token semantik aplikasi (`colors`, `shadows`, `spacing`, `radius`, `typography`)
 *   dirujuk dari `src/design/tokens.ts` yang terikat langsung ke CSS custom properties
 *   kanonik di `src/index.css` (mendukung `.light` dan `.dark` secara otomatis).
 */
export const koperasiTheme = {
  ...neutralTheme,
};

export const designTokens = {
  colors: semanticColors,
  shadows,
  spacing,
  radius,
  typography,
} as const;
