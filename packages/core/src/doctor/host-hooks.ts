import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The pre-Phase-250 npm scope. A `_managedBy: "cadence"` hook entry whose
 * command still mentions it predates the `@manehorizons` → `@thomas-powers-jr`
 * rename and needs a fresh `install` run to pick up the current command
 * string (phase 250, AC-5).
 */
export const STALE_NPM_SCOPE = '@manehorizons/';

/** True when a string anywhere in `value`'s subtree references {@link STALE_NPM_SCOPE}. */
function referencesStaleScope(value: unknown): boolean {
  if (typeof value === 'string') return value.includes(STALE_NPM_SCOPE);
  if (Array.isArray(value)) return value.some(referencesStaleScope);
  if (value !== null && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(referencesStaleScope);
  }
  return false;
}

/**
 * Deep-scan a parsed `.claude/settings.json` (or `.codex/hooks.json`) object
 * for any `_managedBy: "cadence"` entry — the marker the host adapter writes
 * on the lifecycle hooks it installs — with no regard for whether its command
 * is current. This is marker-presence only; most callers want
 * {@link hasManagedCadence}, which also rejects stale-scope entries.
 */
export function hasManagedCadenceMarker(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasManagedCadenceMarker);
  if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (o['_managedBy'] === 'cadence') return true;
    return Object.values(o).some(hasManagedCadenceMarker);
  }
  return false;
}

/**
 * Deep-scan for a `_managedBy: "cadence"` entry whose own subtree still
 * references the stale, pre-rename `@manehorizons` npm scope (phase 250,
 * AC-5). Gated on the marker so an unrelated, user-authored mention of the
 * old scope elsewhere in the document never trips it — only a hook CADENCE
 * itself installed, but hasn't reinstalled since the rename, counts.
 */
export function hasStaleScopeManagedHook(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasStaleScopeManagedHook);
  if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (o['_managedBy'] === 'cadence' && referencesStaleScope(o)) return true;
    return Object.values(o).some(hasStaleScopeManagedHook);
  }
  return false;
}

/**
 * Whether `value` carries a CADENCE-managed hook entry that is both present
 * AND current — i.e. {@link hasManagedCadenceMarker} is true and
 * {@link hasStaleScopeManagedHook} is false anywhere in the document.
 *
 * Existence-only, deliberately, for the one remaining caller that still
 * uses it alone: the `config explain` gather. `checkHostHooks` (Claude Code,
 * phase 295) and `checkCodexHooks` (Codex, phase 308) no longer rely on this
 * alone — phase 295 found this repo's own `.claude/settings.json` missing 2
 * of 7 managed entries while this predicate reported `true` throughout, so
 * both checks now additionally run {@link findMissingManagedHooks} first
 * (against `CLAUDE_CODE_EXPECTED_HOOKS` / `CODEX_EXPECTED_HOOKS`
 * respectively). That divergence (two checks verify completeness, `config
 * explain` still verifies only existence) is intentional and recorded, not
 * an oversight.
 *
 * Phase 250 (AC-5): a managed marker alone is no longer sufficient — an
 * entry installed before the npm-scope rename still carries
 * `_managedBy: "cadence"` but its `command` string invokes the old
 * `@manehorizons`-scoped package. That entry is stale, not properly managed,
 * so it no longer counts here. Composed at the whole-document level (not
 * folded into a single per-entry check) so that even one stale entry among
 * several managed entries is enough to report "not managed" — a real
 * install always rewrites every managed entry with the same command
 * (`host-claude-code/src/install.ts`), so a mixed document shouldn't occur
 * in practice, but this stays correct if it ever does. `doctor`'s existing
 * `host-install`/`codex-host-install` repair (`packages/core/src/doctor/fix.ts`)
 * already re-runs install and rewrites the command once this predicate
 * reports `false` — no change needed there.
 */
export function hasManagedCadence(value: unknown): boolean {
  return hasManagedCadenceMarker(value) && !hasStaleScopeManagedHook(value);
}

/**
 * Phase 367 (rec-20261210-001): the first CADENCE-managed hook command in a
 * parsed `.claude/settings.json` or `.codex/hooks.json` that contains a
 * backslash, else null. Pre-367 `install --local` wrote win32 paths with
 * backslashes, unquoted, which Git Bash strips (`node` then gets `C:Users…`).
 * The installers no longer write one, so any backslash in a managed command is
 * that old form. Non-managed entries are never inspected. Never throws.
 */
export function findBackslashManagedCommand(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return null;
  const hooks = (value as { hooks?: unknown }).hooks;
  if (hooks === null || typeof hooks !== 'object' || Array.isArray(hooks)) return null;
  for (const entries of Object.values(hooks as Record<string, unknown>)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (entry === null || typeof entry !== 'object') continue;
      const e = entry as { _managedBy?: unknown; hooks?: unknown };
      if (e._managedBy !== 'cadence' || !Array.isArray(e.hooks)) continue;
      for (const h of e.hooks) {
        const command = (h as { command?: unknown } | null)?.command;
        if (typeof command === 'string' && command.includes('\\')) return command;
      }
    }
  }
  return null;
}

