# Design System Summary — Sistem Informasi Koperasi (NSP)

Ringkasan arsitektur design system aktif di repositori saat ini, mencakup token kanonik, komponen bersama, kelas utilitas CSS, dan guardrail otomatis di CI.

---

## 🎨 Arsitektur Token & Tema

### 1. CSS Custom Properties Kanonik (`src/index.css`)
Semua warna, jarak, radius, tipografi, dan bayangan didefinisikan terpusat di `:root` dan `[data-theme='dark']` pada [`src/index.css`](../src/index.css):

- **Spacing Scale**: `--spacing-1` (`4px`) s.d. `--spacing-8` (`32px`)
- **Border Radius Scale**: `--radius-sm` (`4px`), `--radius-md` (`6px`), `--radius-lg` (`8px`)
- **Typography Scale**: `--font-size-sm` (`12px`) beserta skala komponen `@astryxdesign/core/Text` (`Heading`, `Text`)
- **Semantic Colors**: `--color-primary-*`, `--color-success-*`, `--color-warning-*`, `--color-critical-*`, `--color-text-*`, `--color-background-*`, `--color-border-*`, serta varian `*-subtle` untuk light/dark mode
- **Elevation & Overlays**: `--shadow-sm` s.d. `--shadow-lightbox`, `--color-overlay-*`
- **Data Visualization**: `--color-data-categorical-blue/orange/green/purple/pink`

### 2. Token TypeScript (`src/design/tokens.ts` & `src/design/theme.ts`)
[`src/design/tokens.ts`](../src/design/tokens.ts) mengekspor mapping 1:1 ke CSS custom properties kanonik:
- `semanticColors`
- `shadows`
- `spacing` (`xxs` s.d. `xl`)
- `radius` (`sm`, `md`, `lg`)
- `typography` (`sm`)
- Helper: `getStatusColor()`, `getCashflowColor()`

---

## 🧩 Komponen & Kelas Terstruktur

### 1. `@astryxdesign/core`
Komponen inti UI menggunakan `@astryxdesign/core` (`Layout` (`HStack`, `VStack`, `Grid`), `Text`, `Heading`, `Button`, `IconButton`, `Icon`, `Card`, `Badge`, `Table`, `Selector`, `TextInput`, `Toast`).

### 2. Komponen Bersama (`src/components/common/`)
- [`AppDialog`](../src/components/common/AppDialog.tsx) — wrapper dialog & lightbox dengan backdrop blur dan escape handling
- [`FormField`](../src/components/common/FormField.tsx) & `FormLabel` — field input terstandar
- [`SelectField`](../src/components/common/SelectField.tsx) — field pilihan terstandar
- [`TextareaField`](../src/components/common/TextareaField.tsx) — textarea terstandar
- [`StatusBadge`](../src/components/common/StatusBadge.tsx) — badge status konsisten lintas fitur

### 3. Kelas CSS Terstruktur (`src/index.css`)
Pola UI berulang diekstrak ke kelas terstruktur di `src/index.css`:
- **Tabel Laporan**: `.data-table`, `.data-table-header-row`, `.data-table-row`, `.data-table-section-row`, `.data-table-subtotal-row`, `.data-table-total-row`, `.data-table-grand-total-row`, `.data-table-th`, `.data-table-td`, `.data-table-empty`
- **Neraca (Balance Sheet)**: `.balance-sheet-grid`, `.balance-sheet-panel`, `.balance-sheet-table`, `.balance-sheet-title`, `.balance-sheet-subhead`, `.balance-sheet-cell`, `.balance-sheet-section`, `.balance-sheet-footer`
- **Kartu KPI & Statistik**: `.kpi-stat-grid`, `.kpi-stat-card`, `.kpi-stat-label`, `.kpi-stat-value`, `.stat-card-grid`, `.stat-card`, `.stat-card-value`
- **Surface, Banner & Filter**: `.surface-card`, `.surface-card-subtle`, `.surface-card-primary`, `.alert-banner*`, `.filter-bar`, `.report-note-box`
- **Modal & Lightbox**: `.modal-shell`, `.modal-header`, `.modal-body`, `.modal-footer`, `.lightbox-frame`, `.lightbox-close-btn`, `.lightbox-image`
- **Utilitas Tipografi & Warna Semantik**: `.text-sm`, `.font-mono`, `.text-right`, `.text-center`, `.text-success`, `.text-critical`, `.text-warning`, `.text-info`, `.text-secondary`

---

## 🛡️ Guardrail Otomatis & Verifikasi CI

Guardrail design system dijalankan secara otomatis melalui [`scripts/design-guardrail.test.ts`](../scripts/design-guardrail.test.ts):
- Memastikan **0 warna hex hardcoded** (`#xxx` .. `#xxxxxxxx`) di seluruh file `src/**/*.tsx` di luar `src/design/` dan file unit test (`*.test.tsx`).
- Tersedia via `bun run design:check`, ikut dieksekusi pada `bun run test`, dan terintegrasi di [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

### Perintah Verifikasi
```bash
bun run design:check
bun run lint
bun run typecheck
bun run openapi:check
bun run test
bun run build
```
