import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { registerAllCommands } from '../../src/cli/register.js';

// 387-01 (phase 387) — the `code-review` gate shares the persistent
// `convergence.maxAttempts` budget: the count lives in `<id>-CODE-REVIEW.json`,
// carries across settle runs, and a bypassed failing review still spends an
// attempt. Each assertion is scoped to the named row, note or help text, never
// the whole file, and the text is flattened (blockquote markers dropped,
// whitespace collapsed) so prose wrapping cannot split a phrase.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const CONFIG_MD = read('docs/reference/config.md');
const CONCEPTS_MD = read('docs/concepts.md');
const COMMANDS_MD = read('docs/reference/commands.md');
const CLI_MD = read('docs/cli.md');

function flat(text: string): string {
  return text.replace(/^> ?/gm, '').replace(/\s+/g, ' ');
}

/** The single table row starting with `| \`<key>\` |` in `lines`. */
function singleRow(lines: string[], key: string, label: string): string {
  const rows = lines.filter((l) => l.startsWith(`| \`${key}\` |`));
  if (rows.length !== 1) throw new Error(`${label}: expected exactly one "${key}" row, found ${rows.length}`);
  return flat(rows[0]!);
}

/** commands.md's `#### settle run` section, up to the next heading. */
function settleRunSection(): string {
  const m = COMMANDS_MD.match(/(?:^|\n)#### settle run\n([\s\S]*?)(?=\n#{2,4} |$)/);
  if (!m) throw new Error('commands.md: no "#### settle run" section heading found');
  return m[1]!;
}

/** concepts.md, from the `code-review` gate row to the next `####` heading. */
function conceptsBudgetNote(): string {
  const row = CONCEPTS_MD.indexOf('| `code-review` | AI code-review agent runs at `cadence settle run`');
  if (row < 0) throw new Error('concepts.md: `code-review` gate row not found');
  const note = CONCEPTS_MD.indexOf('> **The code-review convergence budget', row);
  if (note < 0) throw new Error('concepts.md: code-review convergence-budget note not found after the row');
  const end = CONCEPTS_MD.indexOf('\n####', note);
  if (end < 0) throw new Error('concepts.md: no `####` heading after the convergence-budget note');
  return flat(CONCEPTS_MD.slice(note, end));
}

function settleRunOptionHelp(flag: string): string | undefined {
  const program = new Command();
  registerAllCommands(program);
  const settle = program.commands.find((c) => c.name() === 'settle');
  const run = settle?.commands.find((c) => c.name() === 'run');
  const help = run?.options.find((o) => o.long === flag)?.description;
  return help === undefined ? undefined : flat(help);
}

describe('docs: code-review shares the persistent convergence budget (387-01)', () => {
  it('387-01/AC-8: config.md convergence.maxAttempts row names code-review and says the count is kept across settle runs', () => {
    const row = singleRow(CONFIG_MD.split('\n'), 'convergence.maxAttempts', 'config.md');
    expect(row).toContain('code-review');
    expect(row).toContain('across settle runs');
  });

  it('387-01/AC-8: concepts.md code-review convergence-budget note says the count carries across settle runs, counts bypassed reviews and names the printed line', () => {
    const note = conceptsBudgetNote();
    expect(note).toContain('across settle runs');
    expect(note).toContain('a bypassed failing review counts too');
    expect(note).toContain('convergence attempt N of M');
  });

  it('387-01/AC-8: commands.md settle run --allow-code-review-failure row says a bypassed failing review still spends a convergence attempt', () => {
    const row = singleRow(settleRunSection().split('\n'), '--allow-code-review-failure', 'commands.md settle run');
    expect(row).toContain('still spends a convergence attempt');
  });

  it('387-01/AC-8: docs/cli.md --allow-code-review-failure row says a bypassed failing review still spends a convergence attempt', () => {
    const row = singleRow(CLI_MD.split('\n'), '--allow-code-review-failure', 'docs/cli.md');
    expect(row).toContain('still spends a convergence attempt');
  });

  it('387-01/AC-8: `settle run --help` for --allow-code-review-failure says a bypassed failing review still spends a convergence attempt', () => {
    const help = settleRunOptionHelp('--allow-code-review-failure');
    expect(help).toBeDefined();
    expect(help).toContain('still spends a convergence attempt');
  });
});
