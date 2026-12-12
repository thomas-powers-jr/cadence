import { describe, it, expect } from 'vitest';
import type { GateProvenance } from '@thomas-powers-jr/cadence-types';
import { gateChangeReviewGaps } from '../../src/coherence/gate-change.js';

/**
 * Phase 371 (371-01, T3): `gateChangeReviewGaps` reads only the `code-review`
 * and `deep-verify` entries of a settle's `gates[]` and reports each one that
 * is missing, skipped, or served by mock / a fallback / an empty diff.
 */
describe('gateChangeReviewGaps (phase 371)', () => {
  it('371-01/AC-7: a skipped code-review and a mock deep-verify are both gaps', () => {
    const gates: GateProvenance[] = [
      { gate: 'code-review', status: 'skipped', skipReason: 'not in the active tier × profile gate set' },
      { gate: 'deep-verify', status: 'ran', observedProvider: 'mock' },
    ];
    const gaps = gateChangeReviewGaps(gates);
    expect(gaps).toHaveLength(2);
    expect(gaps[0]?.gate).toBe('code-review');
    expect(gaps[0]?.detail).toContain('code-review');
    expect(gaps[0]?.detail).toContain('not in the active tier × profile gate set');
    expect(gaps[1]?.gate).toBe('deep-verify');
    expect(gaps[1]?.detail).toContain('deep-verify');
    expect(gaps[1]?.detail).toContain('mock');
  });

  it('371-01/AC-8: a real host-cli code-review and deep-verify leave no gap', () => {
    const gates: GateProvenance[] = [
      { gate: 'code-review', status: 'ran', provider: 'host-cli', providerSelection: 'configured' },
      { gate: 'deep-verify', status: 'ran', observedProvider: 'host-cli' },
    ];
    expect(gateChangeReviewGaps(gates)).toEqual([]);
  });

  it('per-task-verify entries in the list are ignored', () => {
    const gates: GateProvenance[] = [
      { gate: 'per-task-verify', status: 'ran', observedProvider: 'mock', taskId: 'T1' },
      { gate: 'code-review', status: 'ran', provider: 'host-cli', providerSelection: 'configured' },
      { gate: 'deep-verify', status: 'ran', observedProvider: 'host-cli' },
    ];
    expect(gateChangeReviewGaps(gates)).toEqual([]);
  });

  it('371-01/AC-9: a fallback code-review with no deep-verify entry gives two gaps', () => {
    const gates: GateProvenance[] = [
      { gate: 'code-review', status: 'ran', provider: 'host-cli', providerSelection: 'fallback' },
    ];
    const gaps = gateChangeReviewGaps(gates);
    expect(gaps).toHaveLength(2);
    expect(gaps[0]?.gate).toBe('code-review');
    expect(gaps[0]?.detail).toContain('code-review');
    expect(gaps[0]?.detail).toContain('fallback');
    expect(gaps[1]?.gate).toBe('deep-verify');
    expect(gaps[1]?.detail).toContain('deep-verify');
  });

  it('371-01/AC-9: an empty-diff code-review with a host-cli deep-verify gives one gap', () => {
    const gates: GateProvenance[] = [
      { gate: 'code-review', status: 'ran', provider: 'host-cli', providerSelection: 'empty-diff' },
      { gate: 'deep-verify', status: 'ran', observedProvider: 'host-cli' },
    ];
    const gaps = gateChangeReviewGaps(gates);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]?.gate).toBe('code-review');
    expect(gaps[0]?.detail).toContain('code-review');
    expect(gaps[0]?.detail).toContain('empty-diff');
  });

  it('a deep-verify that ran with host-cli recorded but whose verifier failed (--allow-verifier-failure) is a gap', () => {
    const gates = [
      { gate: 'code-review' as const, status: 'ran' as const, provider: 'host-cli', providerSelection: 'configured' as const },
      { gate: 'deep-verify' as const, status: 'ran' as const, observedProvider: 'host-cli' },
    ];
    expect(gateChangeReviewGaps(gates)).toStrictEqual([]);
    const gaps = gateChangeReviewGaps(gates, { deepVerifyFailed: true });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]?.gate).toBe('deep-verify');
    expect(gaps[0]?.detail).toContain('--allow-verifier-failure');
  });

  it('a code-review that ran with no provider and a deep-verify that ran with no observed provider are gaps', () => {
    const gaps = gateChangeReviewGaps([
      { gate: 'code-review', status: 'ran' },
      { gate: 'deep-verify', status: 'ran' },
    ]);
    expect(gaps.map((g) => g.gate)).toStrictEqual(['code-review', 'deep-verify']);
    expect(gaps[0]?.detail).toContain('no provider recorded');
    expect(gaps[1]?.detail).toContain('no observed provider recorded');
  });
});
