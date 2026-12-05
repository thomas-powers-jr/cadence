// Phase 364 (364-01, T1): `draft approve` records a slice key when it creates
// the draft's openDrafts entry, and leaves an existing entry (key or not)
// alone. Direct-call style, matching draft-approve-hash.test.ts.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyState, defaultConfig } from '@thomas-powers-jr/cadence-types';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { draftApproveService } from '../../src/services/draft-approve.js';
import { SimpleStateBackend } from '../../src/state/simple.js';
import type { CommandIO } from '../../src/services/io.js';

const silentIO: CommandIO = { out: () => {}, err: () => {} };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PHASE = '900-test';
const DRAFT_ID = '900-01';

const fixtures: Fixture[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  while (fixtures.length > 0) await (fixtures.pop() as Fixture).cleanup();
});

const DRAFT = `---
phase: ${PHASE}
id: ${DRAFT_ID}
tier: standard
status: PENDING
---

# ${DRAFT_ID} — Slice key fixture

## Objective

Prove approve records a slice key.

## Acceptance Criteria

### AC-1: It records
Given a draft When approve runs Then a key is recorded.

## Tasks

### T1: Do the thing
- files: \`src/foo.ts\`
- action: do the thing
- verify: run the test
- stop: the test is green
- done: AC-1

## Boundaries

- DO NOT touch anything else.
`;

async function setup(openDrafts: Array<{ id: string; since: string; key?: string }>): Promise<string> {
  const fx = await tempRepo({ initialized: true, projectName: 'slice-key-test' });
  fixtures.push(fx);
  const root = fx.root;
  await mkdir(join(root, '.cadence', 'phases', PHASE), { recursive: true });
  const state = emptyState('slice-key-test');
  state.loopPosition = 'DRAFT';
  state.openDrafts = openDrafts;
  await new SimpleStateBackend(root).commit(state);
  await writeFile(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-DRAFT.md`), DRAFT, 'utf8');
  await writeFile(
    join(root, '.cadence', 'config.json'),
    JSON.stringify({ ...defaultConfig, profile: 'auto' }, null, 2),
    'utf8',
  );
  vi.stubEnv('CADENCE_PROMPTER_SCRIPT', 'n\n');
  return root;
}

async function openDraftsOf(root: string): Promise<unknown> {
  return (JSON.parse(await readFile(join(root, '.cadence', 'state.json'), 'utf8')) as { openDrafts: unknown })
    .openDrafts;
}

describe('draft approve records a slice key (364-01)', () => {
  it('364-01/AC-2: approve records a key when it creates the entry', async () => {
    const root = await setup([]);
    expect((await draftApproveService(root, { phase: PHASE, num: '01' }, silentIO)).exitCode).toBe(0);
    const entries = (await openDraftsOf(root)) as Array<{ id: string; since: string; key?: string }>;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe(DRAFT_ID);
    expect(entries[0]?.key).toMatch(UUID);
  });

  it('364-01/AC-2: approve keeps an existing keyless entry as it is', async () => {
    const root = await setup([{ id: DRAFT_ID, since: '2026-12-01T09:00:00.000Z' }]);
    expect((await draftApproveService(root, { phase: PHASE, num: '01' }, silentIO)).exitCode).toBe(0);
    expect(await openDraftsOf(root)).toStrictEqual([{ id: DRAFT_ID, since: '2026-12-01T09:00:00.000Z' }]);
  });
});
