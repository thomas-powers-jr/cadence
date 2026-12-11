import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// packages/core/tests/docs → repo root is four levels up.
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CONCEPTS = join(REPO_ROOT, 'docs/concepts.md');

// Phase 368 (368-01, T5): the reset-while-armed gate bypass settle records is
// documented next to phase 336's force-release one, so docs/concepts.md and
// settle's anomalyToGateBypass describe the same entry.
describe('docs/concepts.md describes the checkpoint reset bypass (phase 368)', () => {
  it("368-01/AC-14: names flag: 'session-reset' and lastResetArmedAt", () => {
    const text = readFileSync(CONCEPTS, 'utf8');
    expect(text).toContain("flag: 'session-reset'");
    expect(text).toContain('lastResetArmedAt');
    expect(text).toContain("{ gate: 'checkpoint-stop', flag: 'session-reset', severity: 'error' }");
  });
});
