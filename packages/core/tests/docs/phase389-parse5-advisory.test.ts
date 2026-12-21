import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractOverrideTargets,
  parseLockfilePackages,
  checkOverrideCoverage,
  findUnversionedOverrideKeys,
} from '../../../../scripts/check-lockfile-overrides.mjs';

// Phase 389 — clear GHSA-wp8c-jm64-5g84 (parse5 >= 7.0.0 < 8.1.1, high) from
// the website lockfile. parse5 arrives through hast-util-from-html and
// hast-util-raw; their current releases (2.1.0 and 9.2.2) depend on parse5
// ^8, so two dependent-scoped floors in website/package.json move parse5 to
// 8.1.1 without a parse5 override (which would cross a major under packages
// still asking for ^7). Everything here reads the committed files off disk;
// nothing calls `pnpm audit` (offline determinism).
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
  pnpm?: { overrides?: Record<string, string> };
}

const manifest = (): WebsiteManifest & Record<string, unknown> =>
  JSON.parse(read('website', 'package.json')) as WebsiteManifest & Record<string, unknown>;

describe('phase 389: the website parse5 advisory floors', () => {
  it('389-01/AC-1: the website manifest declares the hast-util-raw and hast-util-from-html floors and no parse5 override', () => {
    const pkg = manifest();
    const targets = extractOverrideTargets(pkg);
    const only = (name: string) => targets.filter((t) => t.package === name);
    expect(only('hast-util-raw')).toEqual([
      { package: 'hast-util-raw', sourceVersion: '^9.0.0', range: '^9.2.2' },
    ]);
    expect(only('hast-util-from-html')).toEqual([
      { package: 'hast-util-from-html', sourceVersion: '^2.0.0', range: '^2.1.0' },
    ]);
    expect(only('parse5')).toEqual([]);
    // The parsed view drops bare and parent-scoped keys, so the raw keys are checked too.
    const keys = Object.keys(pkg.pnpm?.overrides ?? {});
    expect(keys.filter((k) => /(^|>)parse5(@|$)/.test(k))).toEqual([]);
    expect(findUnversionedOverrideKeys(pkg)).toEqual([]);
  });

  it('389-01/AC-2: the website lockfile resolves one parse5 at or above 8.1.1 through the raised dependents, with no coverage failure', () => {
    const targets = extractOverrideTargets(manifest());
    const lockfilePackages = parseLockfilePackages(read('website', 'pnpm-lock.yaml'));
    expect(checkOverrideCoverage(targets, lockfilePackages).failures).toEqual([]);
    const floors: Array<[string, [number, number, number]]> = [
      ['parse5', [8, 1, 1]],
      ['hast-util-raw', [9, 2, 2]],
      ['hast-util-from-html', [2, 1, 0]],
    ];
    for (const [name, floor] of floors) {
      const versions = [...new Set(lockfilePackages.filter((p) => p.package === name).map((p) => p.version))];
      expect(versions.length, name).toBe(1);
      expect(atOrAbove(versions[0] ?? '0.0.0', floor), `${name} ${versions[0] ?? '(none)'}`).toBe(true);
    }
  });

  it('389-01/AC-3: ROADMAP.md and MILESTONES.md carry the Phase 389 entries', () => {
    expect(read('.cadence', 'ROADMAP.md')).toMatch(/^### Phase 389/m);
    expect(read('.cadence', 'MILESTONES.md')).toMatch(/^- \*\*Phase 389\*\*/m);
  });
});
