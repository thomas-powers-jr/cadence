import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { runDoctor } from '../../src/doctor/run.js';
import {
  checkCheckpointHooks,
  classifyCheckpointInstall,
  renderCheckpointHooksCheck,
} from '../../src/doctor/checkpoint-hooks.js';
import { rollup } from '../../src/doctor/model.js';
import type { DoctorCheck } from '../../src/doctor/model.js';

/**
 * Phase 369 (T3): the `checkpoint-hooks` doctor check reports whether the
 * checkpoint Stop hook, SessionStart hook and statusline sensor are installed
 * in any of the three Claude Code settings files the installers can write.
 */

const HEALTHY_ENV = { nodeVersion: 'v22.11.0', platform: 'linux' as const };

const fixtures: Fixture[] = [];
const homes: string[] = [];

afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.cleanup();
  while (homes.length > 0) {
    const h = homes.pop();
    if (h) await rm(h, { recursive: true, force: true });
  }
});

async function project(): Promise<string> {
  const fx = await tempRepo({ initialized: true, projectName: 'ckpt-doctor' });
  fixtures.push(fx);
  return fx.root;
}

/** A home directory with no `.claude/settings.json`. */
async function emptyHome(): Promise<string> {
  const h = await mkdtemp(join(tmpdir(), 'cadence-369-home-'));
  homes.push(h);
  return h;
}

async function writeSettings(dir: string, file: string, value: unknown): Promise<void> {
  await mkdir(join(dir, '.claude'), { recursive: true });
  await writeFile(join(dir, '.claude', file), JSON.stringify(value, null, 2));
}

const STOP_ENTRY = {
  hooks: [{ type: 'command', command: "node '/opt/x/bin/checkpoint.cjs' stop-gate" }],
  _managedBy: 'cadence-checkpoint',
};
const SESSION_START_ENTRY = {
  hooks: [{ type: 'command', command: "node '/opt/x/bin/checkpoint.cjs' session-start" }],
  _managedBy: 'cadence-checkpoint',
};
const CADENCE_STOP_ENTRY = {
  hooks: [{ type: 'command', command: 'node cadence-hook.cjs Stop' }],
  _managedBy: 'cadence',
};
const CADENCE_SESSION_START_ENTRY = {
  hooks: [{ type: 'command', command: 'node cadence-hook.cjs SessionStart' }],
  _managedBy: 'cadence',
};

async function checkpointCheck(root: string, homeDir: string): Promise<DoctorCheck> {
  const report = await runDoctor(root, { ...HEALTHY_ENV, homeDir });
  const check = report.checks.find((c) => c.name === 'checkpoint-hooks');
  if (!check) throw new Error('checkpoint-hooks check missing from the doctor report');
  return check;
}

describe('checkpoint-hooks doctor check (phase 369)', () => {
  it('369-01/AC-4: a full checkpoint install in the project settings reports ok and names all three parts', async () => {
    const root = await project();
    const homeDir = await emptyHome();
    await writeSettings(root, 'settings.json', {
      hooks: { Stop: [STOP_ENTRY], SessionStart: [SESSION_START_ENTRY] },
      statusLine: { type: 'command', command: "node '/opt/x/bin/checkpoint.cjs' statusline -- bash s.sh" },
    });

    const check = await checkpointCheck(root, homeDir);

    expect(check.severity).toBe('ok');
    expect(check.detail).toContain('installed');
    expect(check.detail).not.toContain('not installed');
    expect(check.detail).toContain('Stop hook');
    expect(check.detail).toContain('SessionStart hook');
    expect(check.detail).toContain('statusline sensor');
  });

  it('369-01/AC-5: no checkpoint install reports ok as opt-in, never a failure', async () => {
    // Project one: only cadence-managed hook entries and a plain statusLine.
    const withCadenceOnly = await project();
    const home1 = await emptyHome();
    await writeSettings(withCadenceOnly, 'settings.json', {
      hooks: { Stop: [CADENCE_STOP_ENTRY], SessionStart: [CADENCE_SESSION_START_ENTRY] },
      statusLine: { type: 'command', command: 'bash s.sh' },
    });
    const first = await checkpointCheck(withCadenceOnly, home1);
    expect(first.severity).toBe('ok');
    expect(first.detail).toContain('not installed');
    expect(first.detail).toContain('opt-in');

    // Project two: no .claude/ directory at all.
    const bare = await project();
    const home2 = await emptyHome();
    expect(existsSync(join(bare, '.claude'))).toBe(false);
    const second = await checkpointCheck(bare, home2);
    expect(second.severity).toBe('ok');
    expect(second.detail).toContain('not installed');
    expect(second.detail).toContain('opt-in');

    // Never a failure: rollup counts only `error` against `ok`, so this check
    // alone leaves the report ok (other checks in the fixture may not).
    expect(rollup([first]).ok).toBe(true);
    expect(rollup([second]).ok).toBe(true);
  });

  it('369-01/AC-6: a partial checkpoint install warns and names the missing parts', async () => {
    const root = await project();
    const homeDir = await emptyHome();
    await writeSettings(root, 'settings.json', {
      hooks: { Stop: [STOP_ENTRY], SessionStart: [CADENCE_SESSION_START_ENTRY] },
      statusLine: { type: 'command', command: 'bash s.sh' },
    });

    const check = await checkpointCheck(root, homeDir);

    expect(check.severity).toBe('warning');
    expect(check.detail).toContain('missing');
    expect(check.detail).toContain('SessionStart hook');
    expect(check.detail).toContain('statusline sensor');
    expect(check.detail).toContain('missing: SessionStart hook and statusline sensor');
    expect(check.remediation).toContain('cadence-checkpoint hooks-install --settings');
    expect(check.remediation).toContain('cadence-checkpoint statusline-install --settings');
    expect(check.fixId).toBeNull();
  });

  it('369-01/AC-7: a part counts as installed when it is present in any of the three settings files', async () => {
    const root = await project();
    const homeDir = await emptyHome();
    await writeSettings(root, 'settings.local.json', {
      hooks: { Stop: [STOP_ENTRY], SessionStart: [SESSION_START_ENTRY] },
    });
    await writeSettings(root, 'settings.json', { hooks: { Stop: [CADENCE_STOP_ENTRY] } });
    await writeSettings(homeDir, 'settings.json', {
      statusLine: { type: 'command', command: "node 'C:/g/bin/checkpoint.cjs' statusline" },
    });

    const check = await checkpointCheck(root, homeDir);

    expect(check.severity).toBe('ok');
    expect(check.detail).toContain('installed');
    expect(check.detail).not.toContain('not installed');
    expect(check.detail).toContain('Stop hook');
    expect(check.detail).toContain('SessionStart hook');
    expect(check.detail).toContain('statusline sensor');
  });
});

