import { afterEach, describe, expect, it } from 'vitest';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Test-only import by relative SOURCE path, as stop-gate-cli.test.ts does: the
// SESSION docs come from core's REAL renderer.
import { renderSession } from '../../core/src/handoff/render-session.js';
import type { SessionRenderInput } from '../../core/src/handoff/render-session.js';
import { checkpointReadingPath } from '../src/sensor.js';
import { checkpointStatePath } from '../src/state.js';
import { decideStop, DEFAULT_STOP_OPTIONS, runStopGate } from '../src/stop-gate.js';

/**
 * Phase 368 (rec-20261210-003): an invalid handoff doc left unchanged after a
 * block must still reach the block ceiling. Before 368 the `written -> armed`
 * round trip moved `since` past the doc's mtime, so the next stop found no doc
 * and passed silently, forever, without a force-release.
 */

const INPUT: SessionRenderInput = {
  generatedAt: '2026-12-10T09:00:00.000Z',
  label: 'stop-gate-ceiling',
  packet: {
    schemaVersion: 1,
    scope: 'handoff',
    generatedAt: '2026-12-10T09:00:00.000Z',
    loop: { present: true, loopPosition: 'BUILD', activePhase: '368-x', activeDraft: null, tier: 'standard' },
    recommendations: [],
    assumptions: [],
    decisions: [],
    files: [],
    totals: { recommendations: 0, assumptions: 0, decisions: 0, files: 0, recommendationsOmitted: 0 },
  },
  git: {
    available: true,
    branch: 'main',
    dirty: false,
    ahead: 0,
    behind: 0,
    head: 'abc1234',
    recentCommits: 'abc1234 feat: x',
    diffStat: ' 1 file changed',
    fetched: true,
  },
  contextPacketPath: '.cadence/intelligence/context/handoff.json',
};

const RENDERED = renderSession(INPUT);

function fillMarkers(doc: string, keep: readonly string[] = []): string {
  let current = '(preamble)';
  return doc
    .split('\n')
    .map((line) => {
      const heading = /^## (.+)$/.exec(line);
      if (heading) {
        current = ((heading[1] ?? '').split('·')[0] ?? '').trim();
        return line;
      }
      if (!(line.includes('<!--') && line.includes('FILL IN')) || keep.includes(current)) return line;
      return current === 'Open decisions' ? 'None.' : `- Narrative written for ${current}.`;
    })
    .join('\n');
}

const VALID = fillMarkers(RENDERED);
const INVALID = fillMarkers(RENDERED, ['What landed this session', 'Next action']);
const INVALID_EDITED = fillMarkers(RENDERED, ['Next action']);
const DOC_NAME = 'SESSION-2026-12-10-1000-ceiling.md';

const at = (hms: string): Date => new Date(`2026-12-10T${hms}.000Z`);

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function newProject(): string {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'checkpoint-ceiling-')));
  roots.push(root);
  const project = join(root, 'project');
  mkdirSync(join(project, '.cadence'), { recursive: true });
  return project;
}

function seedStore(project: string, record: Record<string, unknown>): void {
  mkdirSync(join(project, '.cadence', 'checkpoint'), { recursive: true });
  writeFileSync(checkpointStatePath(project), `${JSON.stringify(record, null, 2)}\n`);
}

function storeJson(project: string): Record<string, unknown> {
  return JSON.parse(readFileSync(checkpointStatePath(project), 'utf8')) as Record<string, unknown>;
}

function writeReading(project: string, usedPercentage: number, ts: string): void {
  mkdirSync(join(project, '.cadence', 'checkpoint'), { recursive: true });
  const reading = {
    used_percentage: usedPercentage,
    unknown: false,
    absolute: null,
    exceeds_200k_tokens: false,
    current_dir: null,
    project_dir: null,
    ts,
  };
  writeFileSync(checkpointReadingPath(project), `${JSON.stringify(reading, null, 2)}\n`);
}

function writeDoc(project: string, text: string, mtime: Date): void {
  const dir = join(project, '.cadence', 'handoff');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, DOC_NAME);
  writeFileSync(path, text);
  utimesSync(path, mtime, mtime);
}

function stopPayload(cwd: string, stopHookActive: boolean): string {
  return JSON.stringify({
    session_id: 'stop-gate-ceiling-test',
    transcript_path: join(cwd, 'transcript.jsonl'),
    cwd,
    permission_mode: 'default',
    hook_event_name: 'Stop',
    stop_hook_active: stopHookActive,
  });
}

async function stop(
  project: string,
  stopHookActive: boolean,
  now: Date,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runStopGate({
    argv: [],
    stdin: [Buffer.from(stopPayload(project, stopHookActive), 'utf8')],
    stdout: { write: (chunk: string) => out.push(chunk) },
    stderr: { write: (chunk: string) => err.push(chunk) },
    now: () => now,
  });
  return { code, stdout: out.join(''), stderr: err.join('') };
}

/** AC-1's opening: armed at 10:00:00 by a stop at 85%, then a 10:01:00 block on the invalid doc (chain of 2). */
async function armThenBlockOnce(project: string): Promise<void> {
  writeReading(project, 85, '2026-12-10T09:59:55.000Z');
  const armed = await stop(project, false, at('10:00:00'));
  expect(JSON.parse(armed.stdout)).toMatchObject({ decision: 'block' });
  expect(storeJson(project)).toMatchObject({ state: 'armed', blocks: 1, armedAt: '2026-12-10T10:00:00.000Z' });

  writeDoc(project, INVALID, at('10:00:30'));
  const first = await stop(project, true, at('10:01:00'));
  expect(first.code).toBe(0);
  expect(first.stderr).toBe('');
  const block = JSON.parse(first.stdout) as { decision: string; reason: string };
  expect(block.decision).toBe('block');
  expect(block.reason).toContain('What landed this session');
  expect(storeJson(project)).toMatchObject({ state: 'armed', blocks: 2, armedAt: '2026-12-10T10:00:00.000Z' });
}

