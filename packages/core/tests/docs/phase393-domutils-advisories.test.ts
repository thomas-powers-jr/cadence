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

// Phase 393 — clear GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr (domutils
// <= 4.0.2, high, fixed in 4.1.0) from the website lockfile. domutils arrives
// through astro -> svgo -> css-select. The newest svgo still asks for
// css-select ^6, so an override moves css-select to 7, which depends on
// domutils ^4.0.2. That range still admits the vulnerable 4.0.2, so AC-2 pins
// the version the lockfile resolves. Everything here reads the committed files
// off disk; nothing calls `pnpm audit` (offline determinism).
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

describe('phase 393: the website domutils advisories', () => {
  it('393-01/AC-1: the website manifest overrides css-select and does not override domutils', () => {
    const pkg = manifest();
    expect(extractOverrideTargets(pkg).filter((t) => t.package === 'css-select')).toEqual([
      { package: 'css-select', sourceVersion: '^6.0.0', range: '^7.0.0' },
    ]);
    // The parsed view drops bare and parent-scoped keys, so the raw keys are checked too.
    const keys = Object.keys(pkg.pnpm?.overrides ?? {});
    expect(keys.filter((k) => /(^|>)domutils(@|$)/.test(k))).toEqual([]);
    expect(findUnversionedOverrideKeys(pkg)).toEqual([]);
  });

  it('393-01/AC-2: the website lockfile resolves one domutils at or above 4.1.0 and one css-select at or above 7.0.0, with no coverage failure', () => {
    const lockfilePackages = parseLockfilePackages(read('website', 'pnpm-lock.yaml'));
    expect(
      checkOverrideCoverage(extractOverrideTargets(manifest()), lockfilePackages).failures,
    ).toEqual([]);
    const floors: Array<[string, [number, number, number]]> = [
      ['domutils', [4, 1, 0]],
      ['css-select', [7, 0, 0]],
    ];
    for (const [name, floor] of floors) {
      const versions = [
        ...new Set(lockfilePackages.filter((p) => p.package === name).map((p) => p.version)),
      ];
      expect(versions.length, name).toBe(1);
      expect(atOrAbove(versions[0] ?? '0.0.0', floor), `${name} ${versions[0] ?? '(none)'}`).toBe(true);
    }
  });

  it('393-01/AC-3: ROADMAP.md and MILESTONES.md carry the Phase 393 entries', () => {
    expect(read('.cadence', 'ROADMAP.md')).toMatch(/^### Phase 393/m);
    expect(read('.cadence', 'MILESTONES.md')).toMatch(/^- \*\*Phase 393\*\*/m);
  });
});
