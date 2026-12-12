// Phase 370 (rec-20261211-001): when core exits before reading its stdin,
// the shim's payload write fails (EPIPE, or EOF on Windows). The shim must
// exit with core's own code, not crash on an unhandled 'error' event. The
// 2,000,000-character pad makes the write outlast the child, so the race
// that made shim-core-cli.test.ts flaky on macOS happens on every run.
import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHIM = join(dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

let roots: string[] = [];
afterEach(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
  roots = [];
});

/** A stub core that exits with code 7 without reading stdin. */
async function exitingCore(): Promise<{ root: string; stub: string }> {
  const root = await mkdtemp(join(tmpdir(), 'cadence-370-claude-code-'));
  roots.push(root);
  const dir = join(root, 'core');
  await mkdir(dir);
  const stub = join(dir, 'core.cjs');
  await writeFile(stub, 'process.exit(7);\n');
  return { root, stub };
}

function runShim(args: string[], cwd: string, stdin: string): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    // Children must not write V8 coverage (see shim-core-cli.test.ts).
    const env = { ...process.env };
    delete env.NODE_V8_COVERAGE;
    const p = spawn(process.execPath, [SHIM, ...args], { cwd, env });
    let stderr = '';
    p.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    p.stdout.on('data', () => {});
    // The shim reads all of stdin before spawning core, so this write ends
    // well; guard it anyway so a shim crash surfaces as its exit code.
    p.stdin.on('error', () => {});
    p.stdin.write(stdin);
    p.stdin.end();
    p.on('close', (code) => resolve({ code: code ?? 0, stderr }));
  });
}

const PADDED_SESSION_START = JSON.stringify({ hook_event_name: 'SessionStart', pad: 'x'.repeat(2_000_000) });

describe('370-01: Claude Code shim when core does not read stdin', () => {
  it('370-01/AC-4: exits with core\'s code, not an unhandled-error crash', async () => {
    const { root, stub } = await exitingCore();
    const { code, stderr } = await runShim(['hook', '--core-cli', stub], root, PADDED_SESSION_START);
    expect(stderr).not.toContain("Unhandled 'error' event");
    expect(code).toBe(7);
  });
});
