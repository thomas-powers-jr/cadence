import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { renderDemoDraft } from '../../src/init/demo-draft.js';
import { DocShell, shellSteps } from '../support/doc-blocks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CADENCE_CLI = join(__dirname, '../../dist/cli/index.js');

function run(
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv = {},
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], {
      cwd,
      env: { ...process.env, ...env },
    });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('close', (code) => resolve({ stdout, stderr, code: code ?? 0 }));
  });
}

let active: Fixture | null = null;
afterEach(async () => { if (active) { await active.cleanup(); active = null; } });

const DEMO_DRAFT = join('.cadence', 'phases', '01-demo', '01-01-DRAFT.md');

describe('cadence init --demo (phase 109, rec-20260617-002)', () => {
  it('AC-1: --demo leaves a ready-to-approve demo phase in DRAFT', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo', '--demo'], active.root);
    expect(r.code).toBe(0);
    expect(existsSync(join(active.root, DEMO_DRAFT))).toBe(true);
    const state = JSON.parse(
      readFileSync(join(active.root, '.cadence/state.json'), 'utf8'),
    );
    expect(state.loopPosition).toBe('DRAFT');
    expect(r.stdout).toMatch(/Demo phase ready/);
    expect(r.stdout).toMatch(/cadence draft approve 01-demo 01/);
  });

  it('AC-2: the seeded DRAFT carries Objective + AC-1 + T1 (no hand-edit)', async () => {
    active = await tempRepo();
    await run(['init', '--name=demo', '--demo'], active.root);
    const draft = readFileSync(join(active.root, DEMO_DRAFT), 'utf8');
    expect(draft).toMatch(/## Objective/);
    expect(draft).not.toMatch(/_\(one sentence\)_/); // not a placeholder
    expect(draft).toMatch(/### AC-1:/);
    expect(draft).toMatch(/### T1:/);
    expect(draft).toMatch(/done: AC-1/);
  });

  it('AC-3: renderDemoDraft is init --demo\'s single-source renderer', () => {
    // renderDemoDraft is the one source for the init --demo seed; assert its shape.
    const { id, content } = renderDemoDraft('00-demo', '01');
    expect(id).toBe('00-01');
    expect(content).toMatch(/### AC-1:/);
    expect(content).toMatch(/### T1:/);
    // Phase 129: the tutorial intentionally no longer shares this template — it
    // owns a separate `renderSumDraft` so it can stage a genuinely test-verifiable
    // AC. init --demo stays the sole consumer of renderDemoDraft.
    const tutSrc = readFileSync(
      join(__dirname, '../../src/cli/commands/tutorial.ts'),
      'utf8',
    );
    expect(tutSrc).not.toMatch(/renderDemoDraft/);
    expect(tutSrc).toMatch(/renderSumDraft/);
  });

  it('AC-4: init without --demo seeds no demo phase and stays IDLE', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo'], active.root);
    expect(r.code).toBe(0);
    expect(existsSync(join(active.root, '.cadence/phases/01-demo'))).toBe(false);
    const state = JSON.parse(
      readFileSync(join(active.root, '.cadence/state.json'), 'utf8'),
    );
    expect(state.loopPosition).toBe('IDLE');
    expect(r.stdout).not.toMatch(/Demo phase ready/);
  });

  it('AC-5: the seeded loop settles clean end-to-end', async () => {
    active = await tempRepo();
    const init = await run(['init', '--name=demo', '--demo'], active.root);
    expect(init.code).toBe(0);

    // Phase 391: run exactly what init printed, on the config init wrote. This
    // test used to relax gates.evidenceFloor first, which hid that the printed
    // settle command was refused for a real user.
    const shell = new DocShell(active.root);
    for (const step of shellSteps(printedDemoCommands(init.stdout).join('\n'))) {
      const r = await shell.step(step);
      if (r !== null) expect(r).toMatchObject({ code: 0 });
    }
    expect(
      existsSync(join(active.root, '.cadence/phases/01-demo/01-01-SUMMARY.md')),
    ).toBe(true);
  });
});

/** The indented command lines under init's "Demo phase ready" heading. */
function printedDemoCommands(stdout: string): string[] {
  const lines = stdout.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === 'Demo phase ready');
  const end = lines.findIndex((l, i) => i > start && l.trim() === '');
  return lines.slice(start, end).filter((l) => l.startsWith('    ')).map((l) => l.trim());
}

describe('cadence init --demo settles with init defaults (391-01)', () => {
  const BYPASS_REASON = 'demo has no test, checked by hand';

  it('391-01/AC-4: the printed commands are the four demo steps and they settle', async () => {
    active = await tempRepo();
    const shell = new DocShell(active.root);
    writeFileSync(join(active.root, 'hello.txt'), 'mine\n'); // a file the user already had
    expect((await shell.run('git', ['init'])).code).toBe(0);
    const init = await shell.run('cadence', ['init', '--demo']);
    expect(init.code).toBe(0);

    const commands = printedDemoCommands(init.stdout);
    expect(commands).toEqual([
      'cadence draft approve 01-demo 01',
      'echo "Hello, loop" > cadence-demo.txt',
      'cadence done T1',
      `cadence settle run --ac AC-1=pass --evidence-floor-bypass "AC-1:${BYPASS_REASON}"`,
    ]);

    let last = '';
    for (const step of shellSteps(commands.join('\n'))) {
      const r = await shell.step(step);
      if (r === null) continue;
      expect(r).toMatchObject({ code: 0 });
      expect(r.stderr).not.toContain('coherence-warn'); // 391-01/AC-5
      last = r.stdout;
    }
    expect(last).toContain('Settled 01-01');
    expect(readFileSync(join(active.root, 'cadence-demo.txt'), 'utf8')).toBe('Hello, loop\n');
    expect(readFileSync(join(active.root, 'hello.txt'), 'utf8')).toBe('mine\n');

    const summary = JSON.parse(
      readFileSync(join(active.root, '.cadence/phases/01-demo/01-01-SUMMARY.json'), 'utf8'),
    ) as { gateBypasses: { gate: string; reason: string }[] };
    expect(summary.gateBypasses).toEqual([
      expect.objectContaining({ gate: 'evidence-floor:AC-1', reason: BYPASS_REASON }),
    ]);
  });

  it('391-01/AC-4: the printed block says the demo has no test and the bypass is recorded', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo', '--demo'], active.root);
    const block = r.stdout.slice(r.stdout.indexOf('Demo phase ready')).split(/\r?\n\s*\r?\n/)[0] ?? '';
    const text = block.replace(/\s+/g, ' ');
    expect(text).toMatch(/demo has no test/i);
    expect(text).toMatch(/bypass[^.]*recorded/);
  });

  it('391-01/AC-5: the seeded DRAFT passes draft check, has a stop: line and asks for cadence-demo.txt', async () => {
    active = await tempRepo();
    expect((await run(['init', '--name=demo', '--demo'], active.root)).code).toBe(0);
    const check = await run(['draft', 'check', DEMO_DRAFT], active.root);
    expect(check).toMatchObject({ code: 0, stderr: '' });
    expect(check.stdout.trim()).toBe('coherence: OK');

    const draft = readFileSync(join(active.root, DEMO_DRAFT), 'utf8');
    expect(draft).toMatch(/### T1:[\s\S]*\n- stop: \S/);
    expect(/### AC-1:[\s\S]*?\nThen ([^\n]+)/.exec(draft)?.[1]).toContain('cadence-demo.txt');
    expect(draft).not.toMatch(/tutorial/i);
  });

  it('391-01/AC-5: approving the seeded DRAFT prints no coherence-warn', async () => {
    active = await tempRepo();
    expect((await run(['init', '--name=demo', '--demo'], active.root)).code).toBe(0);
    const approve = await run(['draft', 'approve', '01-demo', '01'], active.root);
    expect(approve.code).toBe(0);
    expect(approve.stderr).not.toContain('coherence-warn');
  });
});

// Phase 135 (rec-20260701-005 / audit F5): --demo left the loop in DRAFT but
// init still printed the generic "Your first loop" block (step 1: draft new)
// and the "Hand it to your AI agent" block/agent prompt — both refuse
// immediately (loopPosition is DRAFT) if followed, conflicting with the
// correct "Demo phase ready" instructions printed right below them.
describe('cadence init --demo next-step suppression (phase 135, rec-20260701-005)', () => {
  it('AC-1: --demo suppresses the generic "Your first loop" block', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo', '--demo'], active.root);
    expect(r.code).toBe(0);
    expect(r.stdout).not.toMatch(/Your first loop/);
    expect(r.stdout).not.toMatch(/cadence draft new --title "Fix login timeout"/);
  });

  it('AC-2: --demo suppresses the "Hand it to your AI agent" block', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo', '--demo'], active.root);
    expect(r.stdout).not.toMatch(/Hand it to your AI agent/);
    expect(r.stdout).not.toMatch(/Reprint with your goal/);
  });

  it('AC-3: --demo still prints the "Demo phase ready" instructions', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo', '--demo'], active.root);
    expect(r.stdout).toMatch(/Demo phase ready/);
    expect(r.stdout).toMatch(/cadence draft approve 01-demo 01/);
    expect(r.stdout).toMatch(/cadence done T1/);
    expect(r.stdout).toMatch(/cadence settle run --ac AC-1=pass/);
  });

  it('AC-4: without --demo, both generic blocks still print unchanged', async () => {
    active = await tempRepo();
    const r = await run(['init', '--name=demo'], active.root);
    expect(r.stdout).toMatch(/Your first loop/);
    expect(r.stdout).toMatch(/cadence draft new --title "Fix login timeout"/);
    expect(r.stdout).toMatch(/Hand it to your AI agent/);
    expect(r.stdout).not.toMatch(/Demo phase ready/);
  });
});
