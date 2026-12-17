import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 380 — doctor's conduction-reachability session axis now fires only
// when the configured host-CLI binary (CADENCE_HOST_CLI_BIN, from env or the
// project .env, default `claude`) is in the `claude` family, matching the
// runtime self-invocation guard it mirrors (rec-20260927-001). The two
// operator docs that define the axis must say so. Each assertion is bounded
// to one passage, never a whole-file grep.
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

// The "only when", the binary variable and the family sit in one clause.
const CLAUDE_FAMILY_ONLY = /\bonly when\b[\s\S]{0,60}?CADENCE_HOST_CLI_BIN[\s\S]{0,100}?`claude`[\s-]+family/i;

const assertFamilyCondition = (text: string): void => {
  expect(text).toContain('CADENCE_HOST_CLI_BIN');
  expect(text).toMatch(CLAUDE_FAMILY_ONLY);
  // Rule out the opposite reading ("not only the `claude` family") and require
  // the passage to say a codex binary is not blocked.
  expect(text).not.toMatch(/\bnot only\b/i);
  expect(text).toMatch(/`codex` binary[\s\S]{0,40}?\bnot\b/);
};

describe('phase 380: operator docs state the session axis is claude-family only', () => {
  it('380-01/AC-4: the commands.md conduction-reachability table row names CADENCE_HOST_CLI_BIN and the claude family', () => {
    const row = lines('docs', 'reference', 'commands.md').filter((line) =>
      line.startsWith('| `conduction-reachability` |'),
    );
    expect(row).toHaveLength(1);
    assertFamilyCondition(row[0] ?? '');
  });

  it('380-01/AC-4: the providers.md **session** axis bullet names CADENCE_HOST_CLI_BIN and the claude family', () => {
    const bullet = passage(
      lines('docs', 'providers.md'),
      /^- \*\*session\*\* — /,
      /^(\s*$|- )/,
    );
    assertFamilyCondition(bullet);
  });

  it('380-01/AC-4: providers.md step 3 "Clear the session axis" names CADENCE_HOST_CLI_BIN and the claude family', () => {
    const step = passage(
      lines('docs', 'providers.md'),
      /^3\. \*\*Clear the session axis\.\*\*/,
      /^(\s*$|4\. )/,
    );
    assertFamilyCondition(step);
  });
});
