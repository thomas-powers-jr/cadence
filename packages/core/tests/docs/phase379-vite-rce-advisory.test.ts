import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractOverrideTargets, parseLockfilePackages, checkOverrideCoverage } from '../../../../scripts/check-lockfile-overrides.mjs';

// Phase 379 — GHSA-p4f5-76q4-ffq7 (critical, published 2026-12-16): a
// network-exposed Vite dev server permits remote code execution; on the 7.x
// line vite >=7.0.0 <7.3.8 is vulnerable, patched in 7.3.8. The root lockfile
// resolved the dev-only vite 7.3.7 that vitest pulls in as a peer, held there
// by phase 260's override key, which phase 334 raised in place to ^7.3.7. This
// phase raises the same key to ^7.3.8 (rec-20261216-004). Everything here
// reads the committed repo files off disk; nothing calls `pnpm audit`
// (offline determinism), so the critical -> 0 audit drop is PR evidence.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (...parts: string[]): string => readFileSync(join(ROOT, ...parts), 'utf8');
const lines = (...parts: string[]): string[] => read(...parts).split(/\r?\n/);

type Floor = [number, number, number];
type Target = { package: string; sourceVersion: string; range: string };
type Resolved = { package: string; version: string };

const atOrAbove = (version: string, floor: Floor): boolean => {
  const parts = version.split('.').slice(0, 3).map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const a = parts[i] ?? 0;
    const b = floor[i] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
};

describe('phase 379: the root vite floor clears GHSA-p4f5-76q4-ffq7', () => {
  const targets: Target[] = extractOverrideTargets(JSON.parse(read('package.json')));

  it('379-01/AC-1: the one vite override key is raised in place to ^7.3.8', () => {
    expect(targets.filter((t) => t.package === 'vite')).toEqual([
      { package: 'vite', sourceVersion: '^6.0.0 || ^7.0.0 || ^8.0.0', range: '^7.3.8' },
    ]);
  });

  it('379-01/AC-2: the root lockfile resolves one vite version, 7.3.8 or above on the 7.x line', () => {
    const lockfilePackages: Resolved[] = parseLockfilePackages(read('pnpm-lock.yaml'));
    const result = checkOverrideCoverage(targets, lockfilePackages);
    expect(result.failures).toEqual([]);
    expect(result.ok).toBe(true);

    const instances = lockfilePackages.filter((p) => p.package === 'vite');
    // Non-vacuity: vite is actually in the root tree.
    expect(instances.length, 'vite resolves in pnpm-lock.yaml').toBeGreaterThanOrEqual(1);
    const versions = [...new Set(instances.map((p) => p.version))];
    expect(versions, 'vite distinct versions').toHaveLength(1);
    const [version] = versions;
    expect(version).toMatch(/^7\./);
    // A release, not a prerelease: `7.3.8-beta.1` would pass the numeric
    // comparison below but sorts before 7.3.8.
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(atOrAbove(version ?? '0.0.0', [7, 3, 8]), `vite ${version} below 7.3.8`).toBe(true);
    // parseLockfilePackages reads only the `packages:` section; a stale
    // snapshot or importer line naming the old peer would slip past it.
    expect(read('pnpm-lock.yaml')).not.toContain('vite@7.3.7');
  });

  it('379-01/AC-3: ROADMAP and MILESTONES record phase 379', () => {
    expect(lines('.cadence', 'ROADMAP.md').some((l) => l.startsWith('### Phase 379'))).toBe(true);
    expect(lines('.cadence', 'MILESTONES.md').some((l) => l.startsWith('- **Phase 379**'))).toBe(true);
  });
});
