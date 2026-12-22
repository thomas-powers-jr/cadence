import type { AbstractEvent, ExtractedPayload } from '@thomas-powers-jr/cadence-types';
import { COMMAND_GUIDANCE, DISPATCH_DIALOGUE, SCOUT_DIALOGUE } from '@thomas-powers-jr/cadence-types';

// Re-exported for convenience: the canonical definition lives in
// @thomas-powers-jr/cadence-types as part of the host-adapter contract.
export type { ExtractedPayload };

// ---------------------------------------------------------------------------
// Hook-event routing (formerly duplicated in each adapter's event-map.ts /
// shim.ts). Both host-claude-code and host-codex receive Claude-Code-shaped
// hook JSON on stdin and translate it into a cadence AbstractEvent — this is
// the one shared implementation of that 8-step dispatch algorithm.
// ---------------------------------------------------------------------------

export const EDIT_TOOL_MATCHER = 'Edit|Write|MultiEdit|NotebookEdit';
export const SKILL_TOOL_MATCHER = 'Skill';

/** One managed hook entry the Claude Code installer writes: which lifecycle
 *  event, and which tool-matcher (`null` for a plain, unmatched entry). */
export interface ExpectedManagedHook {
  event: string;
  matcher: string | null;
}

/**
 * Canonical list of every managed hook entry `install.ts` writes into
 * `.claude/settings.json` (phase 295). Single source of truth: `install.ts`
 * builds its `desired` map from this list, and `cadence doctor`'s
 * `checkHostHooks` (which cannot import this package — core never imports
 * host code) holds its own independent copy, pinned against this one by a
 * drift test in `packages/host-claude-code` (which depends on both). Two
 * entries share the `PostToolUse` event — one per Phase 23.4's edit-tool and
 * Skill-tool flows.
 */
export const CLAUDE_CODE_EXPECTED_HOOKS: readonly ExpectedManagedHook[] = [
  { event: 'SessionStart', matcher: null },
  { event: 'UserPromptSubmit', matcher: null },
  { event: 'PreToolUse', matcher: EDIT_TOOL_MATCHER },
  { event: 'PostToolUse', matcher: EDIT_TOOL_MATCHER },
  { event: 'PostToolUse', matcher: SKILL_TOOL_MATCHER },
  { event: 'Stop', matcher: null },
  { event: 'SubagentStop', matcher: null },
  { event: 'SubagentStart', matcher: null },
  // Phase 345: record-only, never blocking — the shim clamps its exit to 0.
  { event: 'PreCompact', matcher: null },
];

/**
 * Canonical list of every managed hook entry Codex's `install.ts` (in
 * `packages/host-codex`) writes into `.codex/hooks.json` (phase 308).
 * Single source of truth, mirroring {@link CLAUDE_CODE_EXPECTED_HOOKS}'s
 * phase-295 pattern: `install.ts` builds its `desired` map from this list,
 * and `cadence doctor`'s `checkCodexHooks` (core, which cannot import this
 * package) holds its own independent copy, pinned against this one by a
 * drift test in `packages/host-codex` (which depends on both). Codex has
 * one edit tool (`apply_patch`, unlike Claude Code's four) and no
 * Skill-tool or `SubagentStart` mapping — the matcher is the anchored
 * literal `'^apply_patch$'`, deliberately not derived from this module's
 * own `EDIT_TOOL_MATCHER` (a different, Claude-Code-shaped constant) or
 * from `packages/host-codex`'s same-named one.
 */
export const CODEX_EXPECTED_HOOKS: readonly ExpectedManagedHook[] = [
  { event: 'SessionStart', matcher: null },
  { event: 'UserPromptSubmit', matcher: null },
  { event: 'PreToolUse', matcher: '^apply_patch$' },
  { event: 'PostToolUse', matcher: '^apply_patch$' },
  { event: 'Stop', matcher: null },
  { event: 'SubagentStop', matcher: null },
];

