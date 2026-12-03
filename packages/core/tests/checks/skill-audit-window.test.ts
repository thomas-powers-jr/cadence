import { describe, it, expect } from 'vitest';
import {
  runSkillAuditCheck,
  skillsInvokedSince,
  sliceInvokedSkills,
  sliceOpenTime,
} from '../../src/checks/skill-audit.js';
import type { SettleContext } from '../../src/gates/types.js';

// Phase 362 (362-01, T2): skill-audit counts a required skill as invoked only
// when its stamp is at or after the active draft's open time.

type EmitArg = Parameters<SettleContext['emit']['skillAuditMiss']>[0];

const OPEN = '2026-12-01T09:00:00.000Z';

function ctx(over: {
  required: string[];
  invoked?: string[];
  lastInvokedAt?: Record<string, string>;
  openDrafts?: { id: string; since: string }[];
  activeDraft?: string | null;
  allowSkillAuditMiss?: boolean;
  emits: EmitArg[];
  errs: string[];
}): SettleContext {
  return {
    cwd: '/x',
    state: {
      activeDraft: over.activeDraft === undefined ? '01-01' : over.activeDraft,
      openDrafts: over.openDrafts ?? [{ id: '01-01', since: OPEN }],
      skillAudit: {
        required: [],
        invoked: over.invoked ?? [],
        ...(over.lastInvokedAt ? { lastInvokedAt: over.lastInvokedAt } : {}),
      },
    } as never,
    draft: { requiredSkills: [], tasks: [{ id: 'T1', files: [] }] } as never,
    progress: { draftId: '01-01', tasks: {} },
    config: {
      skillAudit: { required: over.required },
      telemetry: { skillInvocations: true },
    } as never,
    opts: over.allowSkillAuditMiss ? { allowSkillAuditMiss: true } : {},
    emit: {
      skillAuditMiss: async (p: EmitArg) => {
        over.emits.push(p);
      },
    },
    io: { err: (s: string) => over.errs.push(s) },
  } as unknown as SettleContext;
}

/** Phase 363: stamps are supplied to the check as data. These fixtures keep
 *  them on the context state for readability; `run` hands them over. */
function run(c: SettleContext): ReturnType<typeof runSkillAuditCheck> {
  const stamps = (c.state as unknown as { skillAudit: { lastInvokedAt?: Record<string, string> } }).skillAudit
    .lastInvokedAt;
  return runSkillAuditCheck(c, [], stamps ?? {});
}

const NOTICE =
  "skill-audit: the active draft has no open time; counting invocations from this checkout's whole history\n";

