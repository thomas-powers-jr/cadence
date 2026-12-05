import { describe, it, expect, afterEach } from 'vitest';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { HookDispatcher } from '../../src/hooks/dispatcher.js';
import { applySkillInvokeAt, handleSkillInvoke } from '../../src/hooks/handlers.js';
import { SimpleStateBackend } from '../../src/state/simple.js';
import { readSkillStamps, skillStampsDir, writeSkillStamp } from '../../src/state/skill-stamps.js';
import { defaultConfig } from '@thomas-powers-jr/cadence-types';

// Phase 362 (362-01, T1): the skill-invoke hook stamps each invocation's time,
// so settle can tell whether a required skill ran during the slice being
// settled. Phase 363 (363-01, T1): the stamps live in
// `.cadence/local/skill-stamps/`, outside the compare-and-swap-guarded
// state.json, and a repeat invocation never writes state.json.

/** The stamps directory's stamps, or `{}` when it does not exist. */
async function fileStamps(root: string): Promise<Record<string, string>> {
  return readSkillStamps(join(root, '.cadence'), undefined, { err: () => {} });
}

async function seedInvoked(root: string, invoked: string[]): Promise<void> {
  const path = join(root, '.cadence/state.json');
  const raw = JSON.parse(await readFile(path, 'utf8')) as { skillAudit: { invoked: string[] } };
  raw.skillAudit.invoked = invoked;
  await writeFile(path, JSON.stringify(raw, null, 2));
}

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('skill-invoke stamps (phase 362)', () => {
  it('362-01/AC-1: the stamping helper re-stamps a repeat invocation', () => {
    const next = applySkillInvokeAt(
      { 'phase-build': '2026-12-01T08:00:00.000Z' },
      'phase-build',
      '2026-12-01T10:00:00.000Z',
      100,
    );
    expect(next).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
  });

  it('362-01/AC-1: re-stamping keeps the key in its first-stamp position', () => {
    const next = applySkillInvokeAt(
      { a: '2026-12-01T08:00:00.000Z', b: '2026-12-01T09:00:00.000Z' },
      'a',
      '2026-12-01T10:00:00.000Z',
      100,
    );
    expect(Object.keys(next)).toStrictEqual(['a', 'b']);
  });

  it("362-01/AC-2: the skill-invoke hook stamps a repeat invocation with the dispatcher's clock", async () => {
    active = await tempRepo({ initialized: true });
    const path = join(active.root, '.cadence/state.json');
    const raw = JSON.parse(await readFile(path, 'utf8')) as { skillAudit: { invoked: string[] } };
    raw.skillAudit.invoked = ['phase-build'];
    await writeFile(path, JSON.stringify(raw, null, 2));

    const d = new HookDispatcher(active.root, () => new Date('2026-12-01T10:00:00.000Z'));
    await d.dispatch('skill-invoke', { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } });

    const state = await new SimpleStateBackend(active.root).readState();
    expect(state.skillAudit.invoked).toStrictEqual(['phase-build']);
    expect((await fileStamps(active.root))['phase-build']).toBe('2026-12-01T10:00:00.000Z');
  });

  it('362-01/AC-2: a repeat invocation stamps without bumping revision', async () => {
    active = await tempRepo({ initialized: true });
    const d = new HookDispatcher(active.root, () => new Date('2026-12-01T10:00:00.000Z'));
    await d.dispatch('skill-invoke', { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } });
    const before = await new SimpleStateBackend(active.root).readState();

    const later = new HookDispatcher(active.root, () => new Date('2026-12-01T11:00:00.000Z'));
    await later.dispatch('skill-invoke', { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } });

    const after = await new SimpleStateBackend(active.root).readState();
    expect(after.revision).toBe(before.revision);
    expect(after.skillAudit.invoked).toStrictEqual(['phase-build']);
    expect((await fileStamps(active.root))['phase-build']).toBe('2026-12-01T11:00:00.000Z');
  });

  it("363-01/AC-1: a repeat invocation stamps the file and leaves the state's skill audit and revision alone", async () => {
    active = await tempRepo({ initialized: true });
    await seedInvoked(active.root, ['phase-build']);
    const before = await new SimpleStateBackend(active.root).readState();

    const d = new HookDispatcher(active.root, () => new Date('2026-12-01T10:00:00.000Z'));
    await d.dispatch('skill-invoke', { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } });

    const after = await new SimpleStateBackend(active.root).readState();
    expect(await fileStamps(active.root)).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
    expect(after.revision).toBe(before.revision);
    expect(after.skillAudit).toStrictEqual({ required: [], invoked: ['phase-build'] });
  });

  it('363-01/AC-2: a first invocation is recorded in both places, and state gains no stamp', async () => {
    active = await tempRepo({ initialized: true });
    const d = new HookDispatcher(active.root, () => new Date('2026-12-01T10:00:00.000Z'));
    await d.dispatch('skill-invoke', { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } });

    const state = await new SimpleStateBackend(active.root).readState();
    expect(state.skillAudit.invoked).toStrictEqual(['phase-build']);
    expect(Object.keys(state.skillAudit)).not.toContain('lastInvokedAt');
    expect(await fileStamps(active.root)).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
  });

  it('363-01/AC-3: a stale commit no longer erases a stamp', async () => {
    active = await tempRepo({ initialized: true });
    await seedInvoked(active.root, ['phase-build']);
    const backend = new SimpleStateBackend(active.root);
    const snapshot = await backend.readState();

    const d = new HookDispatcher(active.root, () => new Date('2026-12-01T10:00:00.000Z'));
    await d.dispatch('skill-invoke', { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } });

    await expect(backend.commit(snapshot)).resolves.toBeUndefined();
    expect((await fileStamps(active.root))['phase-build']).toBe('2026-12-01T10:00:00.000Z');
  });

  it('363-01/AC-4: a repeat invocation cannot overwrite a newer structural commit', async () => {
    active = await tempRepo({ initialized: true });
    await seedInvoked(active.root, ['phase-build']);
    const backend = new SimpleStateBackend(active.root);
    const older = await backend.readState();
    const newer = structuredClone(older);
    newer.activeDraft = '01-01';
    await backend.commit(newer);
    const statePath = join(active.root, '.cadence/state.json');
    const before = await readFile(statePath, 'utf8');

    await handleSkillInvoke(
      { cwd: active.root, event: 'skill-invoke', raw: { skill: 'phase-build' } },
      older,
      defaultConfig,
      backend,
      () => new Date('2026-12-01T10:00:00.000Z'),
    );

    expect((await backend.readState()).activeDraft).toBe('01-01');
    // The repeat invocation must not rewrite state.json at all: phase 362's
    // read-modify-write is what could overwrite a commit landing mid-write.
    expect(await readFile(statePath, 'utf8')).toBe(before);
    expect((await fileStamps(active.root))['phase-build']).toBe('2026-12-01T10:00:00.000Z');
  });

  it('362-01/AC-3: past the cap the key with the smallest stamp is evicted', () => {
    const stamps: Record<string, string> = {};
    for (let i = 0; i < 100; i++) {
      // s0 is the oldest; insertion order is not the eviction order.
      stamps[`s${(i + 50) % 100}`] = new Date(Date.UTC(2026, 10, 1, 0, (i + 50) % 100)).toISOString();
    }
    const next = applySkillInvokeAt(stamps, 's100', '2026-12-01T10:00:00.000Z', 100);
    expect(Object.keys(next)).toHaveLength(100);
    expect(next).toHaveProperty('s100');
    expect(next).not.toHaveProperty('s0');
    expect(next).toHaveProperty('s50');
  });

  it('362-01/AC-3: an unparseable stamp is evicted before any parseable one', () => {
    const next = applySkillInvokeAt(
      { bad: 'not-a-date', old: '2026-01-01T00:00:00.000Z' },
      'new',
      '2026-12-01T10:00:00.000Z',
      2,
    );
    expect(Object.keys(next).sort()).toStrictEqual(['new', 'old']);
  });
});

