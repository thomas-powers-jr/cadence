import { describe, expect, it } from 'vitest';
import { buildLocalHookCommand, buildLocalShimPart, formatHookPath } from '../src/hook-command.js';
import { planCoreCliSpawn, planShimCoreSpawn, type CoreSpawnPlan } from '../src/routing.js';

/** Split a command the way a POSIX shell does for this command's subset:
 *  unquoted whitespace separates words; single quotes group and are removed. */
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

const QUOTED_WIN = { platform: 'win32', style: 'quoted' } as const;
const QUOTED_LINUX = { platform: 'linux', style: 'quoted' } as const;
const CMD_WIN = { platform: 'win32', style: 'cmd' } as const;

describe('formatHookPath (phase 367)', () => {
  it('quoted on win32: converts backslashes to forward slashes and single-quotes the path', () => {
    expect(formatHookPath('C:\\repo\\packages\\core\\dist\\cli\\index.js', QUOTED_WIN)).toStrictEqual({
      ok: true,
      token: "'C:/repo/packages/core/dist/cli/index.js'",
    });
  });

  it('367-01/AC-14: quoted on linux: a backslash is an ordinary file-name character and is kept', () => {
    expect(formatHookPath('/tmp/cadence\\local/core/dist/cli/index.js', QUOTED_LINUX)).toStrictEqual({
      ok: true,
      token: "'/tmp/cadence\\local/core/dist/cli/index.js'",
    });
  });

  it('367-01/AC-3: quoted refuses a path containing a single quote, naming the path', () => {
    expect(formatHookPath("/home/o'brien/cli.js", QUOTED_LINUX)).toStrictEqual({
      ok: false,
      reason: `the path "/home/o'brien/cli.js" contains a quote or newline`,
    });
  });

  it('367-01/AC-3: quoted refuses the typographic quotes PowerShell also treats as quotes, and newlines', () => {
    for (const p of ['/a\u2018b/x.js', '/a\u2019b/x.js', '/a\u201Ab/x.js', '/a\u201Bb/x.js', '/a\nb/x.js', '/a\rb/x.js']) {
      expect(formatHookPath(p, QUOTED_WIN).ok).toBe(false);
    }
  });

  it('367-01/AC-9: cmd on win32: forward slashes, unquoted', () => {
    expect(formatHookPath('C:\\repo\\packages\\host-codex\\dist\\cli.js', CMD_WIN)).toStrictEqual({
      ok: true,
      token: 'C:/repo/packages/host-codex/dist/cli.js',
    });
  });

  it('367-01/AC-17: cmd refuses a space and each character cmd.exe treats specially', () => {
    expect(formatHookPath('C:\\a b\\cli.js', CMD_WIN)).toStrictEqual({
      ok: false,
      reason: 'the path "C:/a b/cli.js" contains a space or a character cmd.exe treats specially (" % ^ & | < > ! ( ))',
    });
    for (const ch of ['"', '%', '^', '&', '|', '<', '>', '!', '(', ')', '\t', '\n']) {
      expect(formatHookPath(`C:/a${ch}b/cli.js`, CMD_WIN).ok).toBe(false);
    }
  });
});

describe('buildLocalHookCommand (phase 367)', () => {
  it('367-01/AC-2: a path containing a space stays one argument when split by a POSIX shell', () => {
    const r = buildLocalHookCommand(
      {
        shimCli: '/home/a b/packages/host-claude-code/dist/cli.js',
        coreCli: '/home/a b/packages/core/dist/cli/index.js',
      },
      QUOTED_LINUX,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(splitPosix(r.command)).toStrictEqual([
      'node',
      '/home/a b/packages/host-claude-code/dist/cli.js',
      'hook',
      '--core-cli',
      '/home/a b/packages/core/dist/cli/index.js',
    ]);
  });

  it('uses a caller-supplied shim command verbatim and appends --core-cli', () => {
    expect(
      buildLocalHookCommand({ shimCli: '/s/cli.js', coreCli: '/c/index.js' }, { ...QUOTED_LINUX, base: 'npx my-shim hook' }),
    ).toStrictEqual({
      ok: true,
      command: "npx my-shim hook --core-cli '/c/index.js'",
    });
  });

  it('367-01/AC-3: refuses when the core path contains a quote', () => {
    const r = buildLocalHookCommand({ shimCli: '/s/cli.js', coreCli: "/c'x/index.js" }, QUOTED_LINUX);
    expect(r).toStrictEqual({ ok: false, reason: `the path "/c'x/index.js" contains a quote or newline` });
  });

  it('367-01/AC-9: cmd style on win32 writes both paths unquoted with forward slashes', () => {
    expect(
      buildLocalHookCommand(
        { shimCli: 'C:\\repo\\packages\\host-codex\\dist\\cli.js', coreCli: 'C:\\repo\\packages\\core\\dist\\cli\\index.js' },
        CMD_WIN,
      ),
    ).toStrictEqual({
      ok: true,
      command: 'node C:/repo/packages/host-codex/dist/cli.js hook --core-cli C:/repo/packages/core/dist/cli/index.js',
    });
  });
});

describe('buildLocalShimPart (phase 367)', () => {
  it('formats the installer-generated shim part alone', () => {
    expect(buildLocalShimPart('C:\\repo\\cli.js', QUOTED_WIN)).toStrictEqual({ ok: true, command: "node 'C:/repo/cli.js' hook" });
    expect(buildLocalShimPart("C:\\o'b\\cli.js", QUOTED_WIN).ok).toBe(false);
  });
});

describe('planCoreCliSpawn (phase 367)', () => {
  it('spawns node directly with the core path as one argument and no shell', () => {
    expect(planCoreCliSpawn('/usr/bin/node', '/a b/core.cjs', 'session-start')).toStrictEqual({
      command: '/usr/bin/node',
      args: ['/a b/core.cjs', 'hook', 'session-start'],
      shell: false,
    });
  });
});

describe('planShimCoreSpawn (phase 367)', () => {
  const legacy = (exe: string, args: string[]): CoreSpawnPlan => ({ command: exe, args, shell: true });

  it('367-01/AC-7: --core-cli wins over --cadence and runs node without a shell', () => {
    expect(
      planShimCoreSpawn({ cadence: 'node /nonexistent/core.js', coreCli: '/a b/core.cjs' }, 'session-start', '/bin/node', legacy),
    ).toStrictEqual({ ok: true, plan: { command: '/bin/node', args: ['/a b/core.cjs', 'hook', 'session-start'], shell: false } });
  });

  it('without --core-cli, splits --cadence on whitespace and hands it to the adapter planner unchanged', () => {
    expect(planShimCoreSpawn({ cadence: 'npx  @scope/core' }, 'session-stop', '/bin/node', legacy)).toStrictEqual({
      ok: true,
      plan: { command: 'npx', args: ['@scope/core', 'hook', 'session-stop'], shell: true },
    });
  });

  it('refuses an empty --cadence with no --core-cli, with the shims\' existing message', () => {
    expect(planShimCoreSpawn({ cadence: '   ' }, 'session-start', '/bin/node', legacy)).toStrictEqual({
      ok: false,
      message: '--cadence command is empty',
    });
  });
});
