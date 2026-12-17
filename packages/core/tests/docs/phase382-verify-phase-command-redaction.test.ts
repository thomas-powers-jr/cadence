import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 382 — when the configured test command fails, `verify phase` now names
// it on stderr by its program only (`displayCommand`, dec-20261116-001), the
// same rule settle's notices follow (rec-20261121-002). The `verify phase` part
// of the command reference must say so. The assertion is bounded to that one
// passage, never a whole-file grep.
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

describe('phase 382: the command reference says how verify phase reports a failed test command', () => {
  it('382-01/AC-2: the verify phase passage shows the program-only failure line and names dec-20261116-001', () => {
    const text = passage(
      lines('docs', 'reference', 'commands.md'),
      /^\*\*`phase` options\*\*$/,
      /^\*\*`historical-coverage-audit` options\*\*$/,
    );
    expect(text).toContain('verify phase: test command failed:');
    expect(text).toContain('[arguments not shown]');
    expect(text).toContain('dec-20261116-001');
  });
});
