import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SummaryZ, defaultConfig, emptyState, type CadenceConfig, type Summary } from '@thomas-powers-jr/cadence-types';
import { settleService } from '../../src/services/settle.js';
import { verifySummaryContentHash } from '../../src/services/summary-verify.js';
import { skillStampFileName, skillStampsDir, writeSkillStamp } from '../../src/state/skill-stamps.js';
import type { CommandIO } from '../../src/services/io.js';

/**
 * Phase 362 (362-01, T2): a settle records the slice's invoked list in its
 * SUMMARY (only skills stamped at or after the active draft's open time) and
 * never the per-machine `lastInvokedAt` stamps, and the SUMMARY still verifies.
 */

const PHASE = '362-window-fixture';
const DRAFT_ID = '362-01';
const SINCE = '2026-12-01T09:00:00.000Z';
const FIXED_NOW = '2026-12-01T12:00:00.000Z';

const DRAFT = `---
phase: ${PHASE}
id: ${DRAFT_ID}
tier: standard
status: APPROVED
---

# ${DRAFT_ID} — skill-audit window fixture

## Objective

Settle a draft whose required skill ran inside the slice.

## Acceptance Criteria

### AC-1: it settles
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
`;

const STAMPS = {
  'old-skill': '2026-12-01T08:00:00.000Z',
  'phase-build': '2026-12-01T10:00:00.000Z',
};

let parent: string;
beforeAll(async () => {
  parent = await realpath(await mkdtemp(join(tmpdir(), 'cadence-362-')));
});
afterAll(async () => {
  await rm(parent, { recursive: true, force: true });
});

async function setupRepo(stampsIn: 'state' | 'file' = 'state'): Promise<string> {
  const root = await realpath(await mkdtemp(join(parent, 'repo-')));
  const phaseDir = join(root, '.cadence', 'phases', PHASE);
  await mkdir(phaseDir, { recursive: true });
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src', 'foo.ts'), 'export const x = 1;\n', 'utf8');
  await writeFile(join(root, 'pass-362.cjs'), "console.log('fine-362');\n", 'utf8');
  const config: CadenceConfig = {
    ...defaultConfig,
    gates: { sealed: [], evidenceFloor: 'unverified' },
    notify: { transport: 'file', file: join(root, '.cadence', 'anomalies.log') },
    verification: { ...defaultConfig.verification, testCommand: 'node pass-362.cjs' },
    skillAudit: { required: ['phase-build'] },
    telemetry: { ...defaultConfig.telemetry, skillInvocations: true },
  };
  await writeFile(join(root, '.cadence', 'config.json'), JSON.stringify(config, null, 2));
  const state = {
    ...emptyState('settle-skill-audit-window'),
    loopPosition: 'BUILD' as const,
    activePhase: PHASE,
    activeDraft: DRAFT_ID,
    openDrafts: [{ id: DRAFT_ID, since: SINCE }],
    skillAudit: {
      required: [],
      invoked: ['old-skill', 'phase-build'],
      ...(stampsIn === 'state' ? { lastInvokedAt: STAMPS } : {}),
    },
  };
  if (stampsIn === 'file') {
    for (const [skill, at] of Object.entries(STAMPS)) await writeSkillStamp(join(root, '.cadence'), skill, at, 100);
  }
  await writeFile(join(root, '.cadence', 'state.json'), JSON.stringify(state, null, 2));
  await writeFile(join(phaseDir, `${DRAFT_ID}-DRAFT.md`), DRAFT);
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

describe('settle records the slice skill audit (362-01)', () => {
  it('362-01/AC-12: the SUMMARY records the slice invoked list, no stamps, and verifies', async () => {
    const root = await setupRepo();
    const err: string[] = [];
    const io: CommandIO = { out: () => {}, err: (s) => err.push(s) };
    const res = await settleService(root, { auto: true, now: () => FIXED_NOW }, io);
    expect({ exitCode: res.exitCode, err: err.join('') }).toMatchObject({ exitCode: 0 });
    const raw = JSON.parse(
      await readFile(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-SUMMARY.json`), 'utf8'),
    ) as Summary & { skillAudit: Record<string, unknown> };
    expect(raw.skillAudit.invoked).toStrictEqual(['phase-build']);
    expect(Object.keys(raw.skillAudit)).not.toContain('lastInvokedAt');
    expect(verifySummaryContentHash(SummaryZ.parse(raw))).toBe('MATCH');
  });

  it("363-01/AC-9: settle audits and records the stamps file's stamps", async () => {
    const root = await setupRepo('file');
    const err: string[] = [];
    const io: CommandIO = { out: () => {}, err: (s) => err.push(s) };
    const res = await settleService(root, { auto: true, now: () => FIXED_NOW }, io);
    expect({ exitCode: res.exitCode, err: err.join('') }).toMatchObject({ exitCode: 0 });
    const state = JSON.parse(await readFile(join(root, '.cadence', 'state.json'), 'utf8')) as {
      skillAudit: Record<string, unknown>;
    };
    expect(Object.keys(state.skillAudit)).not.toContain('lastInvokedAt');
    const raw = JSON.parse(
      await readFile(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-SUMMARY.json`), 'utf8'),
    ) as Summary & { skillAudit: Record<string, unknown> };
    expect(raw.skillAudit.invoked).toStrictEqual(['phase-build']);
    expect(Object.keys(raw.skillAudit)).not.toContain('lastInvokedAt');
    expect(verifySummaryContentHash(SummaryZ.parse(raw))).toBe('MATCH');
  });

  it('363-01/AC-8: a refused settle prints the unreadable-stamps notice once', async () => {
    const root = await setupRepo('file');
    // Only an unreadable entry is left: the valid stamps are removed first.
    await rm(skillStampsDir(join(root, '.cadence')), { recursive: true, force: true });
    await mkdir(skillStampsDir(join(root, '.cadence')), { recursive: true });
    await writeFile(join(skillStampsDir(join(root, '.cadence')), skillStampFileName('phase-build')), 'not json');
    const err: string[] = [];
    const io: CommandIO = { out: () => {}, err: (s) => err.push(s) };
    const res = await settleService(root, { auto: true, now: () => FIXED_NOW }, io);
    expect(res.exitCode).toBe(1);
    const notices = err.join('').split('\n').filter((l) => l.includes('unreadable stamp file(s) in .cadence/local/skill-stamps/'));
    expect(notices).toHaveLength(1);
  });
});


