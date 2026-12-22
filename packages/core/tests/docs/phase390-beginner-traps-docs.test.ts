import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { registerAllCommands } from '../../src/cli/register.js';

// 390-01 (phase 390) — since phase 116 a non-TTY `draft approve` auto-passes
// the approve gate with a stderr notice; only CADENCE_REQUIRE_TTY=1 makes it
// refuse. These docs still said it refused or needed --no-approve. Text is
// flattened (blockquote markers dropped, whitespace collapsed) so prose
// wrapping cannot split a phrase.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const flat = (text: string): string => text.replace(/^> ?/gm, '').replace(/\s+/g, ' ');

const APPROVE_DOCS = ['README.md', 'packages/core/README.md', 'docs/cli.md', 'docs/quickstart.md'];

const STALE_CLAIMS = [
  'it **refuses** unless you pass `--no-approve`',
  'or requires `--no-approve` flag',
  'need `--no-approve` in non-TTY',
  'non-TTY (CI/agents)? add --no-approve',
  'For non-TTY environments (CI, hooks) when the `approve` gate is active:',
];

const GLOBS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'];

describe('docs: non-TTY approve auto-passes (390-01)', () => {
  it.each(APPROVE_DOCS)('390-01/AC-5: %s says the gate auto-passes and names CADENCE_REQUIRE_TTY=1 as the refusal switch', (rel) => {
    const text = flat(read(rel));
    // One sentence carries both facts: non-TTY auto-passes, REQUIRE_TTY refuses.
    expect(text).toMatch(/non-TTY[^.]*auto-pass[^.]*`CADENCE_REQUIRE_TTY=1`[^.]*refuse/);
  });

  it.each(APPROVE_DOCS)('390-01/AC-5: %s no longer makes a stale claim', (rel) => {
    const text = flat(read(rel));
    expect(STALE_CLAIMS.filter((claim) => text.includes(claim))).toEqual([]);
  });

  it('390-01/AC-5: the README walkthrough block still mentions --no-approve', () => {
    const blocks = read('README.md').split(/```[a-z]*\n/).filter((_, i) => i % 2 === 1);
    const block = blocks.find((b) => b.includes('cadence draft approve 01-fix-login-timeout 01'));
    expect(block).toMatch(/--no-approve/);
  });
});

describe('docs: init test globs (390-01)', () => {
  it('390-01/AC-5: config.md\'s two JavaScript layout rows list the six globs', () => {
    const lines = read('docs/reference/config.md').split('\n');
    const row = (start: string): string => {
      const rows = lines.filter((l) => l.startsWith(start));
      expect(rows, start).toHaveLength(1);
      return rows[0]!;
    };
    const list = (prefix: string): string => `\`[${GLOBS.map((e) => `"${prefix}*.test.${e}"`).join(', ')}]\``;
    expect(row('| `js` + `packages/` directory exists')).toContain(list('packages/**/'));
    expect(row('| `js` + no `packages/` directory')).toContain(list('**/'));
  });

  it('390-01/AC-5: config.md names the skipped folders and the --test-glob advice, not "safe"', () => {
    const text = flat(read('docs/reference/config.md'));
    expect(text).not.toContain('so the broad single-package glob is safe');
    const m = text.match(/The scanner skips only `node_modules\/`, `dist\/`, `\.git\/`,? and `\.turbo\/`\. A project that compiles its tests into another folder[^.]*should pass `--test-glob`/);
    expect(m).not.toBeNull();
  });

  it('390-01/AC-5: quickstart.md\'s sample init output shows the six globs', () => {
    expect(flat(read('docs/quickstart.md'))).toContain(`test globs ${GLOBS.map((e) => `**/*.test.${e}`).join(', ')}`);
  });
});

describe('CLI help: draft approve --no-approve (390-01)', () => {
  it('390-01/AC-6: help says a non-TTY run auto-passes, not that the flag is required', () => {
    const program = new Command();
    registerAllCommands(program);
    const approve = program.commands.find((c) => c.name() === 'draft')?.commands.find((c) => c.name() === 'approve');
    const help = flat(approve!.helpInformation());
    expect(help).toMatch(/--no-approve .*non-TTY run auto-passes the gate by default/);
    expect(help).not.toContain('required for non-TTY runs');
  });
});