const EVENT_TABLE: Record<string, AbstractEvent> = {
  SessionStart: 'session-start',
  UserPromptSubmit: 'user-prompt',
  PreToolUse: 'pre-tool-edit',
  PostToolUse: 'post-tool-edit',
  Stop: 'session-stop',
  SubagentStop: 'subagent-result',
  SubagentStart: 'subagent-start',
  // Phase 345: Claude Code only — Codex's own table keeps PreCompact unmapped.
  PreCompact: 'pre-compact',
};

/**
 * Map a host hook event name to its cadence abstract event. `toolName`
 * disambiguates `PostToolUse` between the edit-tool flow (post-tool-edit)
 * and the Skill-tool flow (skill-invoke, Phase 23.4).
 */
export function mapEvent(hostEvent: string, toolName?: string): AbstractEvent | null {
  if (hostEvent === 'PostToolUse' && toolName === 'Skill') return 'skill-invoke';
  return EVENT_TABLE[hostEvent] ?? null;
}

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

export function extractPayload(raw: unknown): ExtractedPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as {
    hook_event_name?: string;
    tool_name?: string;
    tool_input?: { file_path?: unknown; skill?: unknown };
    agent_id?: unknown;
    agent_type?: unknown;
    trigger?: unknown;
  };
  const agentId = typeof r.agent_id === 'string' && r.agent_id.length > 0 ? r.agent_id : undefined;
  const agentType =
    typeof r.agent_type === 'string' && r.agent_type.length > 0 ? r.agent_type : undefined;
  const agentFields = { ...(agentId ? { agentId } : {}), ...(agentType ? { agentType } : {}) };

  if (r.hook_event_name === 'PreCompact') {
    // Phase 345: forward the compaction trigger (`auto`/`manual`, or any
    // future string) verbatim. Only `trigger` is extracted — no other
    // PreCompact field (custom_instructions, transcript_path) is.
    const fields = {
      ...(typeof r.trigger === 'string' ? { compactTrigger: r.trigger } : {}),
      ...agentFields,
    };
    return Object.keys(fields).length > 0 ? fields : undefined;
  }

  if (r.hook_event_name !== 'PreToolUse' && r.hook_event_name !== 'PostToolUse') {
    // SubagentStart/SubagentStop (and any other future event) only ever
    // carry agent fields — no files/skill to extract.
    return Object.keys(agentFields).length > 0 ? agentFields : undefined;
  }
  if (!r.tool_name) return Object.keys(agentFields).length > 0 ? agentFields : undefined;
  // Skill tool: extract skill name (Phase 23.4).
  if (r.tool_name === 'Skill') {
    const s = r.tool_input?.skill;
    if (typeof s !== 'string' || s.length === 0) {
      return Object.keys(agentFields).length > 0 ? agentFields : undefined;
    }
    return { skill: s, ...agentFields };
  }
  // Edit tools: extract file path.
  if (!EDIT_TOOLS.has(r.tool_name)) {
    return Object.keys(agentFields).length > 0 ? agentFields : undefined;
  }
  const fp = r.tool_input?.file_path;
  if (typeof fp !== 'string' || fp.length === 0) {
    return Object.keys(agentFields).length > 0 ? agentFields : undefined;
  }
  return { files: [fp], ...agentFields };
}

export interface RouteResult {
  abstractEvent: AbstractEvent | null;
  translatedStdin: string;
}

/**
 * Translate one host stdin-JSON hook event into a cadence abstract event plus
 * the stdin the core dispatcher should receive. The 8-step algorithm: parse
 * JSON (1), reject non-object/array payloads (2), require a string
 * `hook_event_name` (3), read `tool_name` (4), map the event — with the Skill
 * disambiguation (5), bail out on an unmapped event (6), defensively re-filter
 * Pre/PostToolUse to known edit tools (7), then extract + translate the
 * payload (8). Unmapped events, malformed JSON, and Pre/PostToolUse for
 * non-edit tools return `{ abstractEvent: null }` with the raw stdin passed
 * through untouched (the core never sees them).
 */
