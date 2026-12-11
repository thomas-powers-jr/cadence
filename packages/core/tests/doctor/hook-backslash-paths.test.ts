// Phase 367 (T4): doctor warns when a complete CADENCE-managed install holds a
// hook command with a backslash path, which Git Bash cannot run
// (rec-20261210-001), and says to re-run the install.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { runDoctor } from '../../src/doctor/run.js';
import { findBackslashManagedCommand } from '../../src/doctor/host-hooks.js';
import { completeManagedCodexHooksObject, completeManagedHooksObject } from './host-hooks-fixture.js';

const ENV = { nodeVersion: 'v22.11.0', platform: 'linux' as const };
const OLD_COMMAND = 'node C:\\old\\cli.js hook --cadence "node C:\\old\\index.js"';
const NEW_COMMAND = "node 'C:/repo/packages/host-claude-code/dist/cli.js' hook --core-cli 'C:/repo/packages/core/dist/cli/index.js'";

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
  delete process.env.CODEX_HOME;
});

async function writeSettings(root: string, command: string): Promise<void> {
  await mkdir(join(root, '.claude'), { recursive: true });
  await writeFile(join(root, '.claude', 'settings.json'), JSON.stringify({ hooks: completeManagedHooksObject([], command) }));
}

async function writeCodexHooks(root: string, command: string): Promise<void> {
  await mkdir(join(root, '.codex'), { recursive: true });
  await writeFile(join(root, '.codex', 'hooks.json'), JSON.stringify({ hooks: completeManagedCodexHooksObject([], command) }));
}

describe('367-01: doctor flags backslash paths in managed hook commands', () => {
  it('findBackslashManagedCommand returns the first managed command with a backslash, ignoring user entries', () => {
    expect(
      findBackslashManagedCommand({
        hooks: {
          SessionStart: [
            { hooks: [{ type: 'command', command: 'C:\\user\\own.cmd' }] },
            { hooks: [{ type: 'command', command: OLD_COMMAND }], _managedBy: 'cadence' },
          ],
        },
      }),
    ).toBe(OLD_COMMAND);
    expect(findBackslashManagedCommand({ hooks: completeManagedHooksObject([], NEW_COMMAND) })).toBeNull();
    expect(findBackslashManagedCommand(null)).toBeNull();
  });

  it('367-01/AC-10: host-hooks warns on a managed command with a backslash path and suggests install --local', async () => {
    active = await tempRepo({ initialized: true });
    await writeSettings(active.root, OLD_COMMAND);
    const check = (await runDoctor(active.root, ENV)).checks.find((c) => c.name === 'host-hooks');
    expect(check?.severity).toBe('warning');
    expect(check?.detail).toContain('backslash');
    expect(check?.remediation).toContain('install --local');
    expect(check?.fixId).toBeNull();
  });

  it('host-hooks stays ok for a complete forward-slash local install', async () => {
    active = await tempRepo({ initialized: true });
    await writeSettings(active.root, NEW_COMMAND);
    expect((await runDoctor(active.root, ENV)).checks.find((c) => c.name === 'host-hooks')?.severity).toBe('ok');
  });

  it('367-01/AC-11: codex-hooks warns on a managed command with a backslash path and suggests install --local', async () => {
    active = await tempRepo({ initialized: true });
    process.env.CODEX_HOME = join(active.root, 'codex-home');
    await writeCodexHooks(active.root, OLD_COMMAND);
    const check = (await runDoctor(active.root, ENV)).checks.find((c) => c.name === 'codex-hooks');
    expect(check?.severity).toBe('warning');
    expect(check?.detail).toContain('backslash');
    // Codex runs hooks through cmd.exe, which still runs the old form: the
    // warning is a migration nudge, not a claim that Git Bash breaks it.
    expect(check?.detail).toContain('pre-phase-367 `install --local` form');
    expect(check?.detail).not.toContain('Git Bash');
    expect(check?.remediation).toContain('install --local');
    expect(check?.fixId).toBeNull();
  });
});
