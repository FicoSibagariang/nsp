import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT_DIR = join(import.meta.dir, '..');
const SRC_DIR = join(ROOT_DIR, 'src');
const HEX_COLOR_PATTERN = /#[0-9a-fA-F]{3,8}\b/g;

function collectTsxFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'design') continue;
      files.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) {
      files.push(fullPath);
    }
  }

  return files;
}

describe('Design System Guardrails', () => {
  test('tidak ada warna hex hardcoded di src/**/*.tsx di luar src/design/', () => {
    const tsxFiles = collectTsxFiles(SRC_DIR);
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
});