describe('checkpoint stop-gate: the ceiling sees an unchanged invalid doc (phase 368)', () => {
  it('368-01/AC-1: an unchanged invalid doc blocks at 10:01:00 and is force-released at the ceiling at 10:02:00', async () => {
    const project = newProject();
    await armThenBlockOnce(project);

    const second = await stop(project, true, at('10:02:00'));
    expect(second.code).toBe(0);
    expect(second.stderr).toBe('');
    const release = JSON.parse(second.stdout) as Record<string, unknown>;
    expect(Object.keys(release)).toEqual(['systemMessage']);
    expect(release['systemMessage']).toContain('released this stop at the block ceiling of 3');
    expect(storeJson(project)).toEqual({
      state: 'settled',
      since: '2026-12-10T10:02:00.000Z',
      forced: true,
      forcedAt: '2026-12-10T10:02:00.000Z',
      lastForcedAt: '2026-12-10T10:02:00.000Z',
    });
  });

  it('368-01/AC-2: an edited but still invalid doc is force-released at the ceiling', async () => {
    const project = newProject();
    await armThenBlockOnce(project);

    writeDoc(project, INVALID_EDITED, at('10:01:30'));
    const second = await stop(project, true, at('10:02:00'));
    expect((JSON.parse(second.stdout) as { systemMessage: string }).systemMessage).toContain(
      'released this stop at the block ceiling of 3',
    );
    expect(storeJson(project)).toMatchObject({ state: 'settled', lastForcedAt: '2026-12-10T10:02:00.000Z' });
  });

  it('368-01/AC-3: a doc that becomes valid settles with no force-release keys', async () => {
    const project = newProject();
    await armThenBlockOnce(project);

    writeDoc(project, VALID, at('10:01:30'));
    const second = await stop(project, true, at('10:02:00'));
    expect(second.stdout).toBe('');
    expect(second.stderr).toBe('');
    expect(storeJson(project)).toEqual({ state: 'settled', since: '2026-12-10T10:02:00.000Z' });
  });

  it('368-01/AC-4: on a fresh turn an unchanged invalid doc stays silent, the store armed with no blocks key', async () => {
    const project = newProject();
    await armThenBlockOnce(project);

    const fresh = await stop(project, false, at('10:05:00'));
    expect(fresh.stdout).toBe('');
    expect(fresh.stderr).toBe('');
    const store = storeJson(project);
    expect(store['state']).toBe('armed');
    expect('blocks' in store).toBe(false);
    expect(store['armedAt']).toBe('2026-12-10T10:00:00.000Z');
  });

  it('368-01/AC-4: a not-new invalid doc on a fresh turn plans what no doc plans (pure)', () => {
    const machine = { state: 'armed' as const, since: '2026-12-10T10:01:00.000Z', instructed: true, blocks: 2 };
    const base = { machine, reading: null, stopHookActive: false, now: at('10:05:00') };
    const withStaleDoc = decideStop({ ...base, handoffDoc: INVALID, handoffDocIsNew: false }, DEFAULT_STOP_OPTIONS);
    const withNoDoc = decideStop({ ...base, handoffDoc: null }, DEFAULT_STOP_OPTIONS);
    expect(withStaleDoc).toEqual(withNoDoc);
    expect(withStaleDoc.stdout).toBeNull();
  });

  it('368-01/AC-6: a pre-368 store without armedAt keeps the old since cutoff and its bytes', async () => {
    const project = newProject();
    seedStore(project, { state: 'armed', since: '2026-12-10T10:01:00.000Z', instructed: true, blocks: 2 });
    writeDoc(project, INVALID, at('10:00:30'));
    const before = readFileSync(checkpointStatePath(project));
    const r = await stop(project, true, at('10:02:00'));
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('');
    expect(readFileSync(checkpointStatePath(project)).equals(before)).toBe(true);
  });

  it('368-01/AC-11: a stop that would arm exits 0 with empty stdout when .cadence/checkpoint is a file', async () => {
    const project = newProject();
    writeFileSync(join(project, '.cadence', 'checkpoint'), 'not a directory\n');
    // The reading cannot live under a file either: the gate sees no reading or a
    // refused write, and either way it must not crash or print a block.
    const r = await stop(project, false, at('10:00:00'));
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
    expect(existsSync(join(project, '.cadence', 'checkpoint'))).toBe(true);
  });

  it('368-01/AC-11: a stop that would arm exits 0 with empty stdout when the store write fails with ENOTDIR', async () => {
    const project = newProject();
    writeReading(project, 85, '2026-12-10T09:59:55.000Z');
    const enotdir = Object.assign(new Error('ENOTDIR: not a directory, open .cadence/checkpoint/state.json'), {
      code: 'ENOTDIR',
    });
    const out: string[] = [];
    const err: string[] = [];
    const code = await runStopGate({
      argv: [],
      stdin: [Buffer.from(stopPayload(project, false), 'utf8')],
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
      now: () => at('10:00:00'),
      store: {
        transition: () => Promise.reject(enotdir),
        updateExtras: () => Promise.reject(enotdir),
      },
    });
    expect(code).toBe(0);
    expect(out.join('')).toBe('');
    expect(err.join('').split('\n').filter((l) => l.length > 0)).toHaveLength(1);
    expect(err.join('')).toContain('ENOTDIR');
  });
});
