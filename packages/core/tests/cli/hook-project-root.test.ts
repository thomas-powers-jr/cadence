import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGit, tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { readSkillStamps } from '../../src/state/skill-stamps.js';

// Phase 374 (374-01, T2): `cadence hook` resolves the project root by walking
// up from its working directory, so a hook fired from a subdirectory such as
// `packages/core` reads and writes the project's `.cadence/`. These tests
// spawn the built CLI with `cwd` set to the subdirectory, as a host shim does.

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli', 'index.js');

function runHook(
  event: string,
  cwd: string,
  stdin: string,
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, 'hook', event], { cwd });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.stdin.end(stdin);
    p.on('exit', (code) => resolve({ stdout, stderr, code }));
  });
}

let active: Fixture | null = null;
let bareDir: string | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
  if (bareDir) {
    try {
      await rm(bareDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (err) {
      if (process.platform !== 'win32') throw err;
    }
    bareDir = null;
  }
});

/** An initialized, git-initialized temp repo with a `packages/core` subdirectory. */
async function projectWithSubdir(): Promise<{ root: string; sub: string }> {
  active = await tempRepo({ initialized: true, projectName: 'demo' });
  runGit(active.root, ['init', '-q']);
  const sub = join(active.root, 'packages', 'core');
  await mkdir(sub, { recursive: true });
  return { root: active.root, sub };
}

async function seedBuildWithBlock(root: string, declared = 'src/a.ts'): Promise<void> {
  const cfgPath = join(root, '.cadence/config.json');
  const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
  await writeFile(cfgPath, JSON.stringify({ ...cfg, boundaryEnforcement: 'block' }, null, 2));
  const phaseDir = join(root, '.cadence/phases/01-foundation');
  await mkdir(phaseDir, { recursive: true });
  const draftMd = `---\nphase: 01-foundation\nid: 01-01\ntier: standard\nstatus: APPROVED\n---\n\n# 01-01 — Demo\n\n## Objective\n\nDemo.\n\n## Acceptance Criteria\n\n### AC-1: Demo\nGiven setup\nWhen action\nThen outcome\n\n## Tasks\n\n### T1: do thing\n- files: \`${declared}\`\n- action: do\n- verify: vitest\n- done: AC-1\n\n## Boundaries\n\n- _(none)_\n`;
  await writeFile(join(phaseDir, '01-01-DRAFT.md'), draftMd);
  const statePath = join(root, '.cadence/state.json');
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  state.activePhase = '01-foundation';
  state.activeDraft = '01-01';
  state.loopPosition = 'BUILD';
  state.tier = 'standard';
  state.openDrafts = [{ id: '01-01', since: new Date().toISOString() }];
  await writeFile(statePath, JSON.stringify(state, null, 2));
}

describe('cadence hook resolves the project root from a subdirectory (phase 374)', () => {
  it('374-01/AC-6: session-start from packages/core reads the project', async () => {
    const { sub } = await projectWithSubdir();
    const r = await runHook('session-start', sub, '{}');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('Loop position:');
    expect(r.stderr).not.toContain('not initialized');
  });

  it('374-01/AC-7: skill-invoke from packages/core stamps at the project root', async () => {
    const { root, sub } = await projectWithSubdir();
    const r = await runHook('skill-invoke', sub, '{"skill":"phase-build"}');
    expect(r.code).toBe(0);
    const stamps = await readSkillStamps(join(root, '.cadence'), undefined, { err: () => {} });
    expect(Object.keys(stamps)).toContain('phase-build');
    expect(existsSync(join(sub, '.cadence'))).toBe(false);
  });

  it('374-01/AC-8: pre-tool-edit from packages/core sees the active DRAFT and blocks', async () => {
    const { root, sub } = await projectWithSubdir();
    await seedBuildWithBlock(root);
    const r = await runHook('pre-tool-edit', sub, JSON.stringify({ files: [join(root, 'other.ts')] }));
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('"permissionDecision":"deny"');
    expect(r.stdout).toContain('boundaryEnforcement=block');
  });

  // Codex's apply_patch names files relative to the session's directory; the
  // boundary check rebases only absolute paths onto the root, so `cadence hook`
  // makes relative entries absolute against its working directory first.
  it('374-01/AC-12: a relative edit path from packages/core is judged against packages/core', async () => {
    const { root, sub } = await projectWithSubdir();
    await seedBuildWithBlock(root, 'packages/core/src/a.ts');
    const allowed = await runHook('pre-tool-edit', sub, JSON.stringify({ files: ['src/a.ts'] }));
    expect(allowed.code).toBe(0);
    expect(allowed.stdout).not.toContain('"permissionDecision":"deny"');
    const denied = await runHook('pre-tool-edit', sub, JSON.stringify({ files: ['src/b.ts'] }));
    expect(denied.code).toBe(0);
    expect(denied.stdout).toContain('"permissionDecision":"deny"');
    // The reason ends with the absolute path in the platform's separators,
    // JSON-escaped, then the closing quote of the reason string.
    expect(denied.stdout).toContain(`${JSON.stringify(join(sub, 'src', 'b.ts')).slice(1, -1)}"`);
  });

  it('374-01/AC-9: outside a project, session-start still reports not initialized', async () => {
    bareDir = await realpath(await mkdtemp(join(tmpdir(), 'cadence-bare-')));
    runGit(bareDir, ['init', '-q']);
    const r = await runHook('session-start', bareDir, '{}');
    expect(r.stderr).toContain('CADENCE not initialized here');
  });
});