describe('skill-audit within the slice (362-01)', () => {
  it('362-01/AC-4: the window keeps stamps at or after the open time', () => {
    expect(
      skillsInvokedSince(
        { a: '2026-12-01T10:00:00.000Z', b: '2026-12-01T08:00:00.000Z', c: '2026-12-01T09:00:00.000Z' },
        '2026-12-01T09:00:00.000Z',
      ),
    ).toStrictEqual(['a', 'c']);
  });

  it('362-01/AC-5: a skill invoked only before the slice opened refuses with its reason', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(
      ctx({
        required: ['phase-build'],
        invoked: ['phase-build'],
        lastInvokedAt: { 'phase-build': '2026-12-01T08:00:00.000Z' },
        emits,
        errs,
      }),
    );
    expect(res.outcome).toBe('refuse');
    expect(emits[0]?.missing).toStrictEqual(['phase-build']);
    expect(res.refusalLine).toMatch(
      /^settle run refused: required skill\(s\) not invoked: phase-build \(last invoked 2026-12-01T08:00:00\.000Z, before this slice opened at 2026-12-01T09:00:00\.000Z\)/,
    );
  });

  it('362-01/AC-6: a listed skill with no stamp refuses with its reason', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(
      ctx({ required: ['phase-build'], invoked: ['phase-build'], emits, errs }),
    );
    expect(res.outcome).toBe('refuse');
    expect(res.refusalLine).toMatch(
      /^settle run refused: required skill\(s\) not invoked: phase-build \(no invocation time recorded\)/,
    );
  });

  it('362-01/AC-7: a skill invoked inside the window passes silently', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(
      ctx({
        required: ['phase-build'],
        invoked: ['phase-build'],
        lastInvokedAt: { 'phase-build': '2026-12-01T10:00:00.000Z' },
        emits,
        errs,
      }),
    );
    expect(res.outcome).toBe('pass');
    expect(emits).toStrictEqual([]);
    expect(errs).toStrictEqual([]);
  });

  it('362-01/AC-8: a namespaced invocation inside the window satisfies a bare requirement', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(
      ctx({
        required: ['brainstorming'],
        invoked: ['superpowers:brainstorming'],
        lastInvokedAt: { 'superpowers:brainstorming': '2026-12-01T10:00:00.000Z' },
        emits,
        errs,
      }),
    );
    expect(res.outcome).toBe('pass');
    expect(emits).toStrictEqual([]);
  });

  it('362-01/AC-9: no open time falls back to the whole history, loudly', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(
      ctx({ required: ['phase-build'], invoked: ['phase-build'], openDrafts: [], emits, errs }),
    );
    expect(res.outcome).toBe('pass');
    expect(errs).toStrictEqual([NOTICE]);
  });

  it('362-01/AC-10: a malformed open time is no open time', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const c = ctx({
      required: ['phase-build'],
      invoked: ['phase-build'],
      openDrafts: [{ id: '01-01', since: 'not-a-date' }],
      emits,
      errs,
    });
    expect(sliceOpenTime(c.state)).toBeUndefined();
    const res = await run(c);
    expect(res.outcome).toBe('pass');
    expect(errs.join('')).toContain('skill-audit: the active draft has no open time');
  });

  it('362-01/AC-11: the fallback notice stays silent when nothing is required', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(ctx({ required: [], openDrafts: [], emits, errs }));
    expect(res.outcome).toBe('pass');
    expect(errs).toStrictEqual([]);
  });

  it('362-01/AC-12: the slice invoked list keeps only windowed stamps, falling back to invoked whole', () => {
    const state = {
      activeDraft: '01-01',
      openDrafts: [{ id: '01-01', since: OPEN }],
      skillAudit: {
        required: [],
        invoked: ['old-skill', 'phase-build'],
        lastInvokedAt: { 'old-skill': '2026-12-01T08:00:00.000Z', 'phase-build': '2026-12-01T10:00:00.000Z' },
      },
    } as never;
    expect(sliceInvokedSkills(state, (state as { skillAudit: { lastInvokedAt: Record<string, string> } }).skillAudit.lastInvokedAt)).toStrictEqual(['phase-build']);
    const noOpen = { activeDraft: '01-01', openDrafts: [], skillAudit: { required: [], invoked: ['a', 'b'] } } as never;
    expect(sliceInvokedSkills(noOpen)).toStrictEqual(['a', 'b']);
  });

  it('362-01/AC-5: the bypass reason carries the same reason-bearing list', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await run(
      ctx({
        required: ['phase-build'],
        invoked: ['phase-build'],
        lastInvokedAt: { 'phase-build': '2026-12-01T08:00:00.000Z' },
        allowSkillAuditMiss: true,
        emits,
        errs,
      }),
    );
    expect(res.outcome).toBe('pass');
    expect(res.reason).toBe(
      'required skill(s) not invoked: phase-build (last invoked 2026-12-01T08:00:00.000Z, before this slice opened at 2026-12-01T09:00:00.000Z)',
    );
    expect(errs.join('')).toContain('proceeding past 1 missing skill(s)');
  });

  it('the telemetry-off warning still reports the whole invoked list (unchanged by phase 362)', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const c = ctx({ required: ['phase-build'], invoked: ['old-skill'], emits, errs });
    (c.config as unknown as { telemetry: { skillInvocations: boolean } }).telemetry.skillInvocations = false;
    await run(c);
    expect(emits[0]?.invoked).toStrictEqual(['old-skill']);
    expect(emits[0]?.unenforceable).toBe(true);
  });
});