/** One managed hook entry the Claude Code installer writes: which lifecycle
 *  event, and which tool-matcher (`null` for a plain, unmatched entry). */
export interface ExpectedManagedHook {
  event: string;
  matcher: string | null;
}

/**
 * Core's own independent copy of `@thomas-powers-jr/cadence-host-toolkit`'s
 * `CLAUDE_CODE_EXPECTED_HOOKS` (phase 295). Core cannot import host-toolkit
 * or any host-adapter package — this list is deliberately duplicated, not
 * imported, and pinned against the host-toolkit original by a drift test in
 * `packages/host-claude-code` (which depends on both). If a future hook
 * event is added to the installer without updating this list (or vice
 * versa), that test fails instead of the two silently disagreeing forever.
 */
export const CLAUDE_CODE_EXPECTED_HOOKS: readonly ExpectedManagedHook[] = [
  { event: 'SessionStart', matcher: null },
  { event: 'UserPromptSubmit', matcher: null },
  { event: 'PreToolUse', matcher: 'Edit|Write|MultiEdit|NotebookEdit' },
  { event: 'PostToolUse', matcher: 'Edit|Write|MultiEdit|NotebookEdit' },
  { event: 'PostToolUse', matcher: 'Skill' },
  { event: 'Stop', matcher: null },
  { event: 'SubagentStop', matcher: null },
  { event: 'SubagentStart', matcher: null },
  { event: 'PreCompact', matcher: null },
];

/**
 * Core's own independent copy of `@thomas-powers-jr/cadence-host-toolkit`'s
 * `CODEX_EXPECTED_HOOKS` (phase 308). Core cannot import host-toolkit or any
 * host-adapter package — this list is deliberately duplicated, not imported,
 * and pinned against the host-toolkit original by a drift test in
 * `packages/host-codex` (which depends on both). If a future hook event is
 * added to the Codex installer without updating this list (or vice versa),
 * that test fails instead of the two silently disagreeing forever.
 */
export const CODEX_EXPECTED_HOOKS: readonly ExpectedManagedHook[] = [
  { event: 'SessionStart', matcher: null },
  { event: 'UserPromptSubmit', matcher: null },
  { event: 'PreToolUse', matcher: '^apply_patch$' },
  { event: 'PostToolUse', matcher: '^apply_patch$' },
  { event: 'Stop', matcher: null },
  { event: 'SubagentStop', matcher: null },
];

/**
 * Which of `expected`'s managed hook entries are missing from a parsed
 * `.claude/settings.json` document — every one, not just the first
 * (phase 295, AC-2). An expected entry counts as present when
 * `hooks[event]` contains a `_managedBy: 'cadence'` entry whose `matcher`
 * (or absence of one, for `matcher: null`) matches exactly. Ignores
 * non-managed entries entirely (a third-party or user-authored hook on the
 * same event never counts toward or against completeness). Best-effort: a
 * malformed `hooks` shape is treated as "nothing present" rather than
 * throwing.
 */
export function findMissingManagedHooks(
  parsed: unknown,
  expected: readonly ExpectedManagedHook[] = CLAUDE_CODE_EXPECTED_HOOKS,
): ExpectedManagedHook[] {
  const hooksByEvent =
    parsed !== null && typeof parsed === 'object'
      ? ((parsed as { hooks?: unknown }).hooks as Record<string, unknown> | undefined)
      : undefined;

  const missing: ExpectedManagedHook[] = [];
  for (const exp of expected) {
    const entries = hooksByEvent?.[exp.event];
    const found =
      Array.isArray(entries) &&
      entries.some((e) => {
        if (e === null || typeof e !== 'object') return false;
        const entry = e as { _managedBy?: unknown; matcher?: unknown };
        return entry._managedBy === 'cadence' && (entry.matcher ?? null) === exp.matcher;
      });
    if (!found) missing.push(exp);
  }
  return missing;
}

/**
 * Best-effort: whether the Claude Code adapter's CADENCE-managed hook entries
 * are present AND current (not stale-scope, per phase 250's AC-5) in
 * `<root>/.claude/settings.json`. Returns `false` on an absent, unreadable,
 * invalid-JSON, or stale-scope-only file — never throws. (Callers that need
 * to distinguish *invalid JSON* from *no marker* — like `doctor` — read the file
 * themselves and reuse {@link hasManagedCadence}.)
 */
export async function hostHooksInstalled(root: string): Promise<boolean> {
  const settings = join(root, '.claude', 'settings.json');
  if (!existsSync(settings)) return false;
  try {
    return hasManagedCadence(JSON.parse(await readFile(settings, 'utf8')));
  } catch {
    return false;
  }
}
