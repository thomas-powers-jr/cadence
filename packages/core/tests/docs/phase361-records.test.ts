import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 361 (361-01, T5): the phase is recorded in the roadmap and milestones.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const lines = (rel: string): string[] => readFileSync(join(REPO_ROOT, rel), 'utf8').split('\n');

describe('phase 361: records', () => {
  it('361-01/AC-17: ROADMAP and MILESTONES carry the phase 361 entries', () => {
    expect(lines('.cadence/ROADMAP.md').filter((l) => l.startsWith('### Phase 361'))).toHaveLength(1);
    expect(lines('.cadence/MILESTONES.md').filter((l) => l.startsWith('- **Phase 361**'))).toHaveLength(1);
  });
});
