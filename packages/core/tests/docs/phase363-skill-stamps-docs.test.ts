import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 363 (363-01, T3): the config reference names the stamps file, and the
// phase is recorded.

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

describe('phase 363: docs and records', () => {
  it('363-01/AC-10: the config reference names the stamps file', () => {
    const s = section(read('docs/reference/config.md'), '## skillAudit').replace(/\s+/g, ' ');
    expect(s).not.toBe('');
    expect(s).toContain('.cadence/local/skill-stamps.json');
    expect(s).toContain('cadence state save');
    expect(s).not.toContain('time into `state.skillAudit.lastInvokedAt`');
  });

  it('363-01/AC-11: ROADMAP and MILESTONES carry the phase 363 entries', () => {
    const lines = (rel: string): string[] => read(rel).split('\n');
    expect(lines('.cadence/ROADMAP.md').filter((l) => l.startsWith('### Phase 363'))).toHaveLength(1);
    expect(lines('.cadence/MILESTONES.md').filter((l) => l.startsWith('- **Phase 363**'))).toHaveLength(1);
  });
});
