import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { GateZ } from '@thomas-powers-jr/cadence-types';
import { ALWAYS_FIRE } from '../../src/gates/engine.js';
import { runExplain } from '../../src/services/explain.js';
import { bufferIO } from '../../src/services/io.js';
import { registerAllCommands } from '../../src/cli/register.js';

// Phase 361 (361-01, T3): the gate total comes from GateZ, the always-fire
// count from ALWAYS_FIRE, and boundary-scan is described outside the matrix.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');

const TOTAL = GateZ.options.length;
const ALWAYS = ALWAYS_FIRE.length;

/** The text from `heading` to the next heading of the same or higher level. */
function section(text: string, heading: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === heading);
  if (start < 0) return '';
  const level = /^#+/.exec(heading)?.[0].length ?? 0;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = /^(#+)\s/.exec(lines[i] ?? '');
    if (m && (m[1]?.length ?? 99) <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** Collapse line wraps so a phrase split across lines still matches. */
const flat = (s: string): string => s.replace(/\s+/g, ' ');

function explainOut(concept?: string): string {
  const io = bufferIO();
  runExplain(concept === undefined ? {} : { concept }, io);
  return flat(io.stdout());
}

function settleRunOptionHelp(flag: string): string | undefined {
  const program = new Command();
  registerAllCommands(program);
  const settle = program.commands.find((c) => c.name() === 'settle');
  const run = settle?.commands.find((c) => c.name() === 'run');
  return run?.options.find((o) => o.long === flag)?.description;
}

describe('phase 361: gate count and the boundary-scan flag', () => {
  it('361-01/AC-8: three docs and explain gates state the GateZ total, 3 always-fire and boundary-scan', () => {
    expect(ALWAYS_FIRE).not.toContain('boundary-scan');
    const texts: [string, string][] = [
      ['docs/concepts.md', flat(read('docs/concepts.md'))],
      ['docs/reference/config.md', flat(read('docs/reference/config.md'))],
      ['CLAUDE.md', flat(read('CLAUDE.md'))],
      ['explain gates', explainOut('gates')],
    ];
    for (const [name, text] of texts) {
      expect({ name, total: text.includes(`${TOTAL} gates`) }).toStrictEqual({ name, total: true });
      expect({
        name,
        always: text.includes(`${ALWAYS} that always fire`) || text.includes(`${ALWAYS} always-fire`),
      }).toStrictEqual({ name, always: true });
      expect({ name, bs: text.includes('boundary-scan') }).toStrictEqual({ name, bs: true });
    }
    const context = flat(read('CONTEXT.md'));
    expect(context).toContain(`${TOTAL - 1} profile × tier gates`);
    for (const [name, text] of [...texts, ['CONTEXT.md', context] as [string, string]]) {
      expect({ name, stale: text.includes('14 gates') || text.includes('13 profile × tier gates') }).toStrictEqual({
        name,
        stale: false,
      });
    }
  });

  it('361-01/AC-9: the explain index blurb states the gate total', () => {
    const index = explainOut();
    expect(index).toContain(`${TOTAL} quality checks`);
    expect(index).not.toContain('14 quality checks');
  });

  it('361-01/AC-10: concepts.md gives boundary-scan its own section outside the always-fire table', () => {
    const concepts = read('docs/concepts.md');
    const own = section(concepts, '### Settle-time boundary scan (outside the matrix)');
    const rows = own.split('\n').filter((l) => l.startsWith('| `boundary-scan` |'));
    expect(rows).toHaveLength(1);
    for (const s of ['block', '--allow-boundary-scan-failure', 'gateBypasses']) expect(rows[0]).toContain(s);
    const always = section(concepts, '### Always-fire gates (free)');
    expect(always).not.toBe('');
    expect(always.split('\n').filter((l) => l.startsWith('| `boundary-scan` |'))).toStrictEqual([]);
  });

  it('361-01/AC-11: both bypass tables list --allow-boundary-scan-failure', () => {
    const row = (text: string): string[] =>
      text.split('\n').filter((l) => l.startsWith('| `--allow-boundary-scan-failure` |'));
    const commandsSettle = section(read('docs/reference/commands.md'), '#### settle run');
    const cmdRows = row(commandsSettle);
    expect(cmdRows).toHaveLength(1);
    expect(cmdRows[0]).toContain('gateBypasses');
    expect(cmdRows[0]).toContain('mixed');
    expect(row(section(read('docs/cli.md'), '### Bypass flags'))).toHaveLength(1);
  });

  it('361-01/AC-12: the --allow-boundary-scan-failure help text names its record and its cap', () => {
    const help = settleRunOptionHelp('--allow-boundary-scan-failure');
    expect(help).toBeDefined();
    for (const s of ['gateBypasses', 'mixed', 'merge-base']) expect(help).toContain(s);
  });
});