describe('settle counts a keyed slice by key (364-01)', () => {
  it('364-01/AC-10: settle refuses on an IDLE stamp later than the slice opening', async () => {
    const root = await setupRepo('file');
    // The approved draft's entry gets key K1 and since 09:01; the only stamp
    // is an IDLE ("none") `tdd` one at 10:00, later than the opening by the clock.
    const statePath = join(root, '.cadence', 'state.json');
    const st = JSON.parse(await readFile(statePath, 'utf8')) as { openDrafts: unknown[] };
    st.openDrafts = [{ id: DRAFT_ID, since: '2026-12-01T09:01:00.000Z', key: 'K1' }];
    await writeFile(statePath, JSON.stringify(st, null, 2));
    const configPath = join(root, '.cadence', 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8')) as CadenceConfig;
    await writeFile(configPath, JSON.stringify({ ...config, skillAudit: { required: ['tdd'] } }, null, 2));
    await rm(skillStampsDir(join(root, '.cadence')), { recursive: true, force: true });
    await writeSkillStamp(join(root, '.cadence'), 'tdd', '2026-12-01T10:00:00.000Z', 100, 'none');

    const err: string[] = [];
    const io: CommandIO = { out: () => {}, err: (s) => err.push(s) };
    const res = await settleService(root, { auto: true, now: () => FIXED_NOW }, io);

    expect(res.exitCode).toBe(1);
    expect(err.join('')).toContain('tdd (no invocation in this slice)');
    expect((JSON.parse(await readFile(statePath, 'utf8')) as { loopPosition: string }).loopPosition).toBe('BUILD');
    const refused = SummaryZ.parse(
      JSON.parse(await readFile(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-SUMMARY.json`), 'utf8')),
    );
    expect(refused.skillAudit?.invoked ?? []).not.toContain('tdd');
  });
});
