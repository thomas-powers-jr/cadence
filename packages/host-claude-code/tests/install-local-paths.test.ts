// Phase 367 (T2): `install --local` writes hook commands Git Bash and
// PowerShell can run (rec-20261210-001).
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installHooks } from '../src/install.js';

const WIN32_PATHS = {
  shimCli: 'C:\\repo\\packages\\host-claude-code\\dist\\cli.js',
  coreCli: 'C:\\repo\\packages\\core\\dist\\cli\\index.js',
};
const AC1_COMMAND =
  "node 'C:/repo/packages/host-claude-code/dist/cli.js' hook --core-cli 'C:/repo/packages/core/dist/cli/index.js'";

let roots: string[] = [];
afterEach(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
  roots = [];
});

async function tempDir(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'cadence-367-cc-'));
  roots.push(d);
  return d;
}

type Settings = { hooks: Record<string, { _managedBy?: string; hooks: { command: string }[] }[]> };

async function readSettings(root: string): Promise<Settings> {
  return JSON.parse(await readFile(join(root, '.claude', 'settings.json'), 'utf8')) as Settings;
}

function managedCommands(s: Settings): string[] {
  return Object.values(s.hooks)
    .flat()
    .filter((e) => e._managedBy === 'cadence')
    .map((e) => e.hooks[0]?.command ?? '');
}

/** POSIX-shell word split for this command's subset (whitespace; single quotes group). */
function splitPosix(command: string): string[] {
  const words: string[] = [];
  let cur = '';
  let inWord = false;
  let quoted = false;
  for (const ch of command) {
    if (quoted) {
      if (ch === "'") quoted = false;
      else cur += ch;
    } else if (ch === "'") {
      quoted = true;
      inWord = true;
    } else if (/\s/.test(ch)) {
      if (inWord) words.push(cur);
      cur = '';
      inWord = false;
    } else {
      cur += ch;
      inWord = true;
    }
  }
  if (inWord) words.push(cur);
  return words;
}

describe('367-01: Claude Code install --local hook commands', () => {
  it('367-01/AC-1: writes forward-slash, single-quoted paths with --core-cli', async () => {
    const root = await tempDir();
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32' });
    const commands = managedCommands(await readSettings(root));
    expect(commands.length).toBeGreaterThan(0);
    expect(new Set(commands)).toStrictEqual(new Set([AC1_COMMAND]));
  });

  it('367-01/AC-2: a path containing a space stays one argument', async () => {
    const root = await tempDir();
    await installHooks(root, {
      local: true,
      platform: 'linux',
      localPaths: {
        shimCli: '/home/a b/packages/host-claude-code/dist/cli.js',
        coreCli: '/home/a b/packages/core/dist/cli/index.js',
      },
    });
    const [command] = managedCommands(await readSettings(root));
    expect(splitPosix(command ?? '')).toStrictEqual([
      'node',
      '/home/a b/packages/host-claude-code/dist/cli.js',
      'hook',
      '--core-cli',
      '/home/a b/packages/core/dist/cli/index.js',
    ]);
  });

  it('367-01/AC-3: a path with a quote is refused and nothing is written', async () => {
    const root = await tempDir();
    await expect(
      installHooks(root, {
        local: true,
        platform: 'linux',
        localPaths: { shimCli: "/home/o'brien/packages/host-claude-code/dist/cli.js", coreCli: '/c/index.js' },
      }),
    ).rejects.toThrow(/"\/home\/o'brien\/packages\/host-claude-code\/dist\/cli\.js" contains a quote or newline/);
    expect(existsSync(join(root, '.claude', 'settings.json'))).toBe(false);
  });

  it('367-01/AC-4: re-running the install replaces the old unquoted managed entry', async () => {
    const root = await tempDir();
    await mkdir(join(root, '.claude'), { recursive: true });
    const old = 'node C:\\old\\cli.js hook --cadence "node C:\\old\\index.js"';
    await writeFile(
      join(root, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: {
          SessionStart: [
            { hooks: [{ type: 'command', command: 'echo mine' }] },
            { hooks: [{ type: 'command', command: old }], _managedBy: 'cadence' },
          ],
        },
      }),
    );
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32' });
    const start = (await readSettings(root)).hooks['SessionStart'] ?? [];
    expect(start).toHaveLength(2);
    expect(start.map((e) => e.hooks[0]?.command)).toStrictEqual(['echo mine', AC1_COMMAND]);
  });

  it('367-01/AC-8: non-local installs are byte-identical to today', async () => {
    const plain = await tempDir();
    await installHooks(plain);
    expect(new Set(managedCommands(await readSettings(plain)))).toStrictEqual(
      new Set(['npx @thomas-powers-jr/cadence-host-claude-code hook']),
    );
    const withCadence = await tempDir();
    await installHooks(withCadence, { cadenceCommand: 'node /x/core.js' });
    expect(new Set(managedCommands(await readSettings(withCadence)))).toStrictEqual(
      new Set(['npx @thomas-powers-jr/cadence-host-claude-code hook --cadence "node /x/core.js"']),
    );
  });

  it('uses an explicit --command verbatim as the shim part with --local', async () => {
    const root = await tempDir();
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32', command: 'npx my-shim hook' });
    expect(new Set(managedCommands(await readSettings(root)))).toStrictEqual(
      new Set(["npx my-shim hook --core-cli 'C:/repo/packages/core/dist/cli/index.js'"]),
    );
  });

  it('367-01/AC-14: on linux a backslash in a path is kept, inside the quotes', async () => {
    const root = await tempDir();
    await installHooks(root, {
      local: true,
      platform: 'linux',
      localPaths: { shimCli: '/tmp/cadence\\local/host-claude-code/dist/cli.js', coreCli: '/tmp/cadence\\local/core/dist/cli/index.js' },
    });
    expect(new Set(managedCommands(await readSettings(root)))).toStrictEqual(
      new Set(["node '/tmp/cadence\\local/host-claude-code/dist/cli.js' hook --core-cli '/tmp/cadence\\local/core/dist/cli/index.js'"]),
    );
  });

  it('367-01/AC-15: --local with --cadence quotes the installer-generated shim path and keeps --cadence verbatim', async () => {
    const root = await tempDir();
    await installHooks(root, {
      local: true,
      localPaths: WIN32_PATHS,
      platform: 'win32',
      cadenceCommand: 'node C:/custom/core.js',
    });
    expect(new Set(managedCommands(await readSettings(root)))).toStrictEqual(
      new Set(["node 'C:/repo/packages/host-claude-code/dist/cli.js' hook --cadence \"node C:/custom/core.js\""]),
    );
  });

  it('367-01/AC-16: an empty --cadence is ignored, as before phase 367', async () => {
    const plain = await tempDir();
    await installHooks(plain, { cadenceCommand: '' });
    expect(new Set(managedCommands(await readSettings(plain)))).toStrictEqual(
      new Set(['npx @thomas-powers-jr/cadence-host-claude-code hook']),
    );
    const local = await tempDir();
    await installHooks(local, { local: true, localPaths: WIN32_PATHS, platform: 'win32', cadenceCommand: '' });
    expect(new Set(managedCommands(await readSettings(local)))).toStrictEqual(new Set([AC1_COMMAND]));
  });
});
