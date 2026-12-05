import { describe, it, expect } from 'vitest';
import { CadenceStateZ, emptyState } from '../src/state.js';

// Phase 364 (364-01, T1): each `openDrafts` entry may carry a slice `key`.
// The field is optional with no default, so a pre-364 state keeps parsing and
// gains no key.

describe('openDrafts slice key (364-01)', () => {
  it('364-01/AC-9: a pre-364 openDrafts entry parses and gains no key', () => {
    const raw = {
      ...emptyState('slice-key'),
      openDrafts: [{ id: '363-01', since: '2026-12-03T19:03:33.164Z' }],
    };
    const parsed = CadenceStateZ.parse(raw);
    expect(parsed.openDrafts).toStrictEqual([{ id: '363-01', since: '2026-12-03T19:03:33.164Z' }]);
    expect(parsed.openDrafts[0]).not.toHaveProperty('key');
  });

  it('364-01/AC-9: an entry with a string key keeps it', () => {
    const raw = {
      ...emptyState('slice-key'),
      openDrafts: [{ id: '364-01', since: '2026-12-05T10:00:00.000Z', key: 'K1' }],
    };
    expect(CadenceStateZ.parse(raw).openDrafts[0]?.key).toBe('K1');
  });
});
