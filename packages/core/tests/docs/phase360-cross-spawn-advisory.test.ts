import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractOverrideTargets, parseLockfilePackages, checkOverrideCoverage } from '../../../../scripts/check-lockfile-overrides.mjs';

// Phase 360 — GHSA-ghv9-86vm-4v8m (cross-spawn >=7.0.0 <7.1.0, critical,
// patched 7.1.0) turns `security-success` red on every PR. cross-spawn
// resolves through the root devDependency eslint and through
// @modelcontextprotocol/sdk (a production dependency of cadence-core, whose
// stdio client is the only cross-spawn user and is never imported by core).
// A major-scoped caret pnpm.overrides floor in the root package.json clears
// it in this repository. Everything here reads the committed files off disk;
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

const PUBLISHED = ['core', 'types', 'host-claude-code', 'host-codex', 'host-toolkit'] as const;

describe('phase 360: the cross-spawn floor', () => {
  it('360-01/AC-1: the root overrides declare exactly one cross-spawn floor, ^7.0.0 -> ^7.1.0', () => {
    const targets = extractOverrideTargets(JSON.parse(read('package.json')));
    expect(targets.filter((t) => t.package === 'cross-spawn')).toEqual([
      { package: 'cross-spawn', sourceVersion: '^7.0.0', range: '^7.1.0' },
    ]);
  });

  it('360-01/AC-2: the root lockfile resolves cross-spawn at or above 7.1.0 on 7.x with no coverage failure', () => {
    const targets = extractOverrideTargets(JSON.parse(read('package.json')));
    const lockfilePackages = parseLockfilePackages(read('pnpm-lock.yaml'));
    expect(checkOverrideCoverage(targets, lockfilePackages).failures).toEqual([]);
    const instances = lockfilePackages.filter((p) => p.package === 'cross-spawn');
    expect(instances.length).toBeGreaterThanOrEqual(1);
    expect(instances.filter((p) => !atOrAbove(p.version, [7, 1, 0]))).toEqual([]);
    expect(instances.filter((p) => p.version.split('.')[0] !== '7')).toEqual([]);
  });

  it('360-01/AC-3: no published package names cross-spawn, and core keeps its MCP SDK range', () => {
    for (const pkg of PUBLISHED) {
      const manifest = JSON.parse(read('packages', pkg, 'package.json')) as Record<string, unknown>;
      expect(manifest['private'], pkg).not.toBe(true);
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        const deps = (manifest[field] ?? {}) as Record<string, string>;
        expect(Object.keys(deps), `${pkg} ${field}`).not.toContain('cross-spawn');
      }
    }
    const core = JSON.parse(read('packages', 'core', 'package.json')) as { dependencies: Record<string, string> };
    expect(core.dependencies['@modelcontextprotocol/sdk']).toBe('^1.31.0');
  });
});
