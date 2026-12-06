import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 365 (365-01, T2): the config reference documents the 100-skill stamp
// cap and its open-slice exemption, a changeset ships it, and the phase is
// recorded.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');

function section(text: string, heading: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === heading);
  if (start < 0) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#{1,2}\s/.test(lines[i] ?? '')) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** The pending changesets naming rec-20261203-005 (empty once a release consumed them). */
function pendingChangesets(): string[] {
  const dir = join(REPO_ROOT, '.changeset');
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md') && n !== 'README.md')
    .map((n) => readFileSync(join(dir, n), 'utf8'))
    .filter((t) => t.includes('rec-20261203-005'));
}

describe('phase 365: docs and records', () => {
  it('365-01/AC-8: the config reference documents the cap and the open-slice exemption', () => {
    const s = section(read('docs/reference/config.md'), '## skillAudit').replace(/\s+/g, ' ');
    expect(s).not.toBe('');
    expect(s).toContain('keeps stamps for at most 100 skills');
    expect(s).toContain('a skill with a stamp entry in an open slice is never evicted by that cap');
  });

  it('365-01/AC-9: a core patch changeset names rec-20261203-005', () => {
    const pending = pendingChangesets();
    if (pending.length === 0) {
      // Consumed by a release: the entry lives in core's CHANGELOG.
      expect(read('packages/core/CHANGELOG.md')).toContain('rec-20261203-005');
      return;
    }
    expect(pending.some((t) => /^"@thomas-powers-jr\/cadence-core": patch$/m.test(t))).toBe(true);
  });

  it('365-01/AC-9: ROADMAP and MILESTONES carry the phase 365 entries', () => {
    const lines = (rel: string): string[] => read(rel).split('\n');
    expect(lines('.cadence/ROADMAP.md').filter((l) => l.startsWith('### Phase 365'))).toHaveLength(1);
    expect(lines('.cadence/MILESTONES.md').filter((l) => l.startsWith('- **Phase 365**'))).toHaveLength(1);
  });
});
