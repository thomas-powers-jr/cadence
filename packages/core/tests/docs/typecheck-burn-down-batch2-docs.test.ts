import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 358 (358-01, T3): the records name the second test-typecheck
// burn-down batch.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const lines = (rel: string): string[] => readFileSync(join(REPO_ROOT, rel), 'utf8').split('\n');

describe('typecheck burn-down batch 2 records (phase 358)', () => {
  it('358-01/AC-3: ROADMAP and MILESTONES record phase 358', () => {
    expect(lines('.cadence/ROADMAP.md').some((l) => l.startsWith('### Phase 358'))).toBe(true);
    expect(lines('.cadence/MILESTONES.md').some((l) => l.startsWith('- **Phase 358**'))).toBe(true);
  });
});
