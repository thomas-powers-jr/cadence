import { describe, it, expect } from 'vitest';
import { CadenceConfigZ, defaultConfig } from '../src/config.js';

/**
 * Mirrors core's `loadConfig` (`packages/core/src/config/loader.ts`): the
 * user's config.json is spread over `defaultConfig` one level deep — a
 * plain-object value is merged key by key over the matching default object,
 * anything else replaces it — and the result is parsed with `CadenceConfigZ`.
 * The types package cannot import core, so the merge is reproduced here.
 */
function mergeLikeLoadConfig(user: Record<string, unknown>): unknown {
  const merged: Record<string, unknown> = { ...defaultConfig };
  for (const [k, v] of Object.entries(user)) {
    if (v !== null && typeof v === 'object' && !Array.isArray(v) &&
        merged[k] !== null && typeof merged[k] === 'object' && !Array.isArray(merged[k])) {
      merged[k] = { ...(merged[k] as Record<string, unknown>), ...(v as Record<string, unknown>) };
    } else {
      merged[k] = v;
    }
  }
  return merged;
}

describe('verification.gateChangingPaths (phase 371)', () => {
  it('371-01/AC-6: defaultConfig — the base loadConfig merges user config over — holds []', () => {
    expect(defaultConfig.verification.gateChangingPaths).toEqual([]);
  });

  it('371-01/AC-6: a config.json verification object without the key resolves [] through the loadConfig merge', () => {
    const merged = mergeLikeLoadConfig({
      profile: 'standard',
      verification: {
        testGlobs: ['packages/**/*.test.ts'],
        coverageMode: 'assertion',
        coverageScheme: 'phase-qualified',
        testCommand: 'pnpm test',
      },
    });
    const cfg = CadenceConfigZ.parse(merged);
    expect(cfg.verification.gateChangingPaths).toEqual([]);
    expect(cfg.verification.coverageMode).toBe('assertion');
  });

  it('371-01/AC-6: a direct schema parse of a verification object missing the key resolves [] via the field-level default', () => {
    const cfg = CadenceConfigZ.parse({
      ...defaultConfig,
      verification: { testGlobs: ['packages/**/*.test.ts'], coverageMode: 'assertion' },
    });
    expect(cfg.verification.gateChangingPaths).toEqual([]);
  });

  it('371-01/AC-6: dropping the whole verification object resolves [] via the object-level .default({...}) literal', () => {
    const { verification: _drop, ...withoutVerification } = defaultConfig;
    const cfg = CadenceConfigZ.parse(withoutVerification);
    expect(cfg.verification.gateChangingPaths).toEqual([]);
  });

  it('a configured gateChangingPaths list is kept as written (phase 371)', () => {
    const cfg = CadenceConfigZ.parse(
      mergeLikeLoadConfig({ verification: { gateChangingPaths: ['packages/core/src/gates/**'] } }),
    );
    expect(cfg.verification.gateChangingPaths).toEqual(['packages/core/src/gates/**']);
  });
});
