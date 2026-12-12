// Phase 372 (372-01, T2) — the draft, build and spec services return their
// refusals as `data.refusal` `{ at, reason? }`, so `--json` (and MCP's
// `structuredContent`) can branch on a stable `at` instead of regexing text.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyState } from '@thomas-powers-jr/cadence-types';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { draftApproveService } from '../../src/services/draft-approve.js';
import { draftNewService } from '../../src/services/draft-new.js';
import { draftCheckService } from '../../src/services/draft-check.js';
import { buildTaskService } from '../../src/services/build-task.js';
import { specApproveService } from '../../src/services/spec-approve.js';
import { SimpleStateBackend } from '../../src/state/simple.js';
import { bufferIO, type CommandRefusal, type CommandResult } from '../../src/services/io.js';

const PHASE = '09-demo';
const DRAFT_ID = '09-01';

function draftMd(file: string): string {
  return `---
phase: ${PHASE}
id: ${DRAFT_ID}
tier: standard
status: PENDING
---

# ${DRAFT_ID} — json refusal fixture

## Objective

Exercise the structured refusals.

## Acceptance Criteria

### AC-1: It works
Given a precondition
When an action
Then an observable outcome

## Tasks

### T1: Do the thing
- files: \`${file}\`
- action: do the thing
- verify: run the test
- done: AC-1

## Boundaries

- DO NOT touch anything else.
`;
}

let fx: Fixture | undefined;
afterEach(async () => {
  if (fx) {
    await fx.cleanup();
    fx = undefined;
  }
});

async function idleRepo(): Promise<string> {
  fx = await tempRepo({ initialized: true, projectName: 'json-refusals' });
  return fx.root;
}

async function setState(
  root: string,
  patch: { loopPosition: 'BUILD'; activePhase?: string; activeDraft?: string },
): Promise<void> {
  const state = emptyState('json-refusals');
  state.loopPosition = patch.loopPosition;
  if (patch.activePhase !== undefined) state.activePhase = patch.activePhase;
  if (patch.activeDraft !== undefined) state.activeDraft = patch.activeDraft;
  await new SimpleStateBackend(root).commit(state);
}

async function writeDraft(root: string, file: string): Promise<string> {
  const dir = join(root, '.cadence', 'phases', PHASE);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${DRAFT_ID}-DRAFT.md`);
  await writeFile(path, draftMd(file), 'utf8');
  return path;
}

function refusalOf(res: CommandResult): CommandRefusal | undefined {
  return (res.data as { refusal?: CommandRefusal } | undefined)?.refusal;
}

describe('service refusals carry data.refusal (phase 372)', () => {
  it('372-01/AC-6: draftApproveService refuses a missing draft at draft-not-found', async () => {
    const root = await idleRepo();
    const io = bufferIO();
    const res = await draftApproveService(root, { phase: PHASE, num: '01' }, io);
    expect(res.exitCode).toBe(1);
    expect(refusalOf(res)?.at).toBe('draft-not-found');
    expect(refusalOf(res)?.reason).toContain('not found');
    // stderr text unchanged
    expect(io.stderr()).toMatch(/^draft approve refused: .*09-01-DRAFT\.md not found\.\n$/);
  });

  it('372-01/AC-7: draftNewService outside IDLE refuses at loop-position', async () => {
    const root = await idleRepo();
    await setState(root, { loopPosition: 'BUILD' });
    const io = bufferIO();
    const res = await draftNewService(root, { phase: PHASE, num: '02' }, io);
    expect(res.exitCode).toBe(1);
    expect(refusalOf(res)?.at).toBe('loop-position');
    expect(refusalOf(res)?.reason).toContain('not IDLE');
  });

  it('372-01/AC-8: buildTaskService refuses an unknown task id at unknown-task', async () => {
    const root = await idleRepo();
    await writeDraft(root, 'src/foo.ts');
    await setState(root, { loopPosition: 'BUILD', activePhase: PHASE, activeDraft: DRAFT_ID });
    const io = bufferIO();
    const res = await buildTaskService(root, { taskId: 'T9', status: 'DONE' }, io);
    expect(res.exitCode).toBe(2);
    expect(refusalOf(res)?.at).toBe('unknown-task');
    expect(refusalOf(res)?.reason).toContain('T9');
  });

  it('372-01/AC-9: buildTaskService outside BUILD refuses at loop-position', async () => {
    const root = await idleRepo();
    const io = bufferIO();
    const res = await buildTaskService(root, { taskId: 'T1', status: 'DONE' }, io);
    expect(res.exitCode).toBe(1);
    expect(refusalOf(res)?.at).toBe('loop-position');
  });

  it('372-01/AC-10: draftCheckService on a PROJECT.md-forbidden file refuses at coherence', async () => {
    const root = await idleRepo();
    await writeFile(join(root, '.cadence', 'PROJECT.md'), 'DO NOT edit src/widget.ts.\n', 'utf8');
    const path = await writeDraft(root, 'src/widget.ts');
    const io = bufferIO();
    const res = await draftCheckService(root, { path }, io);
    expect(res.exitCode).toBe(2);
    const data = res.data as { ok: boolean; issues: unknown[]; refusal?: CommandRefusal };
    expect(data.ok).toBe(false);
    expect(data.issues.length).toBeGreaterThan(0);
    expect(data.refusal?.at).toBe('coherence');
    expect(data.refusal?.reason).toContain('PROJECT_FORBIDDEN');
  });

  it('372-01/AC-11: specApproveService outside SPEC refuses at loop-position', async () => {
    const root = await idleRepo();
    const io = bufferIO();
    const res = await specApproveService(root, { phase: PHASE, num: '01' }, io);
    expect(res.exitCode).toBe(1);
    expect(refusalOf(res)?.at).toBe('loop-position');
    expect(refusalOf(res)?.reason).toContain('not SPEC');
  });
});
