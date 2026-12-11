// Phase 367 (T3): the Codex adapter's `install --local` hook commands. Codex
// runs hook commands through cmd.exe on Windows, which does not honor single
// quotes, so its win32 form is unquoted with forward slashes; elsewhere it is
// single-quoted, as for Claude Code.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installHooks } from '../src/install.js';

const WIN32_PATHS = {
  shimCli: 'C:\\repo\\packages\\host-codex\\dist\\cli.js',
  coreCli: 'C:\\repo\\packages\\core\\dist\\cli\\index.js',
};
const AC9_COMMAND = 'node C:/repo/packages/host-codex/dist/cli.js hook --core-cli C:/repo/packages/core/dist/cli/index.js';

let roots: string[] = [];
afterEach(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
  roots = [];
});

async function tempDir(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'cadence-367-codex-'));
  roots.push(d);
  return d;
}

type HooksFile = { hooks: Record<string, { _managedBy?: string; hooks: { command: string }[] }[]> };

async function readHooks(root: string): Promise<HooksFile> {
  return JSON.parse(await readFile(join(root, '.codex', 'hooks.json'), 'utf8')) as HooksFile;
}

function managedCommands(h: HooksFile): string[] {
  return Object.values(h.hooks)
    .flat()
    .filter((e) => e._managedBy === 'cadence')
    .map((e) => e.hooks[0]?.command ?? '');
}

describe('367-01: Codex install --local hook commands', () => {
  it('367-01/AC-9: on win32 writes forward-slash, unquoted paths with --core-cli', async () => {
    const root = await tempDir();
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32' });
    const commands = managedCommands(await readHooks(root));
    expect(commands.length).toBeGreaterThan(0);
    expect(new Set(commands)).toStrictEqual(new Set([AC9_COMMAND]));
  });

  it('367-01/AC-13: on linux writes single-quoted paths with --core-cli', async () => {
    const root = await tempDir();
    await installHooks(root, {
      local: true,
      platform: 'linux',
      localPaths: { shimCli: '/home/a b/packages/host-codex/dist/cli.js', coreCli: '/home/a b/packages/core/dist/cli/index.js' },
    });
    expect(new Set(managedCommands(await readHooks(root)))).toStrictEqual(
      new Set(["node '/home/a b/packages/host-codex/dist/cli.js' hook --core-cli '/home/a b/packages/core/dist/cli/index.js'"]),
    );
  });

  it('367-01/AC-17: on win32 a path with a space is refused and nothing is written', async () => {
    const root = await tempDir();
    await expect(
      installHooks(root, {
        local: true,
        platform: 'win32',
        localPaths: { shimCli: 'C:\\my repo\\packages\\host-codex\\dist\\cli.js', coreCli: 'C:\\my repo\\core.js' },
      }),
    ).rejects.toThrow(/"C:\/my repo\/packages\/host-codex\/dist\/cli\.js" contains a space or a character cmd\.exe treats specially/);
    expect(existsSync(join(root, '.codex', 'hooks.json'))).toBe(false);
  });

  it('367-01/AC-8: non-local Codex installs are byte-identical to today', async () => {
    const plain = await tempDir();
    await installHooks(plain);
    expect(new Set(managedCommands(await readHooks(plain)))).toStrictEqual(
      new Set(['npx @thomas-powers-jr/cadence-host-codex hook']),
    );
    const withCadence = await tempDir();
    await installHooks(withCadence, { cadenceCommand: 'node /x/core.js' });
    expect(new Set(managedCommands(await readHooks(withCadence)))).toStrictEqual(
      new Set(['npx @thomas-powers-jr/cadence-host-codex hook --cadence "node /x/core.js"']),
    );
  });

  it('with --local on win32, an explicit --command is the shim part and --core-cli is appended unquoted', async () => {
    const root = await tempDir();
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32', command: 'npx my-shim hook' });
    expect(new Set(managedCommands(await readHooks(root)))).toStrictEqual(
      new Set(['npx my-shim hook --core-cli C:/repo/packages/core/dist/cli/index.js']),
    );
  });

  it('with --local on linux, an explicit --cadence quotes the generated shim path and keeps --cadence verbatim', async () => {
    const root = await tempDir();
    await installHooks(root, {
      local: true,
      platform: 'linux',
      localPaths: { shimCli: '/s/cli.js', coreCli: '/c/index.js' },
      cadenceCommand: 'node /x/core.js',
    });
    expect(new Set(managedCommands(await readHooks(root)))).toStrictEqual(
      new Set(["node '/s/cli.js' hook --cadence \"node /x/core.js\""]),
    );
  });

  it('an empty --cadence is ignored, as before phase 367', async () => {
    const root = await tempDir();
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32', cadenceCommand: '' });
    expect(new Set(managedCommands(await readHooks(root)))).toStrictEqual(new Set([AC9_COMMAND]));
  });

  it('on linux refuses a path with a quote and writes nothing', async () => {
    const root = await tempDir();
    await expect(
      installHooks(root, { local: true, platform: 'linux', localPaths: { shimCli: "/o'b/cli.js", coreCli: '/c/index.js' } }),
    ).rejects.toThrow(/contains a quote or newline/);
    expect(existsSync(join(root, '.codex', 'hooks.json'))).toBe(false);
  });

  it('replaces an old unquoted managed entry and keeps the user entry', async () => {
    const root = await tempDir();
    await mkdir(join(root, '.codex'), { recursive: true });
    await writeFile(
      join(root, '.codex', 'hooks.json'),
      JSON.stringify({
        hooks: {
          SessionStart: [
            { hooks: [{ type: 'command', command: 'echo mine' }] },
            {
              hooks: [{ type: 'command', command: 'node C:\\old\\cli.js hook --cadence "node C:\\old\\index.js"' }],
              _managedBy: 'cadence',
            },
          ],
        },
      }),
    );
    await installHooks(root, { local: true, localPaths: WIN32_PATHS, platform: 'win32' });
    const start = (await readHooks(root)).hooks['SessionStart'] ?? [];
    expect(start.map((e) => e.hooks[0]?.command)).toStrictEqual(['echo mine', AC9_COMMAND]);
  });
});
