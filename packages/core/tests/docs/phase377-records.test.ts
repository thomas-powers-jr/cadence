import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseExceptionsTable } from '../../../../scripts/check-audit-exceptions.mjs';

// Phase 377 (377-01, T3): GitHub withdrew GHSA-fc5q-39xc-vjpf (picomatch), so
// the audit-exceptions row that accepted it is removed rather than renewed,
// leaving the table empty -- the healthy state security-ci.test.ts describes.
// The records name the phase.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const text = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');
const lines = (rel: string): string[] => text(rel).split(/\r?\n/);

describe('phase 377: the withdrawn exception and the records', () => {
  it('377-01/AC-5: audit-exceptions.md no longer names GHSA-fc5q-39xc-vjpf and its Exceptions table has no data row', () => {
    const md = text('docs/security/audit-exceptions.md');
    expect(md).not.toContain('GHSA-fc5q-39xc-vjpf');
    expect(parseExceptionsTable(md)).toEqual([]);
    const all = lines('docs/security/audit-exceptions.md');
    const header = all.indexOf('| Advisory ID | Package | Justification | Expiry |');
    expect(header).toBeGreaterThan(-1);
    expect(all[header + 1]).toBe('| --- | --- | --- | --- |');
    expect(all[header + 2]).toBe('<!--');
  });

  it('377-01/AC-7: ROADMAP and MILESTONES record phase 377', () => {
    expect(lines('.cadence/ROADMAP.md').some((l) => l.startsWith('### Phase 377'))).toBe(true);
    expect(lines('.cadence/MILESTONES.md').some((l) => l.startsWith('- **Phase 377**'))).toBe(true);
  });
});