export function routeHookEvent(raw: string): RouteResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw); // 1. parse
  } catch {
    return { abstractEvent: null, translatedStdin: raw };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    // 2. reject non-object/array payloads
    return { abstractEvent: null, translatedStdin: raw };
  }
  const obj = parsed as { hook_event_name?: unknown };
  if (typeof obj.hook_event_name !== 'string') {
    // 3. require a string hook_event_name
    return { abstractEvent: null, translatedStdin: raw };
  }
  // 4. read tool_name
  const toolName = (parsed as { tool_name?: unknown }).tool_name;
  const toolNameStr = typeof toolName === 'string' ? toolName : undefined;
  // 5. map the event (Skill disambiguation happens inside mapEvent)
  const abstractEvent = mapEvent(obj.hook_event_name, toolNameStr);
  if (abstractEvent === null) {
    // 6. bail out on an unmapped event
    return { abstractEvent: null, translatedStdin: raw };
  }
  // 7. Defensive filter: PreToolUse/PostToolUse for non-edit tools should be
  // dropped even though the host's own hook matcher already restricts them.
  // Skill tool takes its own route (skill-invoke) above and bypasses this
  // filter.
  if (abstractEvent === 'pre-tool-edit' || abstractEvent === 'post-tool-edit') {
    if (typeof toolName !== 'string' || !EDIT_TOOLS.has(toolName)) {
      return { abstractEvent: null, translatedStdin: raw };
    }
  }
  // 8. extract + translate the payload
  const extracted = extractPayload(parsed);
  const translated: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
  // Phase 345 (AC-1): compactTrigger is adapter-owned; a host key of that
  // name never passes through, so only extractPayload's value can set it.
  delete translated.compactTrigger;
  if (extracted?.files) translated.files = extracted.files;
  if (extracted?.skill) translated.skill = extracted.skill;
  // Core's `cadence hook` reads camelCase agentId/agentType only; the
  // snake_case originals survive the spread but are invisible to it (318-01).
  if (extracted?.agentId) translated.agentId = extracted.agentId;
  if (extracted?.agentType) translated.agentType = extracted.agentType;
  // Phase 345: core's `cadence hook pre-compact` reads camelCase compactTrigger.
  if (extracted?.compactTrigger !== undefined) translated.compactTrigger = extracted.compactTrigger;
  return { abstractEvent, translatedStdin: JSON.stringify(translated) };
}

/** What became of one shim → core hand-off: the core child exited (with
 *  `code`, `null` when a signal ended it), or the spawn or the shim itself
 *  failed with `message`. */
export type HookShimOutcome =
  | { kind: 'exit'; code: number | null }
  | { kind: 'error'; message: string };

export interface HookShimExit {
  exitCode: number;
  /** Text to write to stderr as-is; `''` when there is nothing to say. */
  stderr: string;
}

/**
 * Pure (phase 345, AC-6): the shim's `hook cwd divergence` diagnostic line, or
 * '' when there is nothing to report. It is suppressed for `pre-compact`, whose
 * contract is exactly one shim stderr line (and only on failure).
 */
export function cwdDivergenceNotice(
  event: AbstractEvent | null,
  payloadCwd: string | undefined,
  shimCwd: string,
): string {
  if (event === 'pre-compact' || payloadCwd === undefined || payloadCwd === shimCwd) return '';
  return `hook cwd divergence: payload cwd=${payloadCwd}, shim process cwd=${shimCwd}; spawning with payload cwd\n`;
}

/** How the shim spawns core: `{ command, args, shell }`. */
export interface CoreSpawnPlan {
  command: string;
  args: string[];
  shell: boolean;
}

/**
 * Pure (phase 345, AC-6): plan the core spawn. On win32 the shim needs a
 * shell (so `npx`/`.cmd` shims resolve), and with `shell: true` Node joins the
 * file and args with spaces anyway. Passing that joined string with an empty
 * args list is therefore the same command line, but it avoids Node 24's
 * DEP0190 warning (printed whenever `shell: true` gets an args array), which
 * would otherwise add two lines to every hook's stderr. Elsewhere: no shell,
 * args passed as an array, exactly as before.
 */
