import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultConfig, emptyState, type CadenceConfig } from '@thomas-powers-jr/cadence-types';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { settleService } from '../../src/services/settle.js';
import { bufferIO, type CommandRefusal } from '../../src/services/io.js';

/**
 * Phase 372 (372-01, T3): a non-dry-run `settleService` refusal carries
 * settle's own `{ at, reason }` as `data.refusal`, the same pair the
 * `--dry-run` branch reports.
 */

const fixtures: Fixture[] = [];
afterEach(async () => {
  for (const fx of fixtures.splice(0)) await fx.cleanup();
});

function refusalOf(data: unknown): CommandRefusal | undefined {
  return (data as { refusal?: CommandRefusal } | undefined)?.refusal;
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, { cwd, stdio: ['ignore', 'ignore', 'ignore'] });
}

const CADENCE_CLI = join(dirname(fileURLToPath(import.meta.url)), '../../dist/cli/index.js');

const PHASE = '30-json';
const ID = '30-01';

/** A BUILD-position repo whose configured test command fails. */
async function failingTestCommandRepo(): Promise<string> {
  const fx = await tempRepo({ initialized: true, projectName: 'settle-json-refusal' });
  fixtures.push(fx);
  const root = fx.root;
  const phaseDir = join(root, '.cadence', 'phases', PHASE);
  await mkdir(phaseDir, { recursive: true });
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src', 'foo.ts'), 'export const x = 0;\n', 'utf8');
  await writeFile(join(root, 'fail.cjs'), "console.log('boom'); process.exit(3);\n", 'utf8');
  const config = {
    ...defaultConfig,
    profile: 'standard',
    gates: { ...defaultConfig.gates, sealed: [] },
    notify: { transport: 'file', file: join(root, '.cadence', 'anomalies.log') },
    verification: { ...defaultConfig.verification, testCommand: 'node fail.cjs' },
  } as CadenceConfig;
  await writeFile(join(root, '.cadence', 'config.json'), JSON.stringify(config, null, 2));
  const base = emptyState('settle-json-refusal');
  const state = {
    ...base,
    loopPosition: 'BUILD' as const,
    activePhase: PHASE,
    activeDraft: ID,
    openDrafts: [{ id: ID, since: '2026-12-12T10:00:00.000Z' }],
  };
  await writeFile(join(root, '.cadence', 'state.json'), JSON.stringify(state, null, 2));
  await writeFile(
    join(phaseDir, `${ID}-DRAFT.md`),
    `---
phase: ${PHASE}
id: ${ID}
tier: complex
status: APPROVED
---

# ${ID} — json refusal fixture

## Objective

Settle a draft.

## Acceptance Criteria

### AC-1: it works
Given a precondition
When an action
Then an observable outcome

## Tasks

### T1: do the thing
- files: \`src/foo.ts\`
- action: do it
- verify: it works
- done: AC-1

## Boundaries

- none
`,
  );
  await writeFile(
    join(phaseDir, `${ID}-PROGRESS.json`),
    JSON.stringify({ draftId: ID, tasks: { T1: { status: 'DONE' } } }, null, 2),
  );
  await mkdir(join(root, 'packages', 'core', 'tests'), { recursive: true });
  await writeFile(
    join(root, 'packages', 'core', 'tests', 'foo.test.ts'),
    "it('372-01/AC-1 coverage fixture', () => { expect(true).toBe(true); });\n",
    'utf8',
  );
  git(root, ['init', '-q', '-b', 'main']);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test']);
  git(root, ['config', 'commit.gpgsign', 'false']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'base']);
  await writeFile(join(root, 'src', 'foo.ts'), 'export const x = 1;\n', 'utf8');
  return root;
}

describe('settleService refusal data (372-01)', { timeout: process.platform === 'win32' ? 120_000 : 60_000 }, () => {
  it('372-01/AC-12: an IDLE repo refuses at loop-position (exit 1) and --dry-run --interactive refuses at usage (exit 2)', async () => {
    const fx = await tempRepo({ initialized: true, projectName: 'settle-json-refusal' });
    fixtures.push(fx);

    const auto = await settleService(fx.root, { auto: true }, bufferIO());
    expect(auto.exitCode).toBe(1);
    expect(refusalOf(auto.data)?.at).toBe('loop-position');
    expect(refusalOf(auto.data)?.reason).toBeTruthy();

    const io = bufferIO();
    const usage = await settleService(fx.root, { dryRun: true, interactive: true }, io);
    expect(usage.exitCode).toBe(2);
    const refusal = refusalOf(usage.data);
    expect(refusal?.at).toBe('usage');
    expect(refusal?.reason).toBe(io.stderr().trim());
    expect(refusal?.reason).toContain('--interactive cannot be combined with --dry-run');
  });

  it('372-01/AC-12: a gate-loop refusal carries the refusing gate as data.refusal.at', async () => {
    const root = await failingTestCommandRepo();
    const res = await settleService(root, { auto: true }, bufferIO());
    expect(res.exitCode).toBe(1);
    expect(refusalOf(res.data)?.at).toBe('build-test-must-pass');
  });

  it("settle run --dry-run --json passes the dry run's own would-refuse result through the envelope", () => {
    return failingTestCommandRepo().then((root) => {
      const r = spawnSync(process.execPath, [CADENCE_CLI, 'settle', 'run', '--auto', '--dry-run', '--json'], {
        cwd: root,
        encoding: 'utf8',
      });
      expect(r.status).toBe(1);
      expect(r.stdout.endsWith('\n')).toBe(true);
      expect(r.stdout.trimEnd().split('\n')).toHaveLength(1);
      const env = JSON.parse(r.stdout) as {
        ok: boolean;
        exitCode: number;
        data: { refusal?: CommandRefusal | null } | null;
        refusal: { at: string; reason: string } | null;
      };
      expect(env.ok).toBe(false);
      expect(env.exitCode).toBe(1);
      expect(env.refusal?.at).toBe('build-test-must-pass');
      expect(env.data?.refusal?.at).toBe('build-test-must-pass');
    });
  });
});
