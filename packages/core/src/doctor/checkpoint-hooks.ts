/**
 * Phase 369: the strings that identify checkpoint's installed Claude Code
 * hooks and statusline wrapper. `packages/checkpoint` imports both from here
 * (core never imports checkpoint), so the installer and core's
 * `checkpoint-hooks` doctor check, which lives in this file too, cannot drift.
 */

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pass, fail, type DoctorCheck } from './model.js';

/**
 * The `_managedBy` tag on checkpoint's own `Stop` and `SessionStart` hook
 * entries. Checkpoint's `install-hooks.ts` imports and re-exports it.
 */
export const CHECKPOINT_MANAGED_BY = 'cadence-checkpoint';

/**
 * Matches a `statusLine.command` already pointing at a checkpoint statusline
 * wrapper, from any checkout. Checkpoint's `install.ts` imports it.
 */
export const CHECKPOINT_STATUSLINE_COMMAND_RE = /checkpoint(?:\.cjs)?['"]?\s+statusline(?:\s|$)/;

/** Which checkpoint parts are present in at least one settings file. */
export interface CheckpointInstallParts {
  stop: boolean;
  sessionStart: boolean;
  statusline: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function hasManagedEntry(hooks: Record<string, unknown> | null, event: string): boolean {
  const entries = hooks?.[event];
  if (!Array.isArray(entries)) return false;
  return entries.some((e) => asRecord(e)?.['_managedBy'] === CHECKPOINT_MANAGED_BY);
}

/**
 * Pure: classify the texts of up to three Claude Code settings files. A part
 * is present when any file holds it. A `null`, unparsable or non-object text
 * contributes nothing. Never throws.
 */
export function classifyCheckpointInstall(
  texts: readonly (string | null)[],
): CheckpointInstallParts {
  const parts: CheckpointInstallParts = { stop: false, sessionStart: false, statusline: false };
  for (const text of texts) {
    if (text === null) continue;
    let parsed: unknown;
    try {
      // The installers keep a leading UTF-8 BOM, which JSON.parse rejects.
      parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      continue;
    }
    const settings = asRecord(parsed);
    if (!settings) continue;
    const hooks = asRecord(settings['hooks']);
    if (hasManagedEntry(hooks, 'Stop')) parts.stop = true;
    if (hasManagedEntry(hooks, 'SessionStart')) parts.sessionStart = true;
    const command = asRecord(settings['statusLine'])?.['command'];
    if (typeof command === 'string' && CHECKPOINT_STATUSLINE_COMMAND_RE.test(command)) {
      parts.statusline = true;
    }
  }
  return parts;
}

const CHECK_NAME = 'checkpoint-hooks';

function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1] ?? ''}`;
}

/**
 * Pure: map the classified parts to the `checkpoint-hooks` check. Three of
 * three and none are both `ok` (install is opt-in); one or two is a
 * `warning` naming the missing parts, with no fix id.
 */
export function renderCheckpointHooksCheck(parts: CheckpointInstallParts): DoctorCheck {
  const labelled: [boolean, string][] = [
    [parts.stop, 'Stop hook'],
    [parts.sessionStart, 'SessionStart hook'],
    [parts.statusline, 'statusline sensor'],
  ];
  const present = labelled.filter(([on]) => on).map(([, label]) => label);
  const missing = labelled.filter(([on]) => !on).map(([, label]) => label);
  if (missing.length === 0) {
    return pass(
      CHECK_NAME,
      'checkpoint installed: Stop hook, SessionStart hook and statusline sensor are present.',
    );
  }
  if (present.length === 0) {
    return pass(
      CHECK_NAME,
      'checkpoint not installed (opt-in): no Stop hook, SessionStart hook or statusline sensor found.',
    );
  }
  return fail(
    CHECK_NAME,
    'warning',
    `checkpoint partly installed; missing: ${joinLabels(missing)}. Present: ${joinLabels(present)}.`,
    `Install the missing parts into the settings file you use: ${[
      ...(parts.stop && parts.sessionStart
        ? []
        : ['`cadence-checkpoint hooks-install --settings <path>` (Stop and SessionStart hooks)']),
      ...(parts.statusline ? [] : ['`cadence-checkpoint statusline-install --settings <path>` (statusline sensor)']),
    ].join(' and ')}.`,
    null,
  );
}

async function readTextOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Impure shell: read the project's `.claude/settings.json` and
 * `.claude/settings.local.json` and the user's `settings.json` best-effort
 * (missing or unreadable reads as holding nothing). The user file is
 * `<homeDir>/.claude/settings.json` when `homeDir` is given (tests); otherwise
 * it is under `CLAUDE_CONFIG_DIR` when that is set, as Claude Code reads it,
 * else under `~/.claude`.
 */
export async function checkCheckpointHooks(
  root: string,
  homeDir?: string,
  configDirEnv: string | undefined = process.env['CLAUDE_CONFIG_DIR'],
): Promise<DoctorCheck> {
  try {
    const userDir =
      homeDir !== undefined
        ? join(homeDir, '.claude')
        : configDirEnv !== undefined && configDirEnv.trim() !== ''
          ? configDirEnv.trim()
          : join(homedir(), '.claude');
    const texts = await Promise.all([
      readTextOrNull(join(root, '.claude', 'settings.json')),
      readTextOrNull(join(root, '.claude', 'settings.local.json')),
      readTextOrNull(join(userDir, 'settings.json')),
    ]);
    return renderCheckpointHooksCheck(classifyCheckpointInstall(texts));
  } catch {
    return renderCheckpointHooksCheck({ stop: false, sessionStart: false, statusline: false });
  }
}
