// Phase 387 (387-01, T2): end-to-end proof that the code-review convergence
// budget line carries its count across separate `settle run` processes, and
// that `settle run --dry-run` prints the would-be attempt while writing
// nothing. Helpers are copied from settle-codereview-convergence.test.ts
// (that file is deliberately not edited).
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, execSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

const CADENCE_CLI = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'dist',
  'cli',
  'index.js',
);

function run(
  args: string[],
  cwd: string,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = { ...process.env, ANTHROPIC_API_KEY: '' };
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], { cwd, env });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('exit', (code) => resolve({ stdout, stderr, code: code ?? 0 }));
  });
}

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

async function initGitRepo(root: string): Promise<void> {
  execSync('git init -q', { cwd: root, stdio: 'ignore' });
  execSync('git config user.email "test@cadence.local"', { cwd: root, stdio: 'ignore' });
  execSync('git config user.name "Cadence Test"', { cwd: root, stdio: 'ignore' });
  execSync('git config commit.gpgsign false', { cwd: root, stdio: 'ignore' });
  await writeFile(join(root, '.gitignore'), '.cadence/state.json\n');
  execSync('git add .gitignore', { cwd: root, stdio: 'ignore' });
  execSync('git commit -q -m init', { cwd: root, stdio: 'ignore' });
}

/** Merge a patch into .cadence/config.json (profile / notify / convergence). */
async function patchConfig(
  root: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const cfgPath = join(root, '.cadence', 'config.json');
  const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
  Object.assign(cfg, patch);
  await writeFile(cfgPath, JSON.stringify(cfg, null, 2));
}

async function rewireT1(root: string, relPath: string): Promise<void> {
  const draftPath = join(root, '.cadence/phases/01-foundation/01-01-DRAFT.md');
  let body = await readFile(draftPath, 'utf8');
  body = body.replace(/- files: `path\/to\/file\.ts`/, `- files: \`${relPath}\``);
  await writeFile(draftPath, body, 'utf8');
}

async function seedAcCoverage(root: string, acId: string): Promise<void> {
  const p = join(root, 'packages/core/tests/foo.test.ts');
  await mkdir(dirname(p), { recursive: true });
  await writeFile(
    p,
    `it('${acId} coverage fixture', () => { expect(true).toBe(true); });\n`,
    'utf8',
  );
}

const HIGH_SRC = 'export function f() { console.log("oops"); }\n';
const SIDECAR = '.cadence/phases/01-foundation/01-01-CODE-REVIEW.json';

/** strict×standard scaffold up to (but not including) `settle run`. */
async function strictScaffold(
  root: string,
  src: string,
  extraCfg: Record<string, unknown> = {},
): Promise<void> {
  await initGitRepo(root);
  await patchConfig(root, { profile: 'strict', ...extraCfg });
  await run(['draft', 'new', '01-foundation', '01', '--title=Demo'], root);
  await rewireT1(root, 'src/foo.ts');
  await run(['draft', 'approve', '01-foundation', '01', '--no-approve'], root);
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src', 'foo.ts'), src);
  execSync('git add src/foo.ts', { cwd: root, stdio: 'ignore' });
  await seedAcCoverage(root, 'AC-1');
}

// Same suite timeout as settle-codereview-convergence.test.ts: each `it`
// spawns the CLI several times.
describe(
  'cadence settle run (phase 387 — code-review attempt budget visible)',
  { timeout: process.platform === 'win32' ? 90_000 : 45_000 },
  () => {
    it('387-01/AC-6: two separate settle runs print attempt 1 of 3 then 2 of 3; sidecar attempts is 2', async () => {
      active = await tempRepo({ initialized: true });
      await strictScaffold(active.root, HIGH_SRC); // default convergence → max 3
      await run(
        ['build', 'task', 'T1', '--status=DONE', '--allow-per-task-failure'],
        active.root,
      );

      const r1 = await run(['settle', 'run', '--auto', '--no-interactive'], active.root);
      expect(r1.code).toBe(1);
      expect(r1.stderr).toContain('convergence attempt 1 of 3 for draft 01-01');

      const r2 = await run(['settle', 'run', '--auto', '--no-interactive'], active.root);
      expect(r2.code).toBe(1);
      expect(r2.stderr).toContain('convergence attempt 2 of 3 for draft 01-01');

      const sc = JSON.parse(await readFile(join(active.root, SIDECAR), 'utf8'));
      expect(sc.attempts).toBe(2);
    });

    it('387-01/AC-7: a dry run prints the would-be attempt 2 of 3 and leaves the sidecar bytes unchanged', async () => {
      active = await tempRepo({ initialized: true });
      await strictScaffold(active.root, HIGH_SRC);
      await run(
        ['build', 'task', 'T1', '--status=DONE', '--allow-per-task-failure'],
        active.root,
      );

      const r1 = await run(['settle', 'run', '--auto', '--no-interactive'], active.root);
      expect(r1.code).toBe(1);
      const before = await readFile(join(active.root, SIDECAR));
      expect(JSON.parse(before.toString('utf8')).attempts).toBe(1);

      const dry = await run(
        ['settle', 'run', '--auto', '--no-interactive', '--dry-run'],
        active.root,
      );
      expect(dry.stderr).toContain('convergence attempt 2 of 3 for draft 01-01');

      const after = await readFile(join(active.root, SIDECAR));
      expect(after.equals(before)).toBe(true);
    });
  },
);
