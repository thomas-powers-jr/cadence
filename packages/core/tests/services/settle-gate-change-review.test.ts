import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultConfig, emptyState, type CadenceConfig, type Summary } from '@thomas-powers-jr/cadence-types';
import { settleService } from '../../src/services/settle.js';
import type { CommandIO } from '../../src/services/io.js';

/**
 * Phase 371 (371-01, T3; rec-20261203-002): a settle whose DRAFT `files:`
 * match `verification.gateChangingPaths` and whose `code-review` or
 * `deep-verify` was skipped or served by mock records a warn-severity
 * `gate-change-review` / `unreviewed` gate bypass.
 *
 * The fixture follows settle-checkpoint-reset.test.ts: a BUILD-state repo, a
 * real passing test command and a qualifying assertion-mode coverage test for
 * AC-1, so settle reaches anomaly collection. Default profile (`auto`), where
 * `code-review` is never in the gate set, and the mock provider.
 */

const PHASE = '371-gate-fixture';
const DRAFT_ID = '371-01';
const SINCE = '2026-12-10T10:00:00.000Z';
const FIXED_NOW = '2026-12-10T12:00:00.000Z';

function draft(file: string): string {
  return `---
phase: ${PHASE}
id: ${DRAFT_ID}
tier: standard
status: APPROVED
---

# ${DRAFT_ID} — gate-change fixture

## Objective

Settle a draft whose task touches the given file.

## Acceptance Criteria

### AC-1: it settles
Given a precondition
When an action
Then an observable outcome

## Tasks

### T1: do the thing
- files: \`${file}\`
- action: do it
- verify: it works
- done: AC-1

## Boundaries

- none
`;
}

function fixtureConfig(): CadenceConfig {
  return {
    ...defaultConfig,
    gates: { sealed: [], evidenceFloor: 'unverified' },
    verification: {
      ...defaultConfig.verification,
      testCommand: 'node -e "process.exit(0)"',
      gateChangingPaths: ['src/gates/**'],
    },
  };
}

async function setupRepo(parent: string, file: string): Promise<string> {
  const root = await realpath(await mkdtemp(join(parent, 'repo-')));
  const phaseDir = join(root, '.cadence', 'phases', PHASE);
  await mkdir(phaseDir, { recursive: true });
  const dir = file.slice(0, file.lastIndexOf('/'));
  await mkdir(join(root, dir), { recursive: true });
  await writeFile(join(root, file), 'export const x = 1;\n', 'utf8');
  await writeFile(join(root, '.cadence', 'config.json'), JSON.stringify(fixtureConfig(), null, 2));
  const state = {
    ...emptyState('settle-gate-change-review'),
    loopPosition: 'BUILD' as const,
    activePhase: PHASE,
    activeDraft: DRAFT_ID,
    openDrafts: [{ id: DRAFT_ID, since: SINCE }],
  };
  await writeFile(join(root, '.cadence', 'state.json'), JSON.stringify(state, null, 2));
  await writeFile(join(phaseDir, `${DRAFT_ID}-DRAFT.md`), draft(file));
  await writeFile(
    join(phaseDir, `${DRAFT_ID}-PROGRESS.json`),
    JSON.stringify({ draftId: DRAFT_ID, tasks: { T1: { status: 'DONE' } } }, null, 2),
  );
  await mkdir(join(root, 'packages', 'core', 'tests'), { recursive: true });
  await writeFile(
    join(root, 'packages', 'core', 'tests', 'foo.test.ts'),
    "it('AC-1 coverage fixture', () => { expect(true).toBe(true); });\n",
    'utf8',
  );
  return root;
}

interface SettleRun {
  exitCode: number;
  summary: Summary;
  stderr: string;
}

async function settleIn(root: string): Promise<SettleRun> {
  const err: string[] = [];
  const io: CommandIO = { out: () => {}, err: (s) => err.push(s) };
  const res = await settleService(root, { auto: true, now: () => FIXED_NOW }, io);
  const summary = JSON.parse(
    await readFile(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-SUMMARY.json`), 'utf8'),
  ) as Summary;
  return { exitCode: res.exitCode, summary, stderr: err.join('') };
}

function gateChangeEntries(run: SettleRun): NonNullable<Summary['gateBypasses']> {
  return (run.summary.gateBypasses ?? []).filter((b) => b.gate === 'gate-change-review');
}

describe('settle run records an unreviewed gate-changing settle (phase 371)', () => {
  let parent: string;

  beforeAll(async () => {
    parent = await realpath(await mkdtemp(join(tmpdir(), 'cadence-settle-gate-change-')));
  });

  afterAll(async () => {
    await rm(parent, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  });

  it('371-01/AC-10: a task touching src/gates/x.ts settled under mock records one gate-change-review/unreviewed/warn bypass', async () => {
    const run = await settleIn(await setupRepo(parent, 'src/gates/x.ts'));
    expect(run.exitCode).toBe(0);
    const entries = gateChangeEntries(run);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ gate: 'gate-change-review', flag: 'unreviewed', severity: 'warn' });
    expect(entries[0]?.reason).toContain('src/gates/x.ts');
    expect(entries[0]?.reason).toContain('code-review');
    expect(entries[0]?.reason).not.toContain('\n');
    expect(run.stderr).toContain('settle bypass [warn] gate-change-review:');
  });

  it('371-01/AC-11: a task touching only src/util/y.ts records no gate-change-review bypass', async () => {
    const run = await settleIn(await setupRepo(parent, 'src/util/y.ts'));
    expect(run.exitCode).toBe(0);
    expect(gateChangeEntries(run)).toEqual([]);
    expect(run.stderr).not.toContain('gate-change-review');
  });
});
