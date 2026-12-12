import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Phase 369 (D-CI, D-CK, D-CM): checkpoint is the sixth published package,
// shipped as @thomas-powers-jr/cadence-checkpoint with the bin
// `cadence-checkpoint`. These tests pin what the tarball holds and what the
// manifest declares; `pnpm test` builds dist/ (tsc) before vitest runs.

const PKG_DIR = join(__dirname, '..');
const CORE_DIR = join(PKG_DIR, '..', 'core');

interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  description?: string;
  license?: string;
  bin?: Record<string, string>;
  publishConfig?: { access?: string };
  repository?: { type?: string; url?: string; directory?: string };
}

function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest;
}

interface PackReport {
  files: { path: string }[];
}

describe('the published checkpoint package', () => {
  it('369-01/AC-1: npm pack --dry-run holds the bin, the build, a README and a LICENSE, and no sources, tests, coverage or tsbuildinfo', () => {
    const r = spawnSync('npm', ['pack', '--dry-run', '--json'], {
      cwd: PKG_DIR,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
    expect(r.status, r.stderr).toBe(0);
    const reports = JSON.parse(r.stdout) as PackReport[];
    expect(reports).toHaveLength(1);
    const paths = (reports[0]?.files ?? []).map((f) => f.path.replace(/\\/g, '/'));

    for (const required of ['package.json', 'README.md', 'LICENSE', 'bin/checkpoint.cjs', 'dist/index.js', 'dist/cli.js']) {
      expect(paths, required).toContain(required);
    }
    expect(paths.filter((p) => p.startsWith('src/'))).toEqual([]);
    expect(paths.filter((p) => p.startsWith('tests/'))).toEqual([]);
    expect(paths.filter((p) => p.startsWith('coverage/'))).toEqual([]);
    expect(paths.filter((p) => p.endsWith('.tsbuildinfo'))).toEqual([]);
  });

  it('369-01/AC-2: the manifest is public, at core\'s version, and names the bin cadence-checkpoint', () => {
    const pkg = readManifest(PKG_DIR);
    const core = readManifest(CORE_DIR);

    expect(pkg.name).toBe('@thomas-powers-jr/cadence-checkpoint');
    expect(Object.keys(pkg)).not.toContain('private');
    expect(pkg.version).toBe(core.version);
    expect(pkg.bin).toEqual({ 'cadence-checkpoint': './bin/checkpoint.cjs' });
    expect(pkg.publishConfig?.access).toBe('public');
    expect(pkg.repository?.url).toBe(core.repository?.url);
    expect(pkg.repository?.directory).toBe('packages/checkpoint');
    expect(pkg.license).toBe(core.license);
    expect(typeof pkg.description).toBe('string');
    expect(pkg.description).not.toContain('working name');
  });
});
