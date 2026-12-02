import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 362 (362-01, T3): the config reference describes the slice window,
// and the phase is recorded.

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

describe('phase 362: docs and records', () => {
  it('362-01/AC-14: the config reference names the slice window', () => {
    const s = section(read('docs/reference/config.md'), '## skillAudit').replace(/\s+/g, ' ');
    expect(s).not.toBe('');
    expect(s).not.toContain('actually invoked during a phase');
    for (const needle of ['openDrafts', 'lastInvokedAt', 'before this slice opened']) {
      expect({ needle, found: s.includes(needle) }).toStrictEqual({ needle, found: true });
    }
  });

  it('362-01/AC-15: ROADMAP and MILESTONES carry the phase 362 entries', () => {
    const lines = (rel: string): string[] => read(rel).split('\n');
    expect(lines('.cadence/ROADMAP.md').filter((l) => l.startsWith('### Phase 362'))).toHaveLength(1);
    expect(lines('.cadence/MILESTONES.md').filter((l) => l.startsWith('- **Phase 362**'))).toHaveLength(1);
  });
});
