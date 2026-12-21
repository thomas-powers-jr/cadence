import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

const CADENCE_CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'cli', 'index.js');

function run(args: string[], cwd: string): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], { cwd });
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

describe('cadence inspect', () => {
  it('writes artifacts and prints the strategic status', async () => {
    active = await tempRepo({ initialized: true, projectName: 'inspect-cli' });

    const r = await run(['inspect'], active.root);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('');
    expect(r.stdout).toMatch(/# CADENCE Strategic Status/);

    const jsonRaw = await readFile(
      join(active.root, '.cadence', 'intelligence', 'inspection.json'),
      'utf8',
    );
    expect(JSON.parse(jsonRaw).schemaVersion).toBe(1);

    const md = await readFile(
      join(active.root, '.cadence', 'intelligence', 'STRATEGY.md'),
      'utf8',
    );
    expect(md).toMatch(/## Flags/);
  });

  it('--json emits parseable JSON to stdout', async () => {
    active = await tempRepo({ initialized: true });
    const r = await run(['inspect', '--json'], active.root);
    expect(r.code).toBe(0);
    const parsed = JSON.parse(r.stdout);
    expect(parsed.schemaVersion).toBe(1);
    expect(Array.isArray(parsed.flags)).toBe(true);
  });

  it('degrades cleanly with no .cadence backend', async () => {
    active = await tempRepo({ initialized: false });
    const r = await run(['inspect'], active.root);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/no CADENCE backend detected/i);
  });

  it('388-01/AC-3: on the AC-1 repository (IDLE, activePhase 311-old, 387-new settled) --json carries backend.activePhase 311-old and backend.lastSettledPhase 387-new', async () => {
    active = await tempRepo({ initialized: true, projectName: 'inspect-idle-last-settled' });
    const statePath = join(active.root, '.cadence', 'state.json');
    const state = JSON.parse(await readFile(statePath, 'utf8')) as Record<string, unknown>;
    await writeFile(
      statePath,
      JSON.stringify({ ...state, loopPosition: 'IDLE', activePhase: '311-old', activeDraft: null }, null, 2),
      'utf8',
    );
    for (const [phase, id] of [
      ['311-old', '311-01'],
      ['387-new', '387-01'],
    ] as const) {
      const dir = join(active.root, '.cadence', 'phases', phase);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${id}-SUMMARY.json`), JSON.stringify({ stateAtSettle: {} }), 'utf8');
    }

    const r = await run(['inspect', '--json'], active.root);
    expect(r.code).toBe(0);
    const parsed = JSON.parse(r.stdout) as {
      backend: { loopPosition?: string; activePhase?: string | null; lastSettledPhase?: string | null };
    };
    expect(parsed.backend.loopPosition).toBe('IDLE');
    expect(parsed.backend.activePhase).toBe('311-old');
    expect(parsed.backend.lastSettledPhase).toBe('387-new');
  });
});
