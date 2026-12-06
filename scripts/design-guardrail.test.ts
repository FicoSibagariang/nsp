import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT_DIR = join(import.meta.dir, '..');
const SRC_DIR = join(ROOT_DIR, 'src');
const INDEX_CSS_PATH = join(SRC_DIR, 'index.css');
const HEX_COLOR_PATTERN = /#[0-9a-fA-F]{3,8}\b/g;
const NATIVE_DIALOG_PATTERN = /\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/g;
const NAMED_CSS_COLOR_PATTERN =
  /\b(?:color|backgroundColor|borderColor)\s*:\s*['"](white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|brown|cyan|magenta|silver|maroon|navy|teal|olive|lime|aqua|fuchsia|gold|indigo|violet|coral|crimson|darkblue|darkgreen|darkred|darkgray|darkgrey|lightblue|lightgreen|lightgray|lightgrey)['"]/gi;
const ACCENT_SCALE_TEXT_COLOR_PATTERN =
  /\bcolor\s*:\s*['"]var\(--color-(?:success-(?:500|600)|warning-(?:500|600)|critical-500|primary-600)\)['"]/g;

const WCAG_AA_MIN_RATIO = 4.5;

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function collectSourceFiles(
  dir: string,
  extensions: string[],
  excludeDirs: string[] = []
): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeDirs.includes(entry.name)) continue;
      files.push(...collectSourceFiles(fullPath, extensions, excludeDirs));
    } else if (
      entry.isFile() &&
      extensions.some((ext) => entry.name.endsWith(ext)) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      files.push(fullPath);
    }
  }

  return files;
}

function extractCssVariables(css: string, blockSelector: RegExp): Record<string, string> {
  const blockMatch = css.match(blockSelector);
  if (!blockMatch) {
    throw new Error(`Tidak menemukan blok CSS untuk selector ${blockSelector}`);
  }

  const vars: Record<string, string> = {};
  const varPattern = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  for (const match of blockMatch[1].matchAll(varPattern)) {
    vars[match[1].trim()] = match[2].trim();
  }
  return vars;
}

function resolveCssVar(
  tokenName: string,
  tokens: Record<string, string>,
  seen = new Set<string>()
): string {
  if (seen.has(tokenName)) {
    throw new Error(`Siklus referensi CSS variable terdeteksi pada ${tokenName}`);
  }
  seen.add(tokenName);

  const raw = tokens[tokenName];
  if (!raw) {
    throw new Error(`Token CSS ${tokenName} tidak ditemukan`);
  }

  const varRefMatch = raw.match(/^var\(\s*(--[a-zA-Z0-9-]+)\s*\)$/);
  if (varRefMatch) {
    return resolveCssVar(varRefMatch[1], tokens, seen);
  }
  return raw;
}

function parseColor(value: string): RgbColor {
  const trimmed = value.trim();

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
  }

  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i
  );
  if (rgbaMatch) {
    return {
      r: Number(rgbaMatch[1]),
      g: Number(rgbaMatch[2]),
      b: Number(rgbaMatch[3]),
      a: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    };
  }

  throw new Error(`Format warna CSS tidak didukung untuk perhitungan kontras: "${value}"`);
}

