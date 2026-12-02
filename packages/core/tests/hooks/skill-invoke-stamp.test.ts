import { describe, it, expect, afterEach } from 'vitest';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { HookDispatcher } from '../../src/hooks/dispatcher.js';
import { applySkillInvokeAt } from '../../src/hooks/handlers.js';
import { SimpleStateBackend } from '../../src/state/simple.js';

// Phase 362 (362-01, T1): the skill-invoke hook stamps each invocation's time
// into state.skillAudit.lastInvokedAt, so settle can tell whether a required
// skill ran during the slice being settled.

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
    expect(state.skillAudit.lastInvokedAt?.['phase-build']).toBe('2026-12-01T10:00:00.000Z');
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
    expect(after.skillAudit.lastInvokedAt?.['phase-build']).toBe('2026-12-01T11:00:00.000Z');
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
