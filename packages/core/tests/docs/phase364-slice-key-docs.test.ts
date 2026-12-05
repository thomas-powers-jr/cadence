import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 364 (364-01, T3): the config reference explains the slice key, a
// changeset ships it, and the phase is recorded.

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

/** The pending changesets naming rec-20261203-004 (empty once a release consumed them). */
function pendingChangesets(): string[] {
  const dir = join(REPO_ROOT, '.changeset');
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md') && n !== 'README.md')
    .map((n) => readFileSync(join(dir, n), 'utf8'))
    .filter((t) => t.includes('rec-20261203-004'));
}

describe('phase 364: docs and records', () => {
  it('364-01/AC-11: the config reference explains the slice key', () => {
    const s = section(read('docs/reference/config.md'), '## skillAudit').replace(/\s+/g, ' ');
    expect(s).not.toBe('');
    expect(s).toContain("a stamp entry whose `slice` equals the draft's key");
    expect(s).toContain('opened before this release');
    expect(s).toContain('`"none"`');
    expect(s).toContain('not tamper-proofing');
  });

  it('364-01/AC-11: a core patch changeset names rec-20261203-004', () => {
    const pending = pendingChangesets();
    if (pending.length === 0) {
      // Consumed by a release: the entry lives in core's CHANGELOG.
      expect(read('packages/core/CHANGELOG.md')).toContain('rec-20261203-004');
      return;
    }
    expect(pending.some((t) => /^"@thomas-powers-jr\/cadence-core": patch$/m.test(t))).toBe(true);
  });

  it('364-01/AC-11: ROADMAP and MILESTONES carry the phase 364 entries', () => {
    const lines = (rel: string): string[] => read(rel).split('\n');
    expect(lines('.cadence/ROADMAP.md').filter((l) => l.startsWith('### Phase 364'))).toHaveLength(1);
    expect(lines('.cadence/MILESTONES.md').filter((l) => l.startsWith('- **Phase 364**'))).toHaveLength(1);
  });
});