function compositeOver(fg: RgbColor, bg: RgbColor): RgbColor {
  const alpha = fg.a;
  if (alpha >= 1) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

function relativeLuminance(color: RgbColor): number {
  const toLinear = (channel: number): number => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(color.r) + 0.7152 * toLinear(color.g) + 0.0722 * toLinear(color.b);
}

function contrastRatio(fg: RgbColor, bg: RgbColor): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Design System Guardrails', () => {
  test('tidak ada warna hex hardcoded di src/**/*.tsx di luar src/design/', () => {
    const tsxFiles = collectSourceFiles(SRC_DIR, ['.tsx'], ['design']);
    expect(tsxFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const filePath of tsxFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      lines.forEach((line, index) => {
        const matches = line.match(HEX_COLOR_PATTERN);
        if (matches) {
          const relPath = relative(ROOT_DIR, filePath);
          violations.push(`${relPath}:${index + 1}: ${matches.join(', ')}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('tidak ada named CSS color hardcoded (white, black, dll.) pada inline style di src/**/*.tsx', () => {
    const tsxFiles = collectSourceFiles(SRC_DIR, ['.tsx'], ['design']);
    expect(tsxFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const filePath of tsxFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        const matches = line.match(NAMED_CSS_COLOR_PATTERN);
        if (matches) {
          const relPath = relative(ROOT_DIR, filePath);
          violations.push(`${relPath}:${index + 1}: ${matches.join(', ')}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('tidak ada pemakaian skala aksen (-500/-600) sebagai warna teks inline di src/**/*.tsx', () => {
    const tsxFiles = collectSourceFiles(SRC_DIR, ['.tsx'], ['design']);
    expect(tsxFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const filePath of tsxFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        const matches = line.match(ACCENT_SCALE_TEXT_COLOR_PATTERN);
        if (matches) {
          const relPath = relative(ROOT_DIR, filePath);
          violations.push(`${relPath}:${index + 1}: ${matches.join(', ')}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('tidak ada dialog browser native alert/confirm/prompt di src/', () => {
    const sourceFiles = collectSourceFiles(SRC_DIR, ['.ts', '.tsx']);
    expect(sourceFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const filePath of sourceFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        const matches = line.match(NATIVE_DIALOG_PATTERN);
        if (matches) {
          const relPath = relative(ROOT_DIR, filePath);
          violations.push(`${relPath}:${index + 1}: ${matches.join(', ')}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('seluruh pasangan token teks vs surface di Light & Dark Mode memenuhi kontras WCAG 2.1 AA (>= 4.5:1)', () => {
    const css = readFileSync(INDEX_CSS_PATH, 'utf-8');
    const modes: Array<{ name: string; tokens: Record<string, string> }> = [
      {
        name: 'Light Mode',
        tokens: extractCssVariables(css, /:root\s*,\s*\.light\s*\{([\s\S]*?)\n\}/),
      },
      {
        name: 'Dark Mode',
        tokens: extractCssVariables(css, /\.dark\s*\{([\s\S]*?)\n\}/),
      },
    ];

    const baseSurfaces = [
      '--color-background-primary',
      '--color-background-secondary',
      '--color-background-subtle',
      '--color-background-surface',
    ];

    const textTokens = [
      '--color-text-primary',
      '--color-text-secondary',
      '--color-text-info',
      '--color-text-success',
      '--color-text-warning',
      '--color-text-critical',
    ];

    const subtlePairs: Array<[string, string]> = [
      ['--color-text-info', '--color-background-primary-subtle'],
      ['--color-text-success', '--color-background-success-subtle'],
      ['--color-text-warning', '--color-background-warning-subtle'],
      ['--color-text-critical', '--color-background-critical-subtle'],
    ];

    const solidPairs: Array<[string, string]> = [
      ['--color-text-on-primary', '--color-background-primary-solid'],
      ['--color-text-on-primary', '--color-background-success-solid'],
      ['--color-text-on-primary', '--color-background-critical-solid'],
      ['--color-text-on-primary', '--color-background-neutral-solid'],
      ['--color-text-on-warning', '--color-background-warning-solid'],
    ];

    const violations: string[] = [];

    for (const { name, tokens } of modes) {
      const primaryBg = parseColor(resolveCssVar('--color-background-primary', tokens));
      const secondaryBg = parseColor(resolveCssVar('--color-background-secondary', tokens));

      // 1. Token teks vs seluruh base surface
      for (const fgToken of textTokens) {
        const fgColor = parseColor(resolveCssVar(fgToken, tokens));
        for (const bgToken of baseSurfaces) {
          const bgColor = compositeOver(parseColor(resolveCssVar(bgToken, tokens)), primaryBg);
          const ratio = contrastRatio(compositeOver(fgColor, bgColor), bgColor);
          if (ratio < WCAG_AA_MIN_RATIO) {
            violations.push(
              `[${name}] ${fgToken} (${resolveCssVar(fgToken, tokens)}) di atas ${bgToken} (${resolveCssVar(bgToken, tokens)}): ${ratio.toFixed(2)}:1 (< ${WCAG_AA_MIN_RATIO}:1)`
            );
          }
        }
      }

      // 2. Token teks semantik vs latar *-subtle (di atas primary & secondary surface)
      for (const [fgToken, bgToken] of subtlePairs) {
        const fgColor = parseColor(resolveCssVar(fgToken, tokens));
        const rawBg = parseColor(resolveCssVar(bgToken, tokens));
        const backdropSurfaces: Array<[string, RgbColor]> =
          rawBg.a < 1
            ? [
                ['primary', primaryBg],
                ['secondary', secondaryBg],
              ]
            : [['base', primaryBg]];

        for (const [backdropName, backdrop] of backdropSurfaces) {
          const effectiveBg = compositeOver(rawBg, backdrop);
          const ratio = contrastRatio(compositeOver(fgColor, effectiveBg), effectiveBg);
          if (ratio < WCAG_AA_MIN_RATIO) {
            violations.push(
              `[${name}] ${fgToken} di atas ${bgToken} (backdrop ${backdropName}): ${ratio.toFixed(2)}:1 (< ${WCAG_AA_MIN_RATIO}:1)`
            );
          }
        }
      }

      // 3. Token teks solid fill vs latar *-solid
      for (const [fgToken, bgToken] of solidPairs) {
        const fgColor = parseColor(resolveCssVar(fgToken, tokens));
        const bgColor = compositeOver(parseColor(resolveCssVar(bgToken, tokens)), primaryBg);
        const ratio = contrastRatio(compositeOver(fgColor, bgColor), bgColor);
        if (ratio < WCAG_AA_MIN_RATIO) {
          violations.push(
            `[${name}] ${fgToken} (${resolveCssVar(fgToken, tokens)}) di atas ${bgToken} (${resolveCssVar(bgToken, tokens)}): ${ratio.toFixed(2)}:1 (< ${WCAG_AA_MIN_RATIO}:1)`
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
