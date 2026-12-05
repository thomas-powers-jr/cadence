import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSkillAuditCheck, sliceInvokedSkills } from '../../src/checks/skill-audit.js';
import { readSliceStamps, skillStampFileName, skillStampsDir } from '../../src/state/skill-stamps.js';
import type { SettleContext } from '../../src/gates/types.js';

// Phase 364 (364-01, T2): in a keyed slice the audit counts a skill by its
// stamp entries' `slice`, not by comparing clock times. Time still decides
// for a keyless draft (opened before 364) and for entries with no `slice`
// field (written by a pre-364 hook).

type EmitArg = Parameters<SettleContext['emit']['skillAuditMiss']>[0];
type Entry = { skill: string; at: string; slice?: string };

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop() as string, { recursive: true, force: true });
});

/** A state dir holding exactly `entries` as stamp files. */
async function stampsDirWith(entries: Entry[]): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'cadence-364-'));
  dirs.push(d);
  await mkdir(skillStampsDir(d), { recursive: true });
  let n = 0;
  for (const e of entries) {
    await writeFile(join(skillStampsDir(d), skillStampFileName(e.skill, `u${n++}`)), JSON.stringify(e));
  }
  return d;
}

function ctx(o: { required: string[]; since: string; key?: string; emits: EmitArg[]; errs: string[] }): SettleContext {
  return {
    cwd: '/x',
    state: {
      activeDraft: '900-01',
      openDrafts: [{ id: '900-01', since: o.since, ...(o.key !== undefined ? { key: o.key } : {}) }],
      skillAudit: { required: [], invoked: [] },
    } as never,
    draft: { requiredSkills: [], tasks: [{ id: 'T1', files: [] }] } as never,
    progress: { draftId: '900-01', tasks: {} },
    config: { skillAudit: { required: o.required }, telemetry: { skillInvocations: true } } as never,
    opts: {},
    emit: {
      skillAuditMiss: async (p: EmitArg) => {
        o.emits.push(p);
      },
    },
    io: { err: (s: string) => o.errs.push(s) },
  } as unknown as SettleContext;
}

async function audit(o: { required: string[]; since: string; key?: string; entries: Entry[] }) {
  const emits: EmitArg[] = [];
  const errs: string[] = [];
  const c = ctx({ required: o.required, since: o.since, ...(o.key !== undefined ? { key: o.key } : {}), emits, errs });
  const view = await readSliceStamps(await stampsDirWith(o.entries), undefined, { err: () => {} }, o.key);
  const res = await runSkillAuditCheck(c, [], view);
  return { res, errs, invoked: sliceInvokedSkills(c.state, view) };
}

describe('skill-audit counts a keyed slice by key (364-01)', () => {
  it('364-01/AC-5: an IDLE invocation stamped later than the slice opening does not count', async () => {
    const { res, errs } = await audit({
      required: ['tdd'],
      since: '2026-12-01T09:01:00.000Z',
      key: 'K1',
      entries: [{ skill: 'tdd', at: '2026-12-01T10:00:00.000Z', slice: 'none' }],
    });
    expect(res.outcome).toBe('refuse');
    expect(res.refusalLine).toContain('tdd (no invocation in this slice)');
    expect(errs.join('')).toContain('tdd (no invocation in this slice)');
  });

  it("364-01/AC-6: another slice's later stamp does not count; this slice's earlier stamp does", async () => {
    const { res, invoked } = await audit({
      required: ['tdd', 'brainstorming'],
      since: '2026-12-01T10:00:00.000Z',
      key: 'K1',
      entries: [
        { skill: 'tdd', at: '2026-12-01T09:30:00.000Z', slice: 'K1' },
        { skill: 'brainstorming', at: '2026-12-01T11:00:00.000Z', slice: 'K0' },
      ],
    });
    expect(invoked).toStrictEqual(['tdd']);
    expect(res.outcome).toBe('refuse');
    expect(res.refusalLine).toContain('brainstorming (no invocation in this slice)');
    expect(res.refusalLine).not.toMatch(/\btdd\b/);
  });

  it('364-01/AC-7: case (a), a keyless draft counts a "none" entry by time', async () => {
    const { res, invoked } = await audit({
      required: ['tdd'],
      since: '2026-12-01T09:00:00.000Z',
      entries: [{ skill: 'tdd', at: '2026-12-01T09:30:00.000Z', slice: 'none' }],
    });
    expect(invoked).toStrictEqual(['tdd']);
    expect(res.outcome).toBe('pass');
  });

  it('364-01/AC-7: case (b), a keyed slice counts an entry with no slice field by time', async () => {
    const { res, invoked } = await audit({
      required: ['tdd'],
      since: '2026-12-01T09:00:00.000Z',
      key: 'K1',
      entries: [{ skill: 'tdd', at: '2026-12-01T09:30:00.000Z' }],
    });
    expect(invoked).toStrictEqual(['tdd']);
    expect(res.outcome).toBe('pass');
  });

  it('364-01/AC-7: case (c), the same entry before the slice opened is missed', async () => {
    const { res } = await audit({
      required: ['tdd'],
      since: '2026-12-01T09:00:00.000Z',
      key: 'K1',
      entries: [{ skill: 'tdd', at: '2026-12-01T08:30:00.000Z' }],
    });
    expect(res.outcome).toBe('refuse');
    expect(res.refusalLine).toContain('tdd (no invocation in this slice)');
  });

  it('a keyed slice lists its invoked skills sorted by name, without duplicates', async () => {
    const { invoked } = await audit({
      required: [],
      since: '2026-12-01T09:00:00.000Z',
      key: 'K1',
      entries: [
        { skill: 'zeta', at: '2026-12-01T09:10:00.000Z', slice: 'K1' },
        { skill: 'alpha', at: '2026-12-01T09:20:00.000Z', slice: 'K1' },
        { skill: 'alpha', at: '2026-12-01T09:30:00.000Z' },
      ],
    });
    expect(invoked).toStrictEqual(['alpha', 'zeta']);
  });

  it('a plain stamps record never counts by key, even in a keyed slice', () => {
    const state = {
      activeDraft: '900-01',
      openDrafts: [{ id: '900-01', since: '2026-12-01T09:00:00.000Z', key: 'K1' }],
      skillAudit: { required: [], invoked: [] },
    } as never;
    expect(sliceInvokedSkills(state, { tdd: '2026-12-01T09:30:00.000Z', old: '2026-12-01T08:00:00.000Z' })).toStrictEqual([
      'tdd',
    ]);
  });
});

describe('the whole-history notice (364-01)', () => {
  it('a keyed slice with no usable open time does not claim to count the whole history', async () => {
    const { errs } = await audit({
      required: ['tdd'],
      since: 'not-a-time',
      key: 'K1',
      entries: [{ skill: 'tdd', at: '2026-12-01T09:30:00.000Z', slice: 'K1' }],
    });
    expect(errs.join('')).not.toContain('counting invocations from this checkout');
  });
});
