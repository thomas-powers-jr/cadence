import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installHooks } from '../src/install.js';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

interface Result {
  stdout: string;
  stderr: string;
  code: number;
}

// Phase 367: run the command through a shell Claude Code actually uses for
// hooks — PowerShell on win32 (cmd.exe, which `shell: true` picks there, is
// not one, and does not honor the single quotes the command now carries),
// `sh` elsewhere.
function runShellCommand(cmd: string, cwd: string, stdin: string): Promise<Result> {
  return new Promise((resolve) => {
    const p =
      process.platform === 'win32'
        ? spawn('powershell.exe', ['-NoProfile', '-Command', cmd], { cwd })
        : spawn('sh', ['-c', cmd], { cwd });
    let stdout = '';
    let stderr = '';
    p.stdout?.on('data', (d) => (stdout += d.toString()));
    p.stderr?.on('data', (d) => (stderr += d.toString()));
    p.stdin?.write(stdin);
    p.stdin?.end();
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

describe('install --local round-trip', () => {
  it('regenerated settings.json command runs the local shim end-to-end', async () => {
    active = await tempRepo({ initialized: true, projectName: 'local-rt' });
    await installHooks(active.root, { local: true });
    const cfg = JSON.parse(await readFile(join(active.root, '.claude/settings.json'), 'utf8'));
    const cmd = cfg.hooks.SessionStart[0].hooks[0].command as string;
    // Phase 367: forward slashes, single-quoted, core passed as --core-cli.
    expect(cmd).toMatch(/^node '[^'\\]+\/host-claude-code\/dist\/cli\.js' hook --core-cli '[^'\\]+\/core\/dist\/cli\/index\.js'$/);

    const r = await runShellCommand(
      cmd,
      active.root,
      JSON.stringify({ hook_event_name: 'SessionStart' }),
    );
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/CADENCE session resumed/);
    expect(r.stdout).toMatch(/local-rt/);
  });
});
