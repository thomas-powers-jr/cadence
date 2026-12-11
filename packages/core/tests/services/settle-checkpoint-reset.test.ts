import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultConfig, emptyState, type CadenceConfig, type Summary } from '@thomas-powers-jr/cadence-types';
import { settleService } from '../../src/services/settle.js';
import type { CommandIO } from '../../src/services/io.js';

/**
 * Phase 368 (368-01, T4; rec-20261203-001): a SessionStart reset that walks
 * the checkpoint out of `armed` stamps a sticky `lastResetArmedAt` into
 * `.cadence/checkpoint/state.json` (the handoff the gate was owed never
 * passed it). `settle run` reads it by path, as it reads phase 336's
 * `lastForcedAt`, and — when it is at or after the active draft's
 * `openDrafts[].since` — records a `checkpoint-stop` / `session-reset` /
 * `error` gate bypass and a `checkpoint-reset-while-armed` anomaly.
 *
 * The fixture mirrors settle-checkpoint-force-release.test.ts's seeded one: a
 * BUILD-state repo with a fixed `since`, a real passing test command and a
 * qualifying assertion-mode coverage test for AC-1, so no other bypass fires.
 */

// Deliberately free of the word 'checkpoint': the silent-path test asserts no
// stderr line mentions it, and settle may echo phase paths or titles.
const PHASE = '368-reset-fixture';
const DRAFT_ID = '368-01';
const SINCE = '2026-12-10T10:00:00.000Z';
const AFTER = '2026-12-10T10:01:00.000Z';
const BEFORE = '2026-12-10T09:59:00.000Z';
const FIXED_NOW = '2026-12-10T12:00:00.000Z';

const DRAFT = `---
phase: ${PHASE}
id: ${DRAFT_ID}
tier: standard
status: APPROVED
---

# ${DRAFT_ID} — reset fixture

## Objective

Settle a draft while a reset record sits on disk.

## Acceptance Criteria

### AC-1: it settles
Given a precondition
When an action
Then an observable outcome

## Tasks

### T1: do the thing
- files: \`src/foo.ts\`
- action: do it
- verify: it works
- done: AC-1

## Boundaries

- none
`;

function fixtureConfig(): CadenceConfig {
  return {
    ...defaultConfig,
    gates: { sealed: [], evidenceFloor: 'unverified' },
    verification: { ...defaultConfig.verification, testCommand: 'node -e "process.exit(0)"' },
  };
}

async function setupRepo(parent: string, store: unknown, openDrafts?: { id: string; since: string }[]): Promise<string> {
  const root = await realpath(await mkdtemp(join(parent, 'repo-')));
  const phaseDir = join(root, '.cadence', 'phases', PHASE);
  await mkdir(phaseDir, { recursive: true });
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src', 'foo.ts'), 'export const x = 1;\n', 'utf8');
  await writeFile(join(root, '.cadence', 'config.json'), JSON.stringify(fixtureConfig(), null, 2));
  const state = {
    ...emptyState('settle-checkpoint-reset'),
    loopPosition: 'BUILD' as const,
    activePhase: PHASE,
    activeDraft: DRAFT_ID,
    openDrafts: openDrafts ?? [{ id: DRAFT_ID, since: SINCE }],
  };
  await writeFile(join(root, '.cadence', 'state.json'), JSON.stringify(state, null, 2));
  await writeFile(join(phaseDir, `${DRAFT_ID}-DRAFT.md`), DRAFT);
  await writeFile(
    join(phaseDir, `${DRAFT_ID}-PROGRESS.json`),
    JSON.stringify({ draftId: DRAFT_ID, tasks: { T1: { status: 'DONE' } } }, null, 2),
  );
  await mkdir(join(root, 'packages', 'core', 'tests'), { recursive: true });
  await writeFile(
    join(root, 'packages', 'core', 'tests', 'foo.test.ts'),
    "it('AC-1 coverage fixture', () => { expect(true).toBe(true); });\n",
    'utf8',
  );
  if (store !== undefined) {
    await mkdir(join(root, '.cadence', 'checkpoint'), { recursive: true });
    await writeFile(join(root, '.cadence', 'checkpoint', 'state.json'), JSON.stringify(store, null, 2), 'utf8');
  }
  return root;
}

/** A store SessionStart already walked to `idle` from `armed`, carrying the sticky stamp. */
function resetStore(lastResetArmedAt: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { state: 'idle', since: '2026-12-10T11:00:00.000Z', lastResetArmedAt, ...extra };
}

interface SettleRun {
  exitCode: number;
  summary: Summary;
  stderr: string;
  processStderr: string;
}