export function planCoreSpawn(
  exe: string,
  args: readonly string[],
  platform: NodeJS.Platform,
): CoreSpawnPlan {
  if (platform === 'win32') return { command: [exe, ...args].join(' '), args: [], shell: true };
  return { command: exe, args: [...args], shell: false };
}

/**
 * Pure (phase 367): plan the core spawn for `--core-cli <path>`. Node runs the
 * core script directly, the path as one argument, with no shell on any
 * platform, so a path containing a space (or a shell metacharacter) reaches
 * node intact.
 */
export function planCoreCliSpawn(execPath: string, coreCli: string, event: string): CoreSpawnPlan {
  return { command: execPath, args: [coreCli, 'hook', event], shell: false };
}

export type ShimCorePlan = { ok: true; plan: CoreSpawnPlan } | { ok: false; message: string };

/**
 * Pure (phase 367): which core command a hook shim runs. `--core-cli <path>`
 * wins (node, no shell, via {@link planCoreCliSpawn}); otherwise the
 * `--cadence` string is split on whitespace and handed to the adapter's own
 * `legacy` planner, exactly as before. An empty `--cadence` with no
 * `--core-cli` is `{ ok: false }` with the shims' existing message.
 */
export function planShimCoreSpawn(
  opts: { cadence: string; coreCli?: string | undefined },
  event: string,
  execPath: string,
  legacy: (exe: string, args: string[]) => CoreSpawnPlan,
): ShimCorePlan {
  if (opts.coreCli !== undefined) return { ok: true, plan: planCoreCliSpawn(execPath, opts.coreCli, event) };
  const [exe, ...baseArgs] = opts.cadence.split(/\s+/).filter(Boolean);
  if (exe === undefined) return { ok: false, message: '--cadence command is empty' };
  return { ok: true, plan: legacy(exe, [...baseArgs, 'hook', event]) };
}

/**
 * Pure exit-code policy for a hook shim (phase 345, AC-6). `pre-compact` is
 * record-only and must never block a compaction — including when a newer
 * adapter runs against an older core that rejects the event (exit 2) — so for
 * that event alone every non-zero exit and every error resolves to exit 0 with
 * exactly one stderr line naming the cause. Every other event keeps its
 * pre-345 handling: the core's own exit code (`null` → 0), or exit 1 with the
 * error message on a spawn/shim failure. Transport policy only; the shim
 * performs the write.
 */
export function resolveHookShimExit(
  event: AbstractEvent | null,
  outcome: HookShimOutcome,
): HookShimExit {
  const cause = outcome.kind === 'error' ? outcome.message : `core exited with code ${outcome.code}`;
  const failed = outcome.kind === 'error' || (outcome.code !== null && outcome.code !== 0);
  if (event === 'pre-compact') {
    // A null code means a signal killed core: report it, still exit 0.
    if (outcome.kind === 'exit' && outcome.code === null) {
      return {
        exitCode: 0,
        stderr: 'cadence pre-compact: core was terminated by a signal; exiting 0 so compaction is never blocked\n',
      };
    }
    return {
      exitCode: 0,
      stderr: failed ? `cadence pre-compact: ${cause}; exiting 0 so compaction is never blocked\n` : '',
    };
  }
  if (outcome.kind === 'error') return { exitCode: 1, stderr: `${outcome.message}\n` };
  return { exitCode: outcome.code ?? 0, stderr: '' };
}

// ---------------------------------------------------------------------------
// Slash-command catalog (formerly duplicated — and drifted — between each
// adapter's install-commands.ts). This is the descriptor data only; each
// adapter still owns its host-specific file-rendering shape (front-matter
// fields, code-fence wrapping, target directory) because those legitimately
// differ between Claude Code's `.claude/commands/*.md` and Codex's global
// `~/.codex/prompts/*.md`. What must stay identical across hosts is *which*
// commands exist and their description/cli/argumentHint/trailing/body — this
// array is that single source of truth.
// ---------------------------------------------------------------------------

