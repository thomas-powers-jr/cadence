import { describe, it, expect } from 'vitest';
import { CadenceStateZ, emptyState } from '@thomas-powers-jr/cadence-types';

// Phase 362 (362-01, T1): `skillAudit.lastInvokedAt` is additive and optional
// with no default, so a pre-362 state.json parses without the key appearing.

describe('state skillAudit.lastInvokedAt schema (phase 362)', () => {
  it('362-01/AC-13: a state without lastInvokedAt round-trips without the key', () => {
    const base = emptyState();
    const raw = JSON.parse(JSON.stringify({ ...base, skillAudit: { required: [], invoked: ['phase-build'] } }));
    const parsed = CadenceStateZ.parse(raw);
    const out = JSON.parse(JSON.stringify(parsed)) as { skillAudit: Record<string, unknown> };
    expect(Object.keys(out.skillAudit)).not.toContain('lastInvokedAt');
  });

  it('362-01/AC-13: a state carrying lastInvokedAt parses with that value', () => {
    const base = emptyState();
    const parsed = CadenceStateZ.parse({
      ...base,
      skillAudit: {
        required: [],
        invoked: ['phase-build'],
        lastInvokedAt: { 'phase-build': '2026-12-01T10:00:00.000Z' },
      },
    });
    expect(parsed.skillAudit.lastInvokedAt).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
  });
});
