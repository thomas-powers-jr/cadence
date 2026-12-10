// packages/core/tests/hooks/session-start-handoff.test.ts
//
// Phase 366 (T2): the SessionStart banner names the freshest SESSION handoff
// (rec-20261210-002, D-CH). BANNER is phase 345's BEFORE_BANNER: the banner
// for the fixture repo with no handoff line and no pre-compaction line.
import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { defaultConfig, emptyState, type CadenceState, type HookContext } from '@thomas-powers-jr/cadence-types';
import { handleSessionStart } from '../../src/hooks/handlers.js';
import { HookDispatcher } from '../../src/hooks/dispatcher.js';
import { planPrecompactRecord } from '../../src/handoff/precompact.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli', 'index.js');
const BANNER =
  'CADENCE session resumed.\nProject: fixture\nLoop position: IDLE\nActive phase: (none — loop is IDLE)\nActive draft: (none)\n';
const AC1_LINE =
  'Session handoff: .cadence/handoff/SESSION-2026-11-01-fixture.md (label: fixture, generated_at: 2026-11-01T10:00:00.000Z) — cadence resume replays it';

const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0)) await rm(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => undefined);
});

function sessionDoc(frontMatter: string[], body: string[] = ['## Next action', 'keep going.']): string {
  return ['---', ...frontMatter, '---', '', ...body, ''].join('\n');
}

async function makeRepo(opts: { handoffDir?: boolean; state?: CadenceState } = {}): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'cadence-366-banner-')));
  roots.push(root);
  if (opts.handoffDir !== false) await mkdir(join(root, '.cadence', 'handoff'), { recursive: true });
  await mkdir(join(root, '.cadence', 'phases'), { recursive: true });
  await writeFile(join(root, '.cadence', 'config.json'), JSON.stringify(defaultConfig, null, 2));
  await writeFile(join(root, '.cadence', 'state.json'), JSON.stringify(opts.state ?? emptyState('fixture'), null, 2));
  return root;
}

async function writeAc1Doc(root: string): Promise<void> {
  await writeFile(
    join(root, '.cadence', 'handoff', 'SESSION-2026-11-01-fixture.md'),
    sessionDoc(['cadence_handoff: 2', 'generated_at: 2026-11-01T10:00:00.000Z', 'label: fixture', 'loop_position: IDLE']),
  );
}

function hook(cwd: string): Promise<{ stdout: string; code: number }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, 'hook', 'session-start'], { cwd });
    let stdout = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.on('exit', (code) => resolve({ stdout, code: code ?? 0 }));
    p.stdin.end('{}');
  });
}

function dispatch(root: string) {
  return new HookDispatcher(root).dispatch('session-start', { cwd: root, event: 'session-start' });
}

describe('366-01: SessionStart names the freshest SESSION handoff', () => {
  it('366-01/AC-1: the hook prints the banner followed by the handoff line and exits 0', async () => {
    const root = await makeRepo();
    await writeAc1Doc(root);
    const r = await hook(root);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(`${BANNER}${AC1_LINE}\n`);
  });

  it('366-01/AC-2: on a generated_at tie the banner names the lastHandoff doc', async () => {
    const state = emptyState('fixture');
    state.session.lastHandoff = 'SESSION-2026-11-01-a.md';
    const root = await makeRepo({ state });
    const at = 'generated_at: 2026-11-01T10:00:00.000Z';
    await writeFile(join(root, '.cadence', 'handoff', 'SESSION-2026-11-01-a.md'), sessionDoc(['cadence_handoff: 2', at, 'label: a']));
    await writeFile(join(root, '.cadence', 'handoff', 'SESSION-2026-11-01-b.md'), sessionDoc(['cadence_handoff: 2', at, 'label: b']));
    const r = await dispatch(root);
    expect(r.contextPayload?.split('\n').at(-1)).toBe(
      'Session handoff: .cadence/handoff/SESSION-2026-11-01-a.md (label: a, generated_at: 2026-11-01T10:00:00.000Z) — cadence resume replays it',
    );
  });

  it('366-01/AC-3: a body-only label line is ignored', async () => {
    const root = await makeRepo();
    await writeFile(
      join(root, '.cadence', 'handoff', 'SESSION-2026-11-02-nolabel.md'),
      sessionDoc(['cadence_handoff: 2', 'generated_at: 2026-11-02T08:00:00.000Z'], ['## Notes', 'label: decoy']),
    );
    const r = await dispatch(root);
    expect(r.contextPayload?.split('\n').at(-1)).toBe(
      'Session handoff: .cadence/handoff/SESSION-2026-11-02-nolabel.md (generated_at: 2026-11-02T08:00:00.000Z) — cadence resume replays it',
    );
  });

  it('366-01/AC-4: with no SESSION doc the hook prints exactly the banner', async () => {
    const r = await hook(await makeRepo());
    expect(r.code).toBe(0);
    expect(r.stdout).toBe(BANNER);
  });

  it('366-01/AC-5: a failed lookup adds nothing and the hook still succeeds', async () => {
    const root = await makeRepo({ handoffDir: false });
    await writeFile(join(root, '.cadence', 'handoff'), 'not a directory');
    const r = await dispatch(root);
    expect(r.ok).toBe(true);
    expect(r.contextPayload).toBe(BANNER.slice(0, -1));
  });

  it('366-01/AC-6: the handoff line comes before the pre-compaction line', async () => {
    const root = await makeRepo();
    await writeAc1Doc(root);
    const plan = planPrecompactRecord({
      now: new Date('2026-11-02T09:00:00.000Z'),
      trigger: 'auto',
      payloadKeys: [],
      loop: null,
      git: null,
    });
    await mkdir(join(root, '.cadence', 'local', 'precompact'), { recursive: true });
    await writeFile(join(root, '.cadence', 'local', 'precompact', plan.fileName), plan.content);
    const r = await hook(root);
    expect(r.stdout.split('\n').slice(-3, -1)).toStrictEqual([
      AC1_LINE,
      `Pre-compaction record: .cadence/local/precompact/${plan.fileName} (trigger: auto, 2026-11-02T09:00:00.000Z) — newer than any SESSION handoff`,
    ]);
  });

  it('366-01: handleSessionStart puts the handoff line after the draft lines and before the pre-compaction line', async () => {
    const ctx: HookContext = { cwd: '/repo', event: 'session-start' };
    const state = emptyState('demo');
    const base = (await handleSessionStart(ctx, state, null)).contextPayload ?? '';
    expect((await handleSessionStart(ctx, state, null, null, null)).contextPayload).toBe(base);
    const r = await handleSessionStart(
      ctx,
      state,
      null,
      { path: '.cadence/local/precompact/PRECOMPACT-x.md', trigger: 'manual', generatedAt: '2026-11-02T09:00:00.000Z' },
      { path: '.cadence/handoff/SESSION-x.md', label: null, generatedAt: null },
    );
    expect(r.contextPayload).toBe(
      `${base}\nSession handoff: .cadence/handoff/SESSION-x.md — cadence resume replays it\nPre-compaction record: .cadence/local/precompact/PRECOMPACT-x.md (trigger: manual, 2026-11-02T09:00:00.000Z) — newer than any SESSION handoff`,
    );
  });
});
