import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import {
  DocShell,
  fencedBlocks,
  sectionBetween,
  shellSteps,
  typedLines,
  type RunResult,
} from '../support/doc-blocks.js';

// 391-01 (phase 391) — the quickstart walkthrough is executed as written. Its
// `sh` blocks run in order, its `markdown` block is the DRAFT, and its untagged
// blocks are the outputs a reader is told to expect.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const guide = readFileSync(join(ROOT, 'docs/quickstart.md'), 'utf8').replace(/\r\n/g, '\n');
const walkthrough = sectionBetween(guide, '## Step 1', '## Claude Code surface');
const blocks = fencedBlocks(walkthrough);
const flat = (text: string): string => text.replace(/^> ?/gm, '').replace(/\s+/g, ' ');

const DRAFT_PATH = '.cadence/phases/01-add-greeting/01-01-DRAFT.md';

interface Ran extends RunResult {
  command: string;
}
interface Sample {
  command: string;
  lines: string[];
  output: string[];
}

const trimmed = (text: string): string[] =>
  text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');

describe('docs/quickstart.md walkthrough (391-01)', () => {
  let repo: Fixture;
  let failure: Ran | null = null;
  let status: RunResult;
  let projectDir = '';
  const ran: Ran[] = [];
  const samples: Sample[] = [];

  beforeAll(async () => {
    repo = await tempRepo();
    const shell = new DocShell(repo.root);
    let last: Ran | null = null;
    for (const block of blocks) {
      if (block.lang === 'markdown') {
        shell.write(DRAFT_PATH, block.body + '\n');
      } else if (block.lang === 'sh') {
        for (const step of shellSteps(block.body)) {
          const result = await shell.step(step);
          last = null;
          if (result === null || step.kind !== 'run') continue;
          last = { ...result, command: `${step.bin} ${step.args.join(' ')}` };
          ran.push(last);
          if (result.code !== 0) failure ??= last;
        }
      } else if (block.lang === '') {
        if (last === null || !last.command.startsWith('cadence ')) {
          throw new Error(`output block does not follow a cadence command:\n${block.body}`);
        }
        samples.push({
          command: last.command,
          lines: trimmed(block.body).filter((l) => !l.includes('…')),
          output: trimmed(last.stdout + '\n' + last.stderr),
        });
      } else {
        throw new Error(`unrecognized block language: ${block.lang}`);
      }
    }
    status = await shell.run('git', ['status', '--short']);
    projectDir = shell.cwd;
  });

  afterAll(async () => {
    await repo.cleanup();
  });

  it('391-01/AC-1: the commands exit 0, settle prints Settled 01-01, and the tree ends clean', () => {
    expect(failure).toBeNull();
    const settle = ran.find((r) => r.command === 'cadence settle run --auto');
    expect(settle?.stdout).toContain('Settled 01-01');
    expect(status).toMatchObject({ code: 0, stdout: '' });
  });

  it('391-01/AC-1: the route uses no bypass, force or hand verdict', () => {
    const commands = ran.map((r) => r.command).filter((c) => c.startsWith('cadence '));
    expect(commands.length).toBeGreaterThanOrEqual(8);
    expect(commands.filter((c) => /--force|--allow-|-bypass|--ac\b/.test(c))).toEqual([]);
  });

  it('391-01/AC-1: no typed line holds a "!", which bash and zsh expand inside double quotes', () => {
    const typed = blocks.filter((b) => b.lang === 'sh').flatMap((b) => typedLines(b.body));
    expect(typed.length).toBeGreaterThan(8);
    expect(typed.filter((l) => l.includes('!'))).toEqual([]);
  });

  it('391-01/AC-1: a line the walkthrough runner does not know is an error, not a skip', () => {
    expect(() => shellSteps('npm install jest')).toThrow(/unrecognized line/);
    // Text a real shell would expand, and a fence style the reader would miss.
    expect(() => shellSteps('cadence status --notes "$HOME"')).toThrow(/expands/);
    expect(() => shellSteps('git commit -m "add `greet`"')).toThrow(/expands/);
    expect(shellSteps("git commit -m 'costs $5'")).toEqual([
      { kind: 'run', bin: 'git', args: ['commit', '-m', 'costs $5'] },
    ]);
    expect(() => fencedBlocks('~~~sh\ncadence bogus\n~~~')).toThrow(/not read/);
    expect(() => fencedBlocks('> ```sh\n> cadence bogus\n> ```')).toThrow(/not read/);
  });

  it('391-01/AC-1: an inherited GIT_DIR does not redirect the git commands', async () => {
    const before = process.env.GIT_DIR;
    process.env.GIT_DIR = join(repo.root, 'elsewhere.git');
    try {
      const shell = new DocShell(repo.root);
      shell.cwd = join(repo.root, 'projects');
      const r = await shell.run('git', ['rev-parse', '--git-dir']);
      expect(r.stderr).not.toContain('elsewhere.git');
      expect(r.code).not.toBe(0); // the temp directory is not inside a repository
    } finally {
      if (before === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = before;
    }
  });

  it('391-01/AC-2: no command prints a notice the guide would have to explain', () => {
    expect(ran.filter((r) => /skipped:|anomaly|refused/.test(r.stdout + r.stderr))).toEqual([]);
  });

  it('391-01/AC-2: the sample outputs appear in the real output, in order', () => {
    const missing: string[] = [];
    for (const sample of samples) {
      let from = 0;
      for (const line of sample.lines) {
        const at = sample.output.indexOf(line, from);
        if (at < 0) missing.push(`${sample.command}: ${line}`);
        else from = at + 1;
      }
    }
    expect(missing).toEqual([]);
  });

  it('391-01/AC-2: the comparison covers the lines a reader relies on', () => {
    const shown = (prefix: string): string[][] =>
      samples.filter((s) => s.command.startsWith(prefix)).map((s) => s.lines);
    expect(shown('cadence init')[0]).toContain('test command  npm test');
    expect(shown('cadence draft check')[0]).toEqual(['coherence: OK']);
    expect(shown('cadence build task')[0]).toEqual(['Recorded T1: DONE']);
    expect(shown('cadence settle')[0]).toEqual(['Settled 01-01']);
    const statuses = shown('cadence status');
    expect(statuses[statuses.length - 1]).toEqual(
      expect.arrayContaining(['last settled: 01-add-greeting', 'NEXT: cadence draft new --title "..."']),
    );
  });

  it('391-01/AC-3: the guide explains the prompts, the test ids, mock, the shell and the artifacts', () => {
    const text = flat(walkthrough);
    expect(text).toMatch(/In a terminal, `cadence init` asks which verifier provider to use, then whether to enable the other verifier gates\. Press Enter at both to keep `mock`/);
    expect(text).toMatch(/settle looks for `01-01\/AC-1` and `01-01\/AC-2` in the test titles/i);
    expect(text).toMatch(/`mock`[^.]*placeholder[^.]*not real verification/);
    expect(text).toMatch(/<< 'EOF'` commands in this guide need a POSIX shell: macOS, Linux, or Git Bash on Windows\./);
    expect(text).toMatch(/`settle` writes four phase artifacts/);
    for (const f of ['SUMMARY.md', 'SUMMARY.json', 'RETRO.md', 'RETRO.json']) {
      expect(text).toContain(`| \`01-01-${f}\` |`);
      expect(existsSync(join(projectDir, dirname(DRAFT_PATH), `01-01-${f}`)), f).toBe(true);
    }
    expect(text).not.toContain('The toy repo in this guide skips git for brevity');
  });

  it('391-01/AC-3: Prerequisites names git and the identity its commits need', () => {
    const text = flat(sectionBetween(guide, '## Prerequisites', '## First real phase'));
    expect(text).toMatch(/\*\*Git\*\*[^.]*`user\.name` and `user\.email`/);
  });

  it('391-01/AC-3: the walkthrough and the --demo example use different folders, made with mkdir -p', () => {
    const folder = (list: { lang: string; body: string }[], marker: string): string | undefined => {
      const block = list.find((b) => b.lang === 'sh' && b.body.includes('mkdir') && b.body.includes(marker));
      return /^mkdir -p (\S+)$/m.exec(block?.body ?? '')?.[1];
    };
    const mine = folder(blocks, 'git init');
    const demo = folder(fencedBlocks(guide), 'cadence init --demo');
    expect(mine).toMatch(/^~\/projects\/\S+$/);
    expect(demo).toMatch(/^~\/projects\/\S+$/);
    expect(mine).not.toBe(demo);
  });
});
