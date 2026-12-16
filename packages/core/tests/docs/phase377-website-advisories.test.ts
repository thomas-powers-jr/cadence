import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractOverrideTargets, parseLockfilePackages, checkOverrideCoverage, findUnversionedOverrideKeys } from '../../../../scripts/check-lockfile-overrides.mjs';

// Phase 377 — clear the website's open Dependabot alerts with declared
// specifier bumps and major-scoped pnpm.overrides floors in
// website/package.json. `vitest` moves to ^4.1.12 here and in every other
// workspace at once (phase 260 pins one vitest range across all of them),
// which lifts @vitest/mocker to 4.1.12; no vitest override is needed, and one
// would make the lockfile importer's specifier differ from the manifest's
// (phase 328's AC-5). css-what crosses a major (^7.0.0 -> ^8.1.0) because
// svgo still asks for ^7. No minimatch override: minimatch 11 removed
// `matchOne`, which typedoc calls (rec-20261216-002). Everything here reads the
// committed files off disk; nothing calls `pnpm audit` (offline determinism).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (...parts: string[]): string => readFileSync(join(ROOT, ...parts), 'utf8');

const atOrAbove = (version: string, floor: [number, number, number]): boolean => {
  const parts = version.split('.').slice(0, 3).map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const a = parts[i] ?? 0;
    const b = floor[i] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
};

interface WebsiteManifest {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  pnpm?: { overrides?: Record<string, string> };
}

const manifest = (): WebsiteManifest & Record<string, unknown> =>
  JSON.parse(read('website', 'package.json')) as WebsiteManifest & Record<string, unknown>;

describe('phase 377: the website advisory floors', () => {
  it('377-01/AC-3: the website manifest declares astro ^7.4.7, declares vitest ^4.1.12, declares the four floors, and has no vitest or minimatch override', () => {
    const pkg = manifest();
    expect(pkg.dependencies['astro']).toBe('^7.4.7');
    expect(pkg.devDependencies['vitest']).toBe('^4.1.12');
    const targets = extractOverrideTargets(pkg);
    const only = (name: string) => targets.filter((t) => t.package === name);
    expect(only('postcss-selector-parser')).toEqual([
      { package: 'postcss-selector-parser', sourceVersion: '^6.0.0', range: '^6.1.5' },
    ]);
    expect(only('i18next')).toEqual([{ package: 'i18next', sourceVersion: '^26.0.0', range: '^26.3.4' }]);
    expect(only('semver')).toEqual([{ package: 'semver', sourceVersion: '^7.0.0', range: '^7.8.6' }]);
    expect(only('css-what')).toEqual([{ package: 'css-what', sourceVersion: '^7.0.0', range: '^8.1.0' }]);
    expect(only('vitest')).toEqual([]);
    expect(only('minimatch')).toEqual([]);
    // The parsed view drops a bare key ("minimatch": ...) and reads a
    // parent-scoped key ("typedoc>minimatch@^10": ...) as another package, so
    // the raw keys are checked too.
    const keys = Object.keys(pkg.pnpm?.overrides ?? {});
    expect(keys.filter((k) => /(^|>)(minimatch|vitest)(@|$)/.test(k))).toEqual([]);
    expect(findUnversionedOverrideKeys(pkg)).toEqual([]);
  });

  it('377-01/AC-4: the website lockfile resolves the alerted packages at or above their fixes with no coverage failure', () => {
    const targets = extractOverrideTargets(manifest());
    const lockfilePackages = parseLockfilePackages(read('website', 'pnpm-lock.yaml'));
    expect(checkOverrideCoverage(targets, lockfilePackages).failures).toEqual([]);
    const floors: Array<[string, [number, number, number]]> = [
      ['astro', [7, 4, 7]],
      ['i18next', [26, 3, 4]],
      ['semver', [7, 8, 6]],
      ['postcss-selector-parser', [6, 1, 5]],
      ['@vitest/mocker', [4, 1, 12]],
      ['css-what', [8, 1, 0]],
    ];
    for (const [name, floor] of floors) {
      const instances = lockfilePackages.filter((p) => p.package === name);
      expect(instances.length, name).toBeGreaterThanOrEqual(1);
      expect(instances.filter((p) => !atOrAbove(p.version, floor)), name).toEqual([]);
    }
  });
});
