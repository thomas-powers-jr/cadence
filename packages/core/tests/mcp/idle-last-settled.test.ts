// Phase 388 (rec-20261004-007), 388-01/AC-5: the MCP `cadence_handoff` and
// `cadence_resume` tools call the same services as the CLI, so on an IDLE
// checkout the handoff doc they write names the latest settled phase, and the
// live context `cadence_resume` returns carries `lastSettledPhase` beside the
// raw, checkout-local `activePhase`.
import { describe, expect, it, afterEach } from 'vitest';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { TOOLS, type ToolDef } from '../../src/mcp/tools.js';
import { bufferIO } from '../../src/services/io.js';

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
  const fx = await tempRepo({ initialized: true, projectName: 'idle-last-settled-mcp' });
  await patchState(fx.root, { loopPosition: 'IDLE', activePhase: '311-old', activeDraft: null });
  await writeSummary(fx.root, '311-old', '311-01', { stateAtSettle: {} });
  await writeSummary(fx.root, '387-new', '387-01', { stateAtSettle: {} });
  return fx;
}

function tool(name: string): ToolDef {
  const found = TOOLS.find((t) => t.name === name);
  if (!found) throw new Error(`MCP tool ${name} not registered`);
  return found;
}

/** Run `cadence_handoff` (no git) and return the written doc's path and text. */
async function runHandoffTool(root: string): Promise<{ path: string; doc: string }> {
  const io = bufferIO();
  const res = await tool('cadence_handoff').run(root, { noGit: true }, io);
  expect(res.exitCode, io.stderr()).toBe(0);
  const data = res.data as { path: string };
  expect(typeof data.path).toBe('string');
  return { path: data.path, doc: (await readFile(data.path, 'utf8')).replace(/\r\n/g, '\n') };
}

describe('388-01/AC-5: the MCP handoff and resume tools on IDLE', () => {
  it('388-01/AC-5: cadence_handoff writes a doc whose loop line names last settled 387-new and whose front matter keeps active_phase 311-old', async () => {
    active = await ac1Repo();
    const { path, doc } = await runHandoffTool(active.root);
    expect(path).toMatch(/SESSION-.*\.md$/);
    expect(doc).toContain('- Loop: IDLE · phase (none — loop is IDLE) · last settled 387-new');
    expect(doc).toMatch(/^last_settled_phase: 387-new$/m);
    expect(doc).toMatch(/^active_phase: 311-old$/m);
  });

  it('388-01/AC-5: cadence_resume with mode full returns context.loop with lastSettledPhase 387-new and activePhase 311-old', async () => {
    active = await ac1Repo();
    await runHandoffTool(active.root);

    const io = bufferIO();
    const res = await tool('cadence_resume').run(active.root, { mode: 'full' }, io);
    expect(res.exitCode, io.stderr()).toBe(0);
    const data = res.data as {
      found: boolean;
      mode?: string;
      context?: { loop: { lastSettledPhase?: unknown; activePhase?: unknown } } | null;
    };
    expect(data.found).toBe(true);
    expect(data.mode).toBe('full');
    expect(data.context).toBeTruthy();
    expect(data.context!.loop.lastSettledPhase).toBe('387-new');
    expect(data.context!.loop.activePhase).toBe('311-old');
  });
});
