import { describe, it, expect } from 'vitest';
import { emptyState } from '@thomas-powers-jr/cadence-types';
import type { Draft } from '@thomas-powers-jr/cadence-types';
import { coherenceCheck } from '../../src/coherence/check.js';

function draftWithTier(tier: Draft['tier'], files: string[]): Draft {
  return {
    schemaVersion: 1 as const,
    id: '371-01',
    phase: '371-gate-change-warning',
    tier,
    title: 'demo',
    objective: 'do thing',
    acceptanceCriteria: [{ id: 'AC-1', name: '', given: 'x', when: 'y', then: 'z' }],
    tasks: [
      {
        id: 'T1',
        name: 'edit registry',
        files,
        action: 'change x',
        verify: 'tests pass',
        stop: 'halt once the test is green',
        done: 'AC-1',
      },
    ],
    boundaries: [],
    status: 'PENDING' as const,
  };
}

describe('coherenceCheck GATE_CHANGE_TIER (phase 371)', () => {
  it('371-01/AC-2: a standard-tier draft touching a gate-changing path gets exactly one GATE_CHANGE_TIER warning', () => {
    const draft = draftWithTier('standard', ['packages/core/src/gates/registry.ts']);
    const result = coherenceCheck(draft, emptyState(), '', {
      gateChangingPaths: ['packages/core/src/gates/**'],
    });
    const gateIssues = result.issues.filter((i) => i.code === 'GATE_CHANGE_TIER');
    expect(gateIssues).toHaveLength(1);
    const issue = gateIssues[0]!;
    expect(issue.severity).toBe('warn');
    expect(issue.message).toContain('packages/core/src/gates/registry.ts');
    expect(issue.message).toContain('tier: standard');
    expect(result.issues.filter((i) => i.severity === 'block')).toStrictEqual([]);
  });

  it('371-01/AC-3: a complex draft with the pattern raises no GATE_CHANGE_TIER issue', () => {
    const draft = draftWithTier('complex', ['packages/core/src/gates/registry.ts']);
    const result = coherenceCheck(draft, emptyState(), '', {
      gateChangingPaths: ['packages/core/src/gates/**'],
    });
    expect(result.issues.filter((i) => i.code === 'GATE_CHANGE_TIER')).toStrictEqual([]);
  });

  it('371-01/AC-3: a standard draft with an empty pattern list raises no GATE_CHANGE_TIER issue', () => {
    const draft = draftWithTier('standard', ['packages/core/src/gates/registry.ts']);
    const result = coherenceCheck(draft, emptyState(), '', { gateChangingPaths: [] });
    expect(result.issues.filter((i) => i.code === 'GATE_CHANGE_TIER')).toStrictEqual([]);
    // Omitting the fourth argument is the same as an empty list.
    expect(
      coherenceCheck(draft, emptyState(), '').issues.filter((i) => i.code === 'GATE_CHANGE_TIER'),
    ).toStrictEqual([]);
  });

  it('a quick-fix draft also warns, once per draft, naming every matched file', () => {
    const draft = draftWithTier('quick-fix', ['src/gates/a.ts', 'src/gates/b.ts', 'src/util/c.ts']);
    const issues = coherenceCheck(draft, emptyState(), '', { gateChangingPaths: ['src/gates/**'] })
      .issues.filter((i) => i.code === 'GATE_CHANGE_TIER');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain('src/gates/a.ts');
    expect(issues[0]!.message).toContain('src/gates/b.ts');
    expect(issues[0]!.message).not.toContain('src/util/c.ts');
    expect(issues[0]!.message).toContain('tier: quick-fix');
  });
});
