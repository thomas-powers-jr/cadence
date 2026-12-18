import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 384 — boundary-scan reads git's file lists with `-z`, so a path holding
// non-ASCII letters or spaces is matched and reported as written instead of
// quoted and octal-escaped (rec-20261203-007). The `boundary-scan` row of the
// settle-time boundary scan table in docs/concepts.md must say so. The
// assertion is bounded to that one row, never a whole-file grep.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

describe('phase 384: the concepts doc says boundary-scan reads paths raw', () => {
  it('384-01/AC-7: the boundary-scan row names -z and non-ASCII', () => {
    const all = readFileSync(join(ROOT, 'docs', 'concepts.md'), 'utf8').split(/\r?\n/);
    const section = all.findIndex((line) => line === '### Settle-time boundary scan (outside the matrix)');
    expect(section, 'section heading found').toBeGreaterThanOrEqual(0);
    const rest = all.slice(section + 1);
    const end = rest.findIndex((line) => line.startsWith('### '));
    const body = end < 0 ? rest : rest.slice(0, end);
    const rows = body.filter((line) => line.startsWith('| `boundary-scan` |'));
    expect(rows).toHaveLength(1);
    const row = rows[0] ?? '';
    expect(row).toContain('-z');
    expect(row).toContain('non-ASCII');
  });
});
