import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 360 (360-01, T2): the records name the cross-spawn advisory fix.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const lines = (rel: string): string[] => readFileSync(join(REPO_ROOT, rel), 'utf8').split('\n');

describe('cross-spawn advisory records (phase 360)', () => {
  it('360-01/AC-4: ROADMAP and MILESTONES record phase 360', () => {
    expect(lines('.cadence/ROADMAP.md').some((l) => l.startsWith('### Phase 360'))).toBe(true);
    expect(lines('.cadence/MILESTONES.md').some((l) => l.startsWith('- **Phase 360**'))).toBe(true);
  });
});
