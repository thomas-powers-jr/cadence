import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 386 — `--allow-stale-draft` (draft-read) and `--allow-open-tasks` /
// bare `--force` (structural-verifier) bypasses are now recorded in
// SUMMARY.json.gateBypasses (rec-20260917-005). The reference docs must say
// so. Every assertion is bounded to its own table row, never a whole-file
// grep. This test reads no changeset.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function rowOf(parts: readonly string[], prefix: string): string {
  const rows = readFileSync(join(ROOT, ...parts), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.startsWith(prefix));
  expect(rows, `${parts.join('/')} row ${prefix}`).toHaveLength(1);
  return rows[0] ?? '';
}

const COMMANDS = ['docs', 'reference', 'commands.md'] as const;
const CONCEPTS = ['docs', 'concepts.md'] as const;
const CLI = ['docs', 'cli.md'] as const;

describe('phase 386: the reference docs say both bypasses are recorded', () => {
  it('386-01/AC-8: commands.md --allow-stale-draft row names the warn-severity record', () => {
    const row = rowOf(COMMANDS, '| `--allow-stale-draft` |');
    expect(row).toContain('`warn`-severity `SUMMARY.json.gateBypasses`');
    expect(row).toContain('Phase 386');
  });

  it('386-01/AC-8: commands.md --allow-open-tasks row names the error-severity record and the assurance cap', () => {
    const row = rowOf(COMMANDS, '| `--allow-open-tasks` |');
    expect(row).toContain('`error`-severity `SUMMARY.json.gateBypasses`');
    expect(row).toContain('`assurance.overall`');
    expect(row).toContain('Phase 386');
  });

  it('386-01/AC-8: concepts.md structural-verifier and draft-read gate rows name SUMMARY.json.gateBypasses', () => {
    expect(rowOf(CONCEPTS, '| `structural-verifier` |')).toContain('`SUMMARY.json.gateBypasses`');
    expect(rowOf(CONCEPTS, '| `draft-read` |')).toContain('`SUMMARY.json.gateBypasses`');
  });

  it('386-01/AC-8: docs/cli.md bypass-table rows for both flags name SUMMARY.gateBypasses', () => {
    expect(rowOf(CLI, '| `--allow-stale-draft` |')).toContain('`SUMMARY.gateBypasses`');
    expect(rowOf(CLI, '| `--allow-open-tasks` |')).toContain('`SUMMARY.gateBypasses`');
  });

  it('386-01/AC-8: settle run --help text for both flags names the recorded severity', () => {
    const src = readFileSync(join(ROOT, 'packages', 'core', 'src', 'cli', 'commands', 'settle.ts'), 'utf8');
    const helpOf = (flag: string): string => {
      const at = src.indexOf(`'${flag}',`);
      expect(at, flag).toBeGreaterThan(-1);
      return src.slice(at, src.indexOf('.option(', at));
    };
    expect(helpOf('--allow-stale-draft')).toContain('warn-severity SUMMARY.json.gateBypasses entry');
    const openTasks = helpOf('--allow-open-tasks');
    expect(openTasks).toContain('error-severity SUMMARY.json.gateBypasses entry');
    expect(openTasks).toContain('caps assurance.overall at mixed');
  });
});
