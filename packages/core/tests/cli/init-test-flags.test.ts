import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CADENCE_CLI = join(__dirname, '../../dist/cli/index.js');

function run(
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv = {},
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const base: NodeJS.ProcessEnv = { ...process.env };
    // Keep the provider resolution non-interactive and deterministic.
    delete base.CADENCE_PROMPTER_SCRIPT;
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], {
      cwd,
      env: { ...base, ...env },
    });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('exit', (code) => resolve({ stdout, stderr, code: code ?? 0 }));
  });
}

function lines(s: string): string[] {
  return s.split(/\r?\n/);
}

function readVerification(root: string): Record<string, unknown> {
  const cfg = JSON.parse(readFileSync(join(root, '.cadence', 'config.json'), 'utf8')) as {
    verification: Record<string, unknown>;
  };
  return cfg.verification;
}

async function writeVitestPackageJson(root: string): Promise<void> {
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ scripts: { test: 'vitest run' } }, null, 2),
  );
}

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('cadence init --test-command / --test-glob (phase 385)', () => {
  it('385-01/AC-1: --test-command replaces the derived command in config.json', async () => {
    active = await tempRepo();
    await writeVitestPackageJson(active.root);

    const r = await run(['init', '--test-command', 'pnpm run test:unit'], active.root);

    expect(r.code).toBe(0);
    expect(readVerification(active.root).testCommand).toBe('pnpm run test:unit');
  });

  it('385-01/AC-2: repeated --test-glob replaces the derived globs, in the given order', async () => {
    active = await tempRepo();

    const r = await run(
      ['init', '--test-glob', 'src/**/*.{test,spec}.ts', '--test-glob', 'e2e/*.test.ts'],
      active.root,
    );

    expect(r.code).toBe(0);
    expect(readVerification(active.root).testGlobs).toEqual([
      'src/**/*.{test,spec}.ts',
      'e2e/*.test.ts',
    ]);
  });

  it('385-01/AC-3: without the flags, init still derives both values', async () => {
    active = await tempRepo();
    await writeVitestPackageJson(active.root);

    const r = await run(['init'], active.root);

    expect(r.code).toBe(0);
    const v = readVerification(active.root);
    expect(v.testCommand).toBe('npm test');
    expect(v.testGlobs).toEqual([
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/*.test.js',
      '**/*.test.jsx',
      '**/*.test.mjs',
      '**/*.test.cjs',
    ]);
  });

  it('385-01/AC-4: a blank flag value is refused (exit 2, flag named) before anything is written', async () => {
    active = await tempRepo();

    const commandRuns = [
      ['init', '--test-command', ''],
      ['init', '--test-command', '   '],
    ];
    const globRuns = [
      ['init', '--test-glob', ''],
      ['init', '--dry-run', '--test-glob', '  '],
      ['init', '--test-glob', 'e2e/*.test.ts', '--test-glob', ''],
    ];

    for (const args of commandRuns) {
      const r = await run(args, active.root);
      expect(r.code, args.join(' ')).toBe(2);
      expect(r.stderr, args.join(' ')).toContain('--test-command');
    }
    for (const args of globRuns) {
      const r = await run(args, active.root);
      expect(r.code, args.join(' ')).toBe(2);
      expect(r.stderr, args.join(' ')).toContain('--test-glob');
    }
    expect(existsSync(join(active.root, '.cadence'))).toBe(false);
  });

  it('385-01/AC-5: --dry-run previews the flag values and writes nothing', async () => {
    active = await tempRepo();

    const r = await run(
      ['init', '--dry-run', '--test-command', 'pnpm run test:unit', '--test-glob', 'e2e/*.test.ts'],
      active.root,
    );

    expect(r.code).toBe(0);
    const out = lines(r.stdout);
    expect(out).toContain('  test command  pnpm [arguments not shown]  (from --test-command)');
    expect(out).toContain('  test globs    e2e/*.test.ts  (from --test-glob)');
    expect(r.stdout).not.toContain('test:unit');
    expect(r.stderr).not.toContain('test:unit');
    expect(existsSync(join(active.root, '.cadence'))).toBe(false);
  });

  it('385-01/AC-6: the real init summary names flag values with their source', async () => {
    active = await tempRepo();

    const r = await run(
      ['init', '--test-command', 'pnpm run test:unit', '--test-glob', 'e2e/*.test.ts'],
      active.root,
    );

    expect(r.code).toBe(0);
    const out = lines(r.stdout);
    expect(out).toContain('  test command  pnpm [arguments not shown]  (from --test-command)');
    expect(out).toContain('  test globs    e2e/*.test.ts  (from --test-glob)');
    expect(r.stdout).not.toContain('test:unit');
    expect(r.stderr).not.toContain('test:unit');
  });

  it('385-01/AC-9: the real init layout line still comes from the detected globs', async () => {
    active = await tempRepo();
    await mkdir(join(active.root, 'packages', 'a'), { recursive: true });
    await writeFile(
      join(active.root, 'packages', 'a', 'package.json'),
      JSON.stringify({ name: 'a' }, null, 2),
    );

    const r = await run(['init', '--test-glob', 'e2e/*.test.ts'], active.root);

    expect(r.code).toBe(0);
    expect(lines(r.stdout)).toContain('  layout        monorepo (packages/)');
    expect(readVerification(active.root).testGlobs).toEqual(['e2e/*.test.ts']);
  });

  it('385-01/AC-10: the flags are refused in the modes that never write config.json', async () => {
    active = await tempRepo();

    const ci = await run(['init', '--ci', '--test-command', 'pnpm test'], active.root);
    expect(ci.code).toBe(2);
    expect(ci.stderr).toContain('--test-command');

    const claudeMd = await run(
      ['init', '--claude-md', '--test-glob', 'e2e/*.test.ts'],
      active.root,
    );
    expect(claudeMd.code).toBe(2);
    expect(claudeMd.stderr).toContain('--test-glob');

    expect(existsSync(join(active.root, '.github', 'workflows'))).toBe(false);
    expect(existsSync(join(active.root, 'CLAUDE.md'))).toBe(false);
    expect(existsSync(join(active.root, '.cadence'))).toBe(false);
  });
});
