import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 381 — doctor's `verification-readiness` check now warns ahead of time
// when deep-verify's `host-cli` binary is claude-family and doctor runs inside
// a Claude Code session (CLAUDECODE=1), where the runtime self-invocation
// guard forces every deep-verify review to mock (rec-20261030-005). The two
// operator docs that say what readiness checks must say so. Each assertion is
// bounded to one passage, never a whole-file grep.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const lines = (...parts: string[]): string[] =>
  readFileSync(join(ROOT, ...parts), 'utf8').split(/\r?\n/);

/** Lines from the first line matching `start` up to (not including) the first later line matching `end`. */
const passage = (all: string[], start: RegExp, end: RegExp): string => {
  const from = all.findIndex((line) => start.test(line));
  expect(from, `start marker ${start} found`).toBeGreaterThanOrEqual(0);
  const rest = all.slice(from + 1);
  const stop = rest.findIndex((line) => end.test(line));
  expect(stop, `end marker ${end} found after ${start}`).toBeGreaterThanOrEqual(0);
  return [all[from], ...rest.slice(0, stop)].join('\n');
};

const assertSessionWarning = (text: string): void => {
  expect(text).toMatch(/phase 381/i);
  expect(text).toContain('CLAUDECODE');
  expect(text).toMatch(/`claude`[\s-]+family|claude-family/);
  expect(text).toMatch(/codex/);
  // Rule out the opposite reading ("a codex binary is flagged").
  expect(text.replace(/\s+/g, ' ')).toMatch(/`?codex`? binary is not flagged/);
};

describe('phase 381: operator docs describe the ahead-of-time session warning', () => {
  it('381-01/AC-6: the commands.md verification-readiness table row names phase 381, CLAUDECODE, the claude family and codex', () => {
    const row = lines('docs', 'reference', 'commands.md').filter((line) =>
      line.startsWith('| `verification-readiness` |'),
    );
    expect(row).toHaveLength(1);
    assertSessionWarning(row[0] ?? '');
  });

  it('381-01/AC-6: the providers.md readiness caveat names phase 381, CLAUDECODE, the claude family and codex', () => {
    const caveat = passage(
      lines('docs', 'providers.md'),
      /^### Readiness reporting caveat/,
      /^### Deferred: batching/,
    );
    assertSessionWarning(caveat);
  });
});