/** Every stamp entry's parsed JSON, in file-name order. */
async function rawEntries(root: string): Promise<unknown[]> {
  const dir = skillStampsDir(join(root, '.cadence'));
  const names = (await readdir(dir)).filter((n) => n.endsWith('.json')).sort();
  return Promise.all(names.map(async (n) => JSON.parse(await readFile(join(dir, n), 'utf8')) as unknown));
}

/** Seeds `invoked`, the active draft and its openDrafts entry. */
async function seedSlice(
  root: string,
  activeDraft: string | null,
  entry: { id: string; since: string; key?: string } | null,
): Promise<void> {
  const path = join(root, '.cadence/state.json');
  const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown> & {
    skillAudit: { invoked: string[] };
  };
  raw.skillAudit.invoked = ['tdd'];
  raw.activeDraft = activeDraft;
  raw.openDrafts = entry === null ? [] : [entry];
  await writeFile(path, JSON.stringify(raw, null, 2));
}

async function invokeTdd(root: string): Promise<void> {
  const backend = new SimpleStateBackend(root);
  await handleSkillInvoke(
    { cwd: root, event: 'skill-invoke', raw: { skill: 'tdd' } },
    await backend.readState(),
    defaultConfig,
    backend,
    () => new Date('2026-12-01T10:00:00.000Z'),
  );
}

