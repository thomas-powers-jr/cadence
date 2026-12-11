import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { mergeManagedHookEntries } from '@thomas-powers-jr/cadence-host-toolkit/install-merge';
import type { ManagedHookEntry } from '@thomas-powers-jr/cadence-host-toolkit/install-merge';
import { CODEX_EXPECTED_HOOKS } from '@thomas-powers-jr/cadence-host-toolkit';
import { buildLocalHookCommand, buildLocalShimPart } from '@thomas-powers-jr/cadence-host-toolkit/hook-command';
import type { LocalPaths } from '@thomas-powers-jr/cadence-host-toolkit/locate-self';
import { resolveLocalPaths } from './locate-self.js';

export interface InstallOptions {
  /**
   * Shim command Codex invokes for every hook event. The shim reads stdin,
   * translates the payload, and spawns the core CLI.
   * Default: `npx @thomas-powers-jr/cadence-host-codex hook`.
   */
  command?: string;
  /**
   * Base command the shim itself uses to invoke `@thomas-powers-jr/cadence-core`.
   * If set, appended as `--cadence "<cmd>"`. Default: the shim's own default.
   */
  cadenceCommand?: string;
  /** Hook config path relative to root. Default `.codex/hooks.json`. */
  hooksPath?: string;
  /**
   * Use absolute paths to the local workspace builds instead of the `npx`
   * defaults. Monorepo dogfood only — writes machine-absolute paths.
   */
  local?: boolean;
  /**
   * Phase 367: the local shim and core paths `local` uses. A test seam;
   * omitted, they are resolved from this package's own location.
   */
  localPaths?: LocalPaths;
  /** Phase 367: the platform the hook commands are for. Default `process.platform`. */
  platform?: NodeJS.Platform;
}

/**
 * The hook command every managed entry runs (phase 367). Codex runs hook
 * commands through `cmd.exe` on Windows, which does not honor single quotes,
 * so with `local` on win32 each path is written with forward slashes and
 * unquoted (`node C:/…/cli.js hook --core-cli C:/…/index.js`), refusing a path
 * with a space or a character cmd.exe treats specially. Elsewhere paths are
 * single-quoted, as for Claude Code. A caller's `command` is used verbatim as
 * the shim part. A non-empty `cadenceCommand` keeps the `--cadence "<cmd>"`
 * form, verbatim; an empty one is ignored, as before. Throws, before anything
 * is written, when a path cannot be carried.
 */
function resolveHookCommand(opts: InstallOptions): string {
  const npxBase = 'npx @thomas-powers-jr/cadence-host-codex hook';
  const platform = opts.platform ?? process.platform;
  const style = { platform, style: platform === 'win32' ? 'cmd' : 'quoted' } as const;
  const refuse = (reason: string): never => {
    throw new Error(`Refusing to install: ${reason}. Move the project to a path without one.`);
  };
  if (opts.cadenceCommand) {
    let base = opts.command ?? npxBase;
    if (opts.command === undefined && opts.local) {
      const shim = buildLocalShimPart((opts.localPaths ?? resolveLocalPaths()).shimCli, style);
      base = shim.ok ? shim.command : refuse(shim.reason);
    }
    return `${base} --cadence "${opts.cadenceCommand}"`;
  }
  if (!opts.local) return opts.command ?? npxBase;
  const built = buildLocalHookCommand(opts.localPaths ?? resolveLocalPaths(), {
    ...style,
    ...(opts.command !== undefined ? { base: opts.command } : {}),
  });
  return built.ok ? built.command : refuse(built.reason);
}

type HookEntry = ManagedHookEntry;

interface HooksFile {
  hooks?: Record<string, HookEntry[]>;
  [key: string]: unknown;
}

/**
 * Write cadence-managed Codex hook entries into project-level
 * `{root}/.codex/hooks.json` (FINDINGS §3). Idempotent: cadence-managed entries
 * are replaced on re-install; user-authored entries on the same event are
 * preserved. Hooks are project-scoped — unlike the global slash-command prompts.
 */
export async function installHooks(root: string, opts: InstallOptions = {}): Promise<void> {
  const command = resolveHookCommand(opts);
  const hooksPath = join(root, opts.hooksPath ?? '.codex/hooks.json');

  let current: HooksFile = {};
  try {
    current = JSON.parse(await readFile(hooksPath, 'utf8')) as HooksFile;
  } catch {
    // absent or malformed → start fresh
  }
  if (typeof current !== 'object' || current === null || Array.isArray(current)) current = {};

  const plain = (): HookEntry => ({ hooks: [{ type: 'command', command }], _managedBy: 'cadence' });
  const matched = (matcher: string): HookEntry => ({
    matcher,
    hooks: [{ type: 'command', command }],
    _managedBy: 'cadence',
  });

  // Phase 308: built from CODEX_EXPECTED_HOOKS, the single source of truth
  // also pinned against core's independent copy by a drift test
  // (packages/host-codex/tests/expected-hooks-drift.test.ts) — this
  // installer and cadence doctor's completeness check must not disagree
  // about what "fully installed" means.
  const desired: Record<string, HookEntry[]> = {};
  for (const { event, matcher } of CODEX_EXPECTED_HOOKS) {
    (desired[event] ??= []).push(matcher === null ? plain() : matched(matcher));
  }

  current.hooks = mergeManagedHookEntries(current.hooks ?? {}, desired);

  await mkdir(dirname(hooksPath), { recursive: true });
  await writeFile(hooksPath, JSON.stringify(current, null, 2) + '\n', 'utf8');
}