describe('classifyCheckpointInstall (pure)', () => {
  it('null, unparsable and non-object texts contribute nothing and never throw', () => {
    expect(classifyCheckpointInstall([null, '{not json', '42', 'null', '[]'])).toEqual({
      stop: false,
      sessionStart: false,
      statusline: false,
    });
  });

  it('ignores non-array hook events and a non-string statusLine.command', () => {
    const text = JSON.stringify({
      hooks: { Stop: { _managedBy: 'cadence-checkpoint' }, SessionStart: 'x' },
      statusLine: { command: 7 },
    });
    expect(classifyCheckpointInstall([text])).toEqual({
      stop: false,
      sessionStart: false,
      statusline: false,
    });
  });

  it('merges parts across files', () => {
    const a = JSON.stringify({ hooks: { Stop: [STOP_ENTRY] } });
    const b = JSON.stringify({ statusLine: { command: "node '/a/bin/checkpoint.cjs' statusline -- bash s.sh" } });
    expect(classifyCheckpointInstall([a, null, b])).toEqual({
      stop: true,
      sessionStart: false,
      statusline: true,
    });
  });

  it('reads the user settings file from CLAUDE_CONFIG_DIR when no home is injected', async () => {
    const project = await mkdtemp(join(tmpdir(), 'cp369-proj-'));
    const configDir = await mkdtemp(join(tmpdir(), 'cp369-cfg-'));
    try {
      await writeFile(
        join(configDir, 'settings.json'),
        JSON.stringify({
          hooks: { Stop: [STOP_ENTRY], SessionStart: [SESSION_START_ENTRY] },
          statusLine: { type: 'command', command: "node '/g/bin/checkpoint.cjs' statusline" },
        }),
      );
      const check = await checkCheckpointHooks(project, undefined, configDir);
      expect(check.severity).toBe('ok');
      expect(check.detail).toContain('checkpoint installed');
    } finally {
      await rm(project, { recursive: true, force: true });
      await rm(configDir, { recursive: true, force: true });
    }
  });

  it('reads a settings file that starts with a UTF-8 BOM', () => {
    const withBom = `\uFEFF${JSON.stringify({ hooks: { Stop: [STOP_ENTRY] } })}`;
    expect(classifyCheckpointInstall([withBom]).stop).toBe(true);
  });
});

describe('renderCheckpointHooksCheck (pure)', () => {
  it('names only the missing part when two of three are present', () => {
    const check = renderCheckpointHooksCheck({ stop: true, sessionStart: true, statusline: false });
    expect(check.name).toBe('checkpoint-hooks');
    expect(check.severity).toBe('warning');
    expect(check.detail).toContain('missing');
    expect(check.detail).toContain('statusline sensor');
    expect(check.detail).not.toMatch(/missing[^.]*Stop hook/);
    expect(check.remediation).toContain('cadence-checkpoint statusline-install --settings <path>');
    expect(check.remediation).not.toContain('hooks-install');
    expect(check.fixId).toBeNull();
  });

  it('names only hooks-install when the statusline sensor is present', () => {
    const check = renderCheckpointHooksCheck({ stop: true, sessionStart: false, statusline: true });
    expect(check.remediation).toContain('cadence-checkpoint hooks-install --settings <path>');
    expect(check.remediation).not.toContain('statusline-install');
  });
});
