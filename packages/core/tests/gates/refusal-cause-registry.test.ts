import { describe, it, expect } from 'vitest';
import type { GateImpl, GateResult, SettleContext } from '../../src/gates/types.js';
import { GATE_REGISTRY, runSettleGates, type GateEntry, type SettleGate } from '../../src/gates/registry.js';

/** The real registry with every impl stubbed to pass, except the ones given. */
function registryWith(over: Partial<Record<SettleGate, GateImpl>>): Record<SettleGate, GateEntry> {
  const pass: GateImpl = async () => ({ outcome: 'pass' });
  return Object.fromEntries(
    Object.keys(GATE_REGISTRY).map((g) => [g, { impl: over[g as SettleGate] ?? pass }]),
  ) as Record<SettleGate, GateEntry>;
}

function ctx(gates: SettleGate[]): SettleContext {
  return {
    gateSet: { gates, softCap: false },
    opts: {},
    io: { err: () => {} },
  } as unknown as SettleContext;
}

describe('refusal causes through the gate loop (phase 394)', () => {
  it('394-01/AC-12: a refusing gate hands its causes to the loop result and never to its gates[] entry', async () => {
    const refusal: GateResult = {
      outcome: 'refuse',
      reason: 'no test',
      causes: [{ kind: 'test-missing', acs: ['AC-2'] }],
    };
    const run = await runSettleGates(ctx(['test-coverage']), {
      registry: registryWith({ 'test-coverage': async () => refusal }),
    });
    expect(run.refused).toBe(true);
    expect(run.causes).toEqual([{ kind: 'test-missing', acs: ['AC-2'] }]);
    expect(run.gates.at(-1)).toEqual({ gate: 'test-coverage', status: 'refused', reason: 'no test' });
    expect(JSON.stringify(run.gates)).not.toContain('causes');
  });

  it('394-01/AC-7: a gate that throws yields a check-crashed cause naming the gate', async () => {
    const run = await runSettleGates(ctx(['code-review']), {
      registry: registryWith({
        'code-review': async () => {
          throw new Error('kaboom');
        },
      }),
    });
    expect(run.refused).toBe(true);
    expect(run.causes).toEqual([{ kind: 'check-crashed', gate: 'code-review' }]);
  });

  it('394-01/AC-7: a refusing gate that names no cause, and a passing run, give an empty list', async () => {
    const refused = await runSettleGates(ctx(['draft-read']), {
      registry: registryWith({ 'draft-read': async () => ({ outcome: 'refuse' }) }),
    });
    expect(refused.causes).toEqual([]);
    const passed = await runSettleGates(ctx(['draft-read']), { registry: registryWith({}) });
    expect(passed.refused).toBe(false);
    expect(passed.causes).toEqual([]);
  });
});
