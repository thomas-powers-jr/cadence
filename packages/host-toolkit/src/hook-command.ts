/**
 * Phase 367 (rec-20261210-001): hook commands a `--local` install writes, in a
 * form the host's hook shell runs. Measured on Windows (2026-12-10):
 *
 * - Claude Code runs hook commands through Git Bash or PowerShell. Both treat
 *   single-quoted text literally, so each path is written single-quoted
 *   (style `quoted`), and a path containing a space stays one argument.
 * - Codex runs hook commands through `cmd.exe` (`COMSPEC /C`), which does not
 *   treat single quotes as quotes. Its Windows form (style `cmd`) writes each
 *   path unquoted, so it does not depend on how the host passes quotes to
 *   `cmd.exe`, and refuses a path `cmd.exe` would split or reinterpret.
 *
 * On win32 backslashes become forward slashes (node accepts both, and no
 * shell eats them). Elsewhere a backslash is an ordinary file-name character
 * and is kept. A path a style cannot carry is refused, never escaped.
 *
 * Shared by both host adapters; core never imports it.
 */

export type HookCommandStyle = 'quoted' | 'cmd';

export interface HookPathOptions {
  platform: NodeJS.Platform;
  style: HookCommandStyle;
}

export type HookPathToken = { ok: true; token: string } | { ok: false; reason: string };

/** Pure: one path as a shell token for the given platform and style. */
export function formatHookPath(path: string, opts: HookPathOptions): HookPathToken {
  const normalized = opts.platform === 'win32' ? path.replace(/\\/g, '/') : path;
  if (opts.style === 'cmd') {
    // cmd.exe splits on whitespace and gives these characters meaning.
    if (/[\s"%^&|<>!()]/.test(normalized)) {
      return {
        ok: false,
        reason: `the path ${JSON.stringify(normalized)} contains a space or a character cmd.exe treats specially (" % ^ & | < > ! ( ))`,
      };
    }
    return { ok: true, token: normalized };
  }
  // PowerShell also treats U+2018-U+201B as single-quote delimiters, so any of
  // them in the path could close the quote.
  if (/['‘-‛\r\n]/.test(normalized)) {
    return { ok: false, reason: `the path ${JSON.stringify(normalized)} contains a quote or newline` };
  }
  return { ok: true, token: `'${normalized}'` };
}

export type LocalHookCommand = { ok: true; command: string } | { ok: false; reason: string };

/** Pure: the installer-generated shim part, `node <shim> hook`. */
export function buildLocalShimPart(shimCli: string, opts: HookPathOptions): LocalHookCommand {
  const shim = formatHookPath(shimCli, opts);
  if (!shim.ok) return shim;
  return { ok: true, command: `node ${shim.token} hook` };
}

/**
 * Pure: the `--local` hook command, `node <shim> hook --core-cli <core>`, each
 * path formatted by {@link formatHookPath}. A caller-supplied `base` (the shim
 * part, e.g. an explicit `--command`) is used verbatim in place of
 * `node <shim> hook`. The core path travels as its own `--core-cli` argument
 * so the shim can pass it to node without a shell (the `--cadence` string is
 * split on whitespace).
 */
export function buildLocalHookCommand(
  paths: { shimCli: string; coreCli: string },
  opts: HookPathOptions & { base?: string },
): LocalHookCommand {
  let shimPart = opts.base;
  if (shimPart === undefined) {
    const shim = buildLocalShimPart(paths.shimCli, opts);
    if (!shim.ok) return shim;
    shimPart = shim.command;
  }
  const core = formatHookPath(paths.coreCli, opts);
  if (!core.ok) return core;
  return { ok: true, command: `${shimPart} --core-cli ${core.token}` };
}