async function settleIn(root: string): Promise<SettleRun> {
  const err: string[] = [];
  const io: CommandIO = { out: () => {}, err: (s) => err.push(s) };
  const processChunks: string[] = [];
  const realWrite = process.stderr.write.bind(process.stderr);
  const spy = vi
    .spyOn(process.stderr, 'write')
    .mockImplementation((chunk: string | Uint8Array, ...rest: unknown[]) => {
      processChunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
      return (realWrite as (c: string | Uint8Array, ...r: unknown[]) => boolean)(chunk, ...rest);
    });
  let res;
  try {
    res = await settleService(root, { auto: true, now: () => FIXED_NOW }, io);
  } finally {
    spy.mockRestore();
  }
  const summary = JSON.parse(
    await readFile(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-SUMMARY.json`), 'utf8'),
  ) as Summary;
  return { exitCode: res.exitCode, summary, stderr: err.join(''), processStderr: processChunks.join('') };
}

function resetEntries(run: SettleRun): NonNullable<Summary['gateBypasses']> {
  return (run.summary.gateBypasses ?? []).filter((b) => b.gate === 'checkpoint-stop' && b.flag === 'session-reset');
}

describe('settle run records a checkpoint reset while armed (phase 368)', () => {
  let parent: string;

  beforeAll(async () => {
    parent = await realpath(await mkdtemp(join(tmpdir(), 'cadence-settle-ckpt-reset-')));
  });

  afterAll(async () => {
    await rm(parent, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  });

  it("368-01/AC-12: a lastResetArmedAt one minute after the draft's open time records one checkpoint-stop/session-reset/error bypass and a checkpoint-reset-while-armed anomaly", async () => {
    const run = await settleIn(await setupRepo(parent, resetStore(AFTER)));
    expect(run.exitCode).toBe(0);
    const entries = resetEntries(run);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ gate: 'checkpoint-stop', flag: 'session-reset', severity: 'error' });
    expect(entries[0]?.reason).toContain(AFTER);
    expect(run.processStderr).toContain('checkpoint-reset-while-armed');
    expect(run.stderr).toContain('settle bypass [error] checkpoint-stop');
    // No force-release in this store: the ceiling entry stays absent.
    expect((run.summary.gateBypasses ?? []).some((b) => b.flag === 'ceiling-release')).toBe(false);
  });

  it('368-01/AC-12: a store holding both stamps records both checkpoint-stop entries, one per flag', async () => {
    const run = await settleIn(await setupRepo(parent, resetStore(AFTER, { lastForcedAt: AFTER })));
    const flags = (run.summary.gateBypasses ?? [])
      .filter((b) => b.gate === 'checkpoint-stop')
      .map((b) => b.flag)
      .sort();
    expect(flags).toEqual(['ceiling-release', 'session-reset']);
  });

  it("368-01/AC-13: a lastResetArmedAt one minute before the draft's open time records no session-reset bypass and says nothing", async () => {
    const run = await settleIn(await setupRepo(parent, resetStore(BEFORE)));
    expect(run.exitCode).toBe(0);
    expect(resetEntries(run)).toEqual([]);
    expect(run.processStderr).not.toContain('checkpoint-reset-while-armed');
    expect([...run.stderr.split('\n'), ...run.processStderr.split('\n')].filter((l) => l.includes('checkpoint'))).toEqual([]);
  });

  it.each([
    ['not a string', 42],
    ['not an ISO date-time', 'yesterday'],
    ['an impossible date', '2026-13-45T10:00:00.000Z'],
    // Date.parse rolls hour 24 over to 00:00 on Dec 11, after the draft opened
    // (Codex review 1); it must still count as absent.
    ['hour 24', '2026-12-10T24:00:00.000Z'],
  ])('368-01/AC-13: a malformed lastResetArmedAt (%s) is treated as absent', async (_label, value) => {
    const run = await settleIn(await setupRepo(parent, resetStore(value)));
    expect(run.exitCode).toBe(0);
    expect(resetEntries(run)).toEqual([]);
  });

  it.each([
    ['Feb 31 (Date.parse makes it March 3)', '2026-02-31T10:00:00.000Z'],
    ['Feb 30 with an offset', '2026-02-30T10:00:00+02:00'],
  ])('368-01/AC-13: a calendar-overflow lastResetArmedAt, %s, is absent even when its rollover lands after the draft opened', async (_label, value) => {
    const run = await settleIn(await setupRepo(parent, resetStore(value), [{ id: DRAFT_ID, since: '2026-03-01T00:00:00.000Z' }]));
    expect(run.exitCode).toBe(0);
    expect(resetEntries(run)).toEqual([]);
    // The control: a real date in the same window is recorded.
    const control = await settleIn(
      await setupRepo(parent, resetStore('2026-03-03T10:00:00.000Z'), [{ id: DRAFT_ID, since: '2026-03-01T00:00:00.000Z' }]),
    );
    expect(resetEntries(control)).toHaveLength(1);
  });

  it('368-01/AC-12: with no open-time for the active draft a valid record is not a bypass but prints one notice', async () => {
    const run = await settleIn(await setupRepo(parent, resetStore(AFTER), []));
    expect(resetEntries(run)).toEqual([]);
    const notices = run.stderr.split('\n').filter((l) => l.includes('lastResetArmedAt'));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain(AFTER);
  });
});
