// Phase 388 (rec-20261004-007), 388-01/AC-1: the CADENCE intelligence backend
// computes the latest settled phase once, best-effort, and the context packet
// carries it on `loop` beside the raw, checkout-local `activePhase`.
import { describe, expect, it, afterEach } from 'vitest';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { cadenceBackend } from '../../src/intelligence/backend/cadence.js';
import { runContext } from '../../src/intelligence/context.js';

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

async function patchState(root: string, patch: Record<string, unknown>): Promise<void> {
  const path = join(root, '.cadence', 'state.json');
  const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  await writeFile(path, JSON.stringify({ ...raw, ...patch }, null, 2), 'utf8');
}

async function writeSummary(root: string, phase: string, id: string, body: unknown): Promise<void> {
  const dir = join(root, '.cadence', 'phases', phase);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${id}-SUMMARY.json`), JSON.stringify(body), 'utf8');
}

/** The AC-1 repository: IDLE, activePhase 311-old, 311-old and 387-new both settled. */
async function ac1Repo(): Promise<Fixture> {
  const fx = await tempRepo({ initialized: true, projectName: 'idle-last-settled' });
  await patchState(fx.root, { loopPosition: 'IDLE', activePhase: '311-old', activeDraft: null });
  await writeSummary(fx.root, '311-old', '311-01', { stateAtSettle: {} });
  await writeSummary(fx.root, '387-new', '387-01', { stateAtSettle: {} });
  return fx;
}

describe('388-01/AC-1: lastSettledPhase in the backend status and the context packet', () => {
  it('388-01/AC-1: the backend status on IDLE carries lastSettledPhase 387-new beside the raw activePhase 311-old', async () => {
    active = await ac1Repo();
    const status = await cadenceBackend.readStatus(active.root);
    expect(status.loopPosition).toBe('IDLE');
    expect(status.lastSettledPhase).toBe('387-new');
    expect(status.activePhase).toBe('311-old');
  });

  it('388-01/AC-1: the handoff-scope packet loop carries lastSettledPhase 387-new and activePhase 311-old after ContextPacketZ.parse', async () => {
    active = await ac1Repo();
    const packet = await runContext(active.root, 'handoff');
    expect(packet.scope).toBe('handoff');
    expect(packet.loop.lastSettledPhase).toBe('387-new');
    expect(packet.loop.activePhase).toBe('311-old');
    // The packet as written to disk carries the field too.
    const onDisk = JSON.parse(
      await readFile(join(active.root, '.cadence', 'intelligence', 'context', 'handoff.json'), 'utf8'),
    ) as { loop: { lastSettledPhase?: unknown; activePhase?: unknown } };
    expect(onDisk.loop.lastSettledPhase).toBe('387-new');
    expect(onDisk.loop.activePhase).toBe('311-old');
  });

  it('388-01/AC-1: with 387-new SUMMARY removed and 311-old SUMMARY lacking stateAtSettle, both report lastSettledPhase null', async () => {
    active = await ac1Repo();
    await rm(join(active.root, '.cadence', 'phases', '387-new', '387-01-SUMMARY.json'));
    await writeSummary(active.root, '311-old', '311-01', { status: 'refused' });

    const status = await cadenceBackend.readStatus(active.root);
    expect(status.lastSettledPhase).toBeNull();
    expect(status.activePhase).toBe('311-old');

    const packet = await runContext(active.root, 'handoff');
    expect(packet.loop.lastSettledPhase).toBeNull();
    expect(packet.loop.activePhase).toBe('311-old');
  });

  it('388-01/AC-1: with loopPosition BUILD the backend status still carries lastSettledPhase 387-new', async () => {
    active = await ac1Repo();
    await patchState(active.root, {
      loopPosition: 'BUILD',
      activePhase: '388-x',
      activeDraft: '388-01',
      tier: 'standard',
    });
    const status = await cadenceBackend.readStatus(active.root);
    expect(status.stateError).toBeUndefined();
    expect(status.loopPosition).toBe('BUILD');
    expect(status.activePhase).toBe('388-x');
    expect(status.lastSettledPhase).toBe('387-new');
  });
});
