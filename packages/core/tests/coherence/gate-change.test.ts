import { describe, it, expect } from 'vitest';
import { matchGateChangingFiles } from '../../src/coherence/gate-change.js';

describe('matchGateChangingFiles (phase 371)', () => {
  it('371-01/AC-1: returns the task files that match a gate-changing pattern, in input order, and leaves out coherence/check.ts', () => {
    const patterns = [
      'packages/core/src/gates/**',
      'packages/core/src/services/settle*.ts',
      'packages/checkpoint/src/**',
    ];
    const files = [
      'packages/core/src/gates/registry.ts',
      'packages/core/src/services/settle-diff.ts',
      'packages/core/src/services/settlement.ts',
      'packages/checkpoint/src/state.ts',
      'packages/core/src/coherence/check.ts',
    ];
    const matched = matchGateChangingFiles(files, patterns);
    expect(matched).toStrictEqual([
      'packages/core/src/gates/registry.ts',
      'packages/core/src/services/settle-diff.ts',
      'packages/core/src/services/settlement.ts',
      'packages/checkpoint/src/state.ts',
    ]);
    expect(matched).not.toContain('packages/core/src/coherence/check.ts');
  });

  it('returns [] for an empty pattern list and de-duplicates repeated files', () => {
    expect(matchGateChangingFiles(['packages/core/src/gates/registry.ts'], [])).toStrictEqual([]);
    expect(
      matchGateChangingFiles(
        ['src/gates/a.ts', 'src/gates/a.ts', 'src/util/b.ts'],
        ['src/gates/**', 'src/**'],
      ),
    ).toStrictEqual(['src/gates/a.ts', 'src/util/b.ts']);
  });
});
