// Phase 367 (T2): `hook --core-cli <path>` runs core with this node and no
// shell, the path as one argument, and overrides `--cadence`.
import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHIM = join(dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

let roots: string[] = [];
afterEach(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
  roots = [];
});

/** A stub core in a directory whose name contains a space; it records its argv. */
async function stubCore(): Promise<{ root: string; stub: string; out: string }> {
  const root = await mkdtemp(join(tmpdir(), 'cadence-367-codex-shim-'));
  roots.push(root);
  const dir = join(root, 'dir with space');
  await mkdir(dir);
  const out = join(root, 'argv.json');
  const stub = join(dir, 'core.cjs');
  await writeFile(
    stub,
    `require('node:fs').writeFileSync(${JSON.stringify(out)}, JSON.stringify(process.argv.slice(2)));\n`,
  );
  return { root, stub, out };
}

function runShim(args: string[], cwd: string, stdin: string): Promise<number> {
  return new Promise((resolve) => {
    // Children must not write V8 coverage: the stub core lives outside the
    // package, under a directory whose name has a space, and its coverage
    // file breaks the package report.
    const env = { ...process.env };
    delete env.NODE_V8_COVERAGE;
    const p = spawn(process.execPath, [SHIM, ...args], { cwd, env });
    p.stdin.write(stdin);
    p.stdin.end();
    p.on('exit', (code) => resolve(code ?? 0));
  });
}

const SESSION_START = JSON.stringify({ hook_event_name: 'SessionStart' });

describe('367-01: Codex shim --core-cli', () => {
  it('367-01/AC-6: runs core as one argument, without a shell', async () => {
    const { root, stub, out } = await stubCore();
    const code = await runShim(['hook', '--core-cli', stub], root, SESSION_START);
    expect(code).toBe(0);
    expect(JSON.parse(await readFile(out, 'utf8'))).toStrictEqual(['hook', 'session-start']);
  });

  it('--core-cli wins over --cadence (same precedence as the Claude Code shim)', async () => {
    const { root, stub, out } = await stubCore();
    const code = await runShim(
      ['hook', '--cadence', 'node /nonexistent/core.js', '--core-cli', stub],
      root,
      SESSION_START,
    );
    expect(code).toBe(0);
    expect(JSON.parse(await readFile(out, 'utf8'))).toStrictEqual(['hook', 'session-start']);
  });
});
