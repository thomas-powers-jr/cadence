import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractOverrideTargets, parseLockfilePackages, checkOverrideCoverage, findUnversionedOverrideKeys } from '../../../../scripts/check-lockfile-overrides.mjs';

// Phase 377 — the open Dependabot alerts against the root lockfile (hono,
// @hono/node-server, fast-uri, and the dev-only minimatch 10.x that eslint
// 10.8.1 and @typescript-eslint 8.66/8.67 pulled in) plus the semver 7.8.5
// below the website alert's 7.8.6 fix. Major-scoped caret pnpm.overrides
// floors in the private root package.json clear the first three and semver;
// the eslint and @typescript-eslint specifier bumps move minimatch to 11.x.
// Everything here reads the committed files off disk; nothing calls
// `pnpm audit` (offline determinism).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (...parts: string[]): string => readFileSync(join(ROOT, ...parts), 'utf8');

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

const NEW_TARGETS: Target[] = [
  { package: 'hono', sourceVersion: '^4.0.0', range: '^4.13.16' },
  { package: '@hono/node-server', sourceVersion: '^2.0.0', range: '^2.1.6' },
  { package: 'fast-uri', sourceVersion: '^3.0.0', range: '^3.1.9' },
  { package: 'semver', sourceVersion: '^7.0.0', range: '^7.8.6' },
];

const LOCKFILE_FLOORS: { package: string; floor: Floor }[] = [
  { package: 'hono', floor: [4, 13, 16] },
  { package: '@hono/node-server', floor: [2, 1, 6] },
  { package: 'fast-uri', floor: [3, 1, 9] },
  { package: 'semver', floor: [7, 8, 6] },
  { package: 'minimatch', floor: [11, 0, 8] },
];

const ALERTED = ['hono', '@hono/node-server', 'fast-uri', 'semver', 'minimatch'];

const PUBLISHED = ['core', 'types', 'host-claude-code', 'host-codex', 'host-toolkit', 'checkpoint'] as const;

describe('phase 377: the root advisory floors', () => {
  it('377-01/AC-1: the root overrides declare exactly the four new floors and drop the old hono and fast-uri keys', () => {
    const targets: Target[] = extractOverrideTargets(JSON.parse(read('package.json')));
    for (const target of NEW_TARGETS) {
      expect(targets.filter((t) => t.package === target.package), target.package).toEqual([target]);
    }
    expect(targets.filter((t) => t.package === 'hono' && t.sourceVersion === '<4.13.7')).toEqual([]);
    expect(targets.filter((t) => t.package === 'fast-uri' && t.sourceVersion === '<3.1.8')).toEqual([]);
    // A bare key ("hono": ...) is invisible to extractOverrideTargets but still
    // applied by pnpm, so none may exist.
    expect(findUnversionedOverrideKeys(JSON.parse(read('package.json')))).toEqual([]);
  });

  it('377-01/AC-2: the root lockfile resolves the alerted packages at or above their fixes with no coverage failure', () => {
    const manifest = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> };
    const targets: Target[] = extractOverrideTargets(manifest);
    const lockfilePackages: Resolved[] = parseLockfilePackages(read('pnpm-lock.yaml'));
    expect(checkOverrideCoverage(targets, lockfilePackages).failures).toEqual([]);

    for (const { package: name, floor } of LOCKFILE_FLOORS) {
      const instances = lockfilePackages.filter((p) => p.package === name);
      expect(instances.length, `${name} resolves in pnpm-lock.yaml`).toBeGreaterThanOrEqual(1);
      expect(instances.filter((p) => !atOrAbove(p.version, floor)), `${name} below floor`).toEqual([]);
    }

    expect(manifest.devDependencies['eslint']).toBe('^10.17.0');
    expect(manifest.devDependencies['@typescript-eslint/eslint-plugin']).toBe('^8.76.0');
    expect(manifest.devDependencies['@typescript-eslint/parser']).toBe('^8.76.0');
  });

  it('377-01/AC-6: no published package is private or names an alerted package, and core keeps its MCP SDK range', () => {
    for (const pkg of PUBLISHED) {
      const manifest = JSON.parse(read('packages', pkg, 'package.json')) as Record<string, unknown>;
      expect(manifest['private'], pkg).not.toBe(true);
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        const deps = (manifest[field] ?? {}) as Record<string, string>;
        for (const name of ALERTED) {
          expect(Object.keys(deps), `${pkg} ${field}`).not.toContain(name);
        }
      }
    }
    const core = JSON.parse(read('packages', 'core', 'package.json')) as { dependencies: Record<string, string> };
    expect(core.dependencies['@modelcontextprotocol/sdk']).toBe('^1.31.0');
  });

  it('377-01/AC-8: the eight manifests that declare vitest declare ^4.1.12, and the lockfiles resolve @vitest/mocker at 4.1.12 or above', () => {
    const manifests = [
      'package.json',
      'website/package.json',
      'packages/checkpoint/package.json',
      'packages/core/package.json',
      'packages/host-claude-code/package.json',
      'packages/host-codex/package.json',
      'packages/host-toolkit/package.json',
      'packages/testkit/package.json',
    ];
    for (const relPath of manifests) {
      const pkg = JSON.parse(read(relPath)) as { devDependencies?: Record<string, string> };
      expect(pkg.devDependencies?.['vitest'], relPath).toBe('^4.1.12');
    }
    for (const lockfile of ['pnpm-lock.yaml', 'website/pnpm-lock.yaml']) {
      const mockers = parseLockfilePackages(read(lockfile)).filter((p) => p.package === '@vitest/mocker');
      expect(mockers.length, lockfile).toBeGreaterThanOrEqual(1);
      expect(mockers.filter((p) => !atOrAbove(p.version, [4, 1, 12])), lockfile).toEqual([]);
    }
  });
});
