import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 378 (378-01): cadence-core's runtime dependency @anthropic-ai/sdk moves
// from ^0.116.0 to ^1.22.0 (rec-20261216-003, superseding dependabot #476).
// These tests pin the manifest specifier, the lockfile importer entry, the zod
// peer the SDK resolves against (phase 338's floor for GHSA-mrhx-c7xc-m3w5),
// and the phase's ROADMAP / MILESTONES records.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const text = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');
const lines = (rel: string): string[] => text(rel).split(/\r?\n/);

/**
 * The `specifier:` and `version:` lines of `dependency` inside the lockfile's
 * `importers:` entry for `importer`. The search is bounded to that importer's
 * block (it ends at the next two-space-indented key), so an entry of another
 * workspace cannot satisfy it.
 */
function importerEntry(
  lockLines: string[],
  importer: string,
  dependency: string,
): { specifier: string | undefined; version: string | undefined } {
  const start = lockLines.indexOf(`  ${importer}:`);
  if (start === -1) return { specifier: undefined, version: undefined };
  let end = lockLines.length;
  for (let i = start + 1; i < lockLines.length; i++) {
    const line = lockLines[i] ?? '';
    if (/^ {2}\S/.test(line) || /^\S/.test(line)) {
      end = i;
      break;
    }
  }
  const block = lockLines.slice(start + 1, end);
  const at = block.findIndex((l) => l.trim() === `'${dependency}':` || l.trim() === `${dependency}:`);
  if (at === -1) return { specifier: undefined, version: undefined };
  const field = (name: string): string | undefined => {
    for (const l of block.slice(at + 1, at + 3)) {
      const m = new RegExp(`^\\s+${name}: (.+)$`).exec(l);
      if (m) return m[1];
    }
    return undefined;
  };
  return { specifier: field('specifier'), version: field('version') };
}

function atLeast(version: string, floor: string): boolean {
  const parts = (v: string): number[] => v.split('.').slice(0, 3).map((p) => Number.parseInt(p, 10));
  const a = parts(version);
  const b = parts(floor);
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

describe('phase 378: @anthropic-ai/sdk 1.22.0 in cadence-core', () => {
  it('378-01/AC-1: the manifest declares ^1.22.0 and the lockfile importer resolves 1.22.0', () => {
    const manifest = JSON.parse(text('packages/core/package.json')) as {
      dependencies?: Record<string, string>;
    };
    expect(manifest.dependencies?.['@anthropic-ai/sdk']).toBe('^1.22.0');

    const entry = importerEntry(lines('pnpm-lock.yaml'), 'packages/core', '@anthropic-ai/sdk');
    expect(entry.specifier).toBe('^1.22.0');
    expect(entry.version).toBeDefined();
    expect(entry.version?.startsWith('1.22.0(')).toBe(true);
  });

  it('378-01/AC-5: the importer entry names a zod peer at or above 4.6.6', () => {
    const entry = importerEntry(lines('pnpm-lock.yaml'), 'packages/core', '@anthropic-ai/sdk');
    const zod = /\(zod@(\d+\.\d+\.\d+)\)/.exec(entry.version ?? '');
    expect(zod).not.toBeNull();
    expect(atLeast(zod?.[1] ?? '0.0.0', '4.6.6')).toBe(true);
  });

  it('378-01/AC-6: ROADMAP and MILESTONES record phase 378', () => {
    expect(lines('.cadence/ROADMAP.md').some((l) => l.startsWith('### Phase 378'))).toBe(true);
    expect(lines('.cadence/MILESTONES.md').some((l) => l.startsWith('- **Phase 378**'))).toBe(true);
  });
});
