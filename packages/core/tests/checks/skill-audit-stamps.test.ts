import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSkillAuditCheck } from '../../src/checks/skill-audit.js';
import { readSkillStamps } from '../../src/state/skill-stamps.js';
import type { SettleContext } from '../../src/gates/types.js';

// Phase 363 (363-01, T2): the audit counts the stamps handed to it at check
// time (settle reads them from the stamps file then), not stamps in the
// state settle read when it started.

type EmitArg = Parameters<SettleContext['emit']['skillAuditMiss']>[0];
const OPEN = '2026-12-01T09:00:00.000Z';

function ctx(lastInvokedAt: Record<string, string> | undefined, emits: EmitArg[], errs: string[]): SettleContext {
  return {
    cwd: '/x',
    state: {
      activeDraft: '01-01',
      openDrafts: [{ id: '01-01', since: OPEN }],
      skillAudit: { required: [], invoked: ['phase-build'], ...(lastInvokedAt ? { lastInvokedAt } : {}) },
    } as never,
    draft: { requiredSkills: [], tasks: [{ id: 'T1', files: [] }] } as never,
    progress: { draftId: '01-01', tasks: {} },
    config: { skillAudit: { required: ['phase-build'] }, telemetry: { skillInvocations: true } } as never,
    opts: {},
    emit: { skillAuditMiss: async (p: EmitArg) => void emits.push(p) },
    io: { err: (s: string) => void errs.push(s) },
  } as unknown as SettleContext;
}

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop() as string, { recursive: true, force: true });
});

describe('skill-audit reads stamps at check time (363-01)', () => {
  it('363-01/AC-5: the audit counts stamps supplied at check time, not the start-of-run state', async () => {
    const emits: EmitArg[] = [];
    const errs: string[] = [];
    const res = await runSkillAuditCheck(ctx(undefined, emits, errs), [], {
      'phase-build': '2026-12-01T10:00:00.000Z',
    });
    expect(res.outcome).toBe('pass');
    expect(emits).toStrictEqual([]);
  });

  it('363-01/AC-5: without the supplied stamps the same state refuses', async () => {
    const res = await runSkillAuditCheck(ctx(undefined, [], []), [], {});
    expect(res.outcome).toBe('refuse');
  });

  it("363-01/AC-6: stamps from v1.77.0's state still count", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cadence-363-'));
    dirs.push(dir);
    const legacy = { 'phase-build': '2026-12-01T10:00:00.000Z' };
    const errs: string[] = [];
    const emits: EmitArg[] = [];
    const stamps = await readSkillStamps(dir, legacy, { err: (l) => errs.push(l) });
    const res = await runSkillAuditCheck(ctx(legacy, emits, errs), [], stamps);
    expect(res.outcome).toBe('pass');
    expect(emits).toStrictEqual([]);
  });
});