export interface CommandSpec {
  name: string;
  description: string;
  argumentHint?: string;
  cli: string; // suffix appended to the cadence command; may include $ARGUMENTS
  trailing?: string;
  /**
   * Multi-line prompt body rendered after the auto-run command line. Used by
   * dialogue commands (e.g. cadence-scout, cadence-dispatch) that are a
   * prompt template rather than a thin CLI shell-out. Thin commands leave
   * this unset.
   */
  body?: string;
}

// Guidance prose (description/trailing) + the dialogue bodies live in the
// shared `@thomas-powers-jr/cadence-types` guidance module (phase 77) so the MCP
// prompts and these slash commands share one source of truth. The
// command-shape fields (cli, argumentHint, which commands carry a dialogue
// body) live here so both host adapters render from the identical catalog.
const g = COMMAND_GUIDANCE;
export const COMMANDS: CommandSpec[] = [
  {
    name: 'cadence-progress',
    description: g['cadence-progress'].description,
    cli: 'progress',
    trailing: g['cadence-progress'].trailing,
  },
  {
    name: 'cadence-next',
    description: g['cadence-next'].description,
    cli: 'next',
    trailing: g['cadence-next'].trailing,
  },
  {
    name: 'cadence-draft',
    description: g['cadence-draft'].description,
    argumentHint: '<phase-id> <task-num> [--title=<title>]',
    cli: 'draft new $ARGUMENTS',
    trailing: g['cadence-draft'].trailing,
  },
  {
    name: 'cadence-approve',
    description: g['cadence-approve'].description,
    argumentHint: '<phase-id> <task-num>',
    cli: 'draft approve $ARGUMENTS',
    trailing: g['cadence-approve'].trailing,
  },
  {
    name: 'cadence-check',
    description: g['cadence-check'].description,
    argumentHint: '<path-to-DRAFT.md>',
    cli: 'draft check $ARGUMENTS',
    trailing: g['cadence-check'].trailing,
  },
  {
    name: 'cadence-build',
    description: g['cadence-build'].description,
    argumentHint: '<task-id> --status=<DONE|DONE_WITH_CONCERNS|NEEDS_CONTEXT|BLOCKED>',
    cli: 'build task $ARGUMENTS',
    trailing: g['cadence-build'].trailing,
  },
  {
    name: 'cadence-settle',
    description: g['cadence-settle'].description,
    argumentHint: '[--ac AC-1=pass ...]',
    cli: 'settle run $ARGUMENTS',
    trailing: g['cadence-settle'].trailing,
  },
  {
    name: 'cadence-done',
    description: g['cadence-done'].description,
    argumentHint: '<task-id> [--notes=<n>]',
    cli: 'done $ARGUMENTS',
    trailing: g['cadence-done'].trailing,
  },
  {
    name: 'cadence-block',
    description: g['cadence-block'].description,
    argumentHint: '<task-id> [--notes=<n>]',
    cli: 'block $ARGUMENTS',
    trailing: g['cadence-block'].trailing,
  },
  {
    name: 'cadence-needs-context',
    description: g['cadence-needs-context'].description,
    argumentHint: '<task-id> [--notes=<n>]',
    cli: 'needs-context $ARGUMENTS',
    trailing: g['cadence-needs-context'].trailing,
  },
  {
    name: 'cadence-handoff',
    description: g['cadence-handoff'].description,
    argumentHint: '[label]',
    cli: 'handoff $ARGUMENTS',
    trailing: g['cadence-handoff'].trailing,
  },
  {
    name: 'cadence-resume',
    description: g['cadence-resume'].description,
    cli: 'resume',
    trailing: g['cadence-resume'].trailing,
  },
  {
    name: 'cadence-recommend',
    description: g['cadence-recommend'].description,
    argumentHint: '[count]',
    cli: 'recommend --top 5',
    trailing: g['cadence-recommend'].trailing,
  },
  {
    name: 'cadence-scout',
    description: g['cadence-scout'].description,
    argumentHint: '[topic]',
    cli: 'recommend',
    body: SCOUT_DIALOGUE,
  },
  {
    name: 'cadence-dispatch',
    description: g['cadence-dispatch'].description,
    cli: 'dispatch plan --json',
    body: DISPATCH_DIALOGUE,
  },
];
