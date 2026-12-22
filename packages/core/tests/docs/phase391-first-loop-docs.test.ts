import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { demoCommands } from '../../src/init/demo-draft.js';
import { DocShell, fencedBlocks, sectionBetween, shellSteps, shellWords } from '../support/doc-blocks.js';

// 391-01 (phase 391) — the other two first loops the docs offer: the
// `init --demo` route and the README's bugfix example.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

const READMES = ['README.md', 'packages/core/README.md'];
const DEMO_BLOCK_DOCS = [...READMES, 'docs/quickstart.md'];
const DEMO_DOCS = [...DEMO_BLOCK_DOCS, 'docs/reference/commands.md'];
const HAND_VERDICT = 'settle run --ac AC-1=pass';

function blockWith(rel: string, marker: string): string {
  const found = fencedBlocks(read(rel)).filter((b) => b.lang === 'sh' && b.body.includes(marker));
  expect(found, `${rel}: blocks with ${marker}`).toHaveLength(1);
  return found[0]!.body;
}

describe('docs: the init --demo route (391-01)', () => {
  it.each(DEMO_BLOCK_DOCS)('391-01/AC-6: %s shows the four commands init prints, in order', (rel) => {
    const lines = blockWith(rel, 'cadence init --demo').split('\n');
    const from = lines.findIndex((l) => l.startsWith('cadence init --demo'));
    expect(lines.slice(from + 1)).toEqual(demoCommands('01-demo', '01'));
  });

  it('391-01/AC-6: commands.md shows the settle command init prints', () => {
    const settle = demoCommands('01-demo', '01')[3]!;
    expect(settle).toMatch(/^cadence settle run --ac AC-1=pass --evidence-floor-bypass "AC-1:/);
    expect(read('docs/reference/commands.md')).toContain(`\`${settle}\``);
  });

  it.each(DEMO_DOCS)('391-01/AC-6: %s says the demo has no test', (rel) => {
    expect(flat(read(rel))).toMatch(/the demo has no test/i);
  });

  it.each(DEMO_DOCS)('391-01/AC-6: %s offers no bare hand verdict', (rel) => {
    // Flattened, so a command wrapped across two lines still counts.
    const bare = flat(read(rel)).split(HAND_VERDICT).slice(1).filter((rest) => !rest.startsWith(' --evidence-floor-bypass'));
    // `cadence status` prints one generic hint, which the quickstart shows verbatim.
    const isGuide = rel === 'docs/quickstart.md';
    expect(bare).toHaveLength(isGuide ? 1 : 0);
    if (isGuide) expect(read(rel)).toMatch(/^NEXT: cadence build task .* OR {2}cadence settle run --ac AC-1=pass$/m);
  });
});

describe("docs: the README's first real phase (391-01)", () => {
  let active: Fixture | null = null;
  afterEach(async () => {
    if (active) {
      await active.cleanup();
      active = null;
    }
  });

  const IDS = ['01-01/AC-1', '01-01/AC-2', '01-01/AC-3'];
  const cadenceLines = (rel: string): string[] =>
    blockWith(rel, '--template bugfix')
      .split('\n')
      .filter((l) => l.startsWith('cadence '))
      .map((l) => shellWords(l).join(' '));

  it("391-01/AC-7: the README's commands refuse without tests and settle with them", async () => {
    active = await tempRepo();
    const shell = new DocShell(active.root);
    shell.write('package.json', '{ "name": "app", "version": "1.0.0", "scripts": { "test": "node --test" } }\n');
    expect((await shell.run('git', ['init'])).code).toBe(0);

    const settles: { code: number; stdout: string; stderr: string }[] = [];
    for (const step of shellSteps(blockWith('README.md', '--template bugfix'))) {
      if (step.kind !== 'run') throw new Error(`unexpected ${step.kind} step in the README block`);
      const r = await shell.run(step.bin, step.args);
      if (step.args.join(' ') === 'settle run --auto') {
        settles.push(r);
        if (settles.length === 1) {
          shell.write(
            'login.test.js',
            [
              "const { test } = require('node:test');",
              "const assert = require('node:assert');",
              ...IDS.map((id) => `test('${id} holds', () => { assert.strictEqual(1 + 1, 2); });`),
              '',
            ].join('\n'),
          );
        }
      } else {
        expect(r, step.args.join(' ')).toMatchObject({ code: 0 });
      }
    }
    expect(settles.map((s) => s.code)).toEqual([1, 0]);
    for (const id of IDS) expect(settles[0]?.stderr).toContain(`${id} has no linked test`);
    expect(settles[1]?.stdout).toContain('Settled 01-01');
  });

  it('391-01/AC-7: both READMEs list the same commands and name the three ids', () => {
    expect(cadenceLines('packages/core/README.md')).toEqual(cadenceLines('README.md'));
    for (const rel of READMES) {
      const block = blockWith(rel, '--template bugfix');
      expect(IDS.filter((id) => !block.includes(id)), rel).toEqual([]);
    }
  });

  it.each(READMES)('391-01/AC-7: %s says settle needs a test command and init may ask', (rel) => {
    const lines = read(rel).split('\n');
    const at = lines.findIndex((l) => l.includes('--template bugfix'));
    // To the next heading; a `# comment` inside the block is not one.
    const end = lines.findIndex((l, i) => i > at && /^#{2,} /.test(l));
    expect(flat(lines.slice(at, end).join('\n'))).toMatch(/settle needs a test command/i);
    expect(flat(read(rel))).not.toMatch(/\b(?:asks?|prompts?)(?: you)?(?: for)? nothing\b/i);
    expect(flat(read(rel))).toMatch(/press Enter at both prompts to keep `mock`/);
  });

  it("391-01/AC-7: the quickstart's First real phase names a qualified id and the test command", () => {
    const text = flat(sectionBetween(read('docs/quickstart.md'), '## First real phase', '## More ways to try it'));
    expect(text).toMatch(/`01-01\/AC-1`[^.]*title of a test/);
    expect(text).toMatch(/settle needs a test command/i);
  });
});
