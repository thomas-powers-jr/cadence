import { describe, it, expect } from 'vitest';
import { checkUnresolvablePacks } from '../../src/checks/pack-resolution.js';
import { runSkillAuditCheck } from '../../src/checks/skill-audit.js';
import type { SettleContext } from '../../src/gates/types.js';

describe('refusal causes from the checks settle runs outside the registry (phase 394)', () => {
  it('394-01/AC-6: pack-resolution lists the add-ons that did not load', () => {
    const packs = [
      { id: 'cadence/ok', source: 'local' as const, manifest: { id: 'cadence/ok', version: '1.0.0' } },
      { id: 'cadence/gone', source: 'local' as const, error: 'missing file' },
    ];
    const refused = checkUnresolvablePacks(packs, {}, { err: () => {} });
    expect(refused.causes).toEqual([{ kind: 'add-on-missing', addOns: ['cadence/gone'] }]);
    const bypassed = checkUnresolvablePacks(packs, { allowUnresolvablePack: true }, { err: () => {} });
    expect(bypassed.causes).toBeUndefined();
  });

  it('394-01/AC-6: skill-audit lists the skills that were not used', async () => {
    const ctx = {
      state: { activeDraft: '01-01', openDrafts: [], skillAudit: { required: [], invoked: ['tdd'] } },
      draft: { requiredSkills: [], tasks: [] },
      progress: { draftId: '01-01', tasks: {} },
      config: { skillAudit: { required: ['tdd', 'review'] }, telemetry: { skillInvocations: true } },
      opts: {},
      emit: { skillAuditMiss: async () => {} },
      io: { err: () => {} },
    } as unknown as SettleContext;
    const res = await runSkillAuditCheck(ctx);
    expect(res.outcome).toBe('refuse');
    expect(res.causes).toEqual([{ kind: 'skill-not-used', skills: ['review'] }]);
  });
});