describe('skill-invoke stamps carry the slice key (364-01)', () => {
  it("364-01/AC-3: the hook writes the active slice's key on the stamp and leaves state alone", async () => {
    active = await tempRepo({ initialized: true });
    await seedSlice(active.root, '900-01', { id: '900-01', since: '2026-12-01T09:00:00.000Z', key: 'K1' });
    const statePath = join(active.root, '.cadence/state.json');
    const before = await readFile(statePath, 'utf8');

    await invokeTdd(active.root);

    expect(await rawEntries(active.root)).toStrictEqual([
      { skill: 'tdd', at: '2026-12-01T10:00:00.000Z', slice: 'K1' },
    ]);
    expect(await readFile(statePath, 'utf8')).toBe(before);
  });

  it('364-01/AC-4: with no active draft the hook writes slice "none"', async () => {
    active = await tempRepo({ initialized: true });
    await seedSlice(active.root, null, null);
    await invokeTdd(active.root);
    expect(await rawEntries(active.root)).toStrictEqual([
      { skill: 'tdd', at: '2026-12-01T10:00:00.000Z', slice: 'none' },
    ]);
  });

  it('364-01/AC-4: with a keyless active draft the hook writes slice "none"', async () => {
    active = await tempRepo({ initialized: true });
    await seedSlice(active.root, '900-01', { id: '900-01', since: '2026-12-01T09:00:00.000Z' });
    await invokeTdd(active.root);
    expect(await rawEntries(active.root)).toStrictEqual([
      { skill: 'tdd', at: '2026-12-01T10:00:00.000Z', slice: 'none' },
    ]);
  });
});

describe('the hook keeps open slices\' stamps when pruning (364-01)', () => {
  it("364-01/AC-8: an invocation under another draft does not prune an open slice's older stamp", async () => {
    active = await tempRepo({ initialized: true });
    const path = join(active.root, '.cadence/state.json');
    const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown> & {
      skillAudit: { invoked: string[] };
    };
    raw.skillAudit.invoked = ['tdd'];
    raw.activeDraft = '900-02';
    raw.openDrafts = [
      { id: '900-01', since: '2026-12-01T09:00:00.000Z', key: 'K1' },
      { id: '900-02', since: '2026-12-01T09:45:00.000Z', key: 'K2' },
    ];
    await writeFile(path, JSON.stringify(raw, null, 2));
    // 900-01's slice already invoked tdd at 09:30.
    await writeSkillStamp(join(active.root, '.cadence'), 'tdd', '2026-12-01T09:30:00.000Z', 100, 'K1', ['K1', 'K2']);

    await invokeTdd(active.root);

    const kept = ((await rawEntries(active.root)) as Array<{ at: string; slice: string }>)
      .map((e) => [e.at, e.slice])
      .sort();
    expect(kept).toStrictEqual([
      ['2026-12-01T09:30:00.000Z', 'K1'],
      ['2026-12-01T10:00:00.000Z', 'K2'],
    ]);
  });
});

describe('a hook with stale open keys does not prune a newer slice (364-01, Codex settle-time review)', () => {
  it("364-01/AC-8: a delayed hook re-reads the open keys, so a slice opened after its state read keeps its stamp", async () => {
    active = await tempRepo({ initialized: true });
    const path = join(active.root, '.cadence/state.json');
    const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown> & {
      skillAudit: { invoked: string[] };
    };
    raw.skillAudit.invoked = ['tdd'];
    raw.activeDraft = '900-01';
    raw.openDrafts = [{ id: '900-01', since: '2026-12-01T09:00:00.000Z', key: 'K1' }];
    await writeFile(path, JSON.stringify(raw, null, 2));
    const backend = new SimpleStateBackend(active.root);
    // Hook A reads state now, while only K1 is open ...
    const staleForA = await backend.readState();

    // ... then `draft new` opens 900-02 (K2) and hook B stamps tdd under K2.
    const opened = await backend.readState();
    opened.activeDraft = '900-02';
    opened.openDrafts = [...opened.openDrafts, { id: '900-02', since: '2026-12-01T09:50:00.000Z', key: 'K2' }];
    await backend.commit(opened);
    await writeSkillStamp(join(active.root, '.cadence'), 'tdd', '2026-12-01T10:00:00.000Z', 100, 'K2', ['K1', 'K2']);

    // Hook A finishes late, with its stale state.
    await handleSkillInvoke(
      { cwd: active.root, event: 'skill-invoke', raw: { skill: 'tdd' } },
      staleForA,
      defaultConfig,
      backend,
      () => new Date('2026-12-01T10:30:00.000Z'),
    );

    const kept = ((await rawEntries(active.root)) as Array<{ at: string; slice: string }>)
      .map((e) => [e.at, e.slice])
      .sort();
    expect(kept).toStrictEqual([
      ['2026-12-01T10:00:00.000Z', 'K2'],
      ['2026-12-01T10:30:00.000Z', 'K1'],
    ]);
  });
});
