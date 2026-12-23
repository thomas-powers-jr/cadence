import type { CadenceState } from '@thomas-powers-jr/cadence-types';
import type { SettleContext } from '../gates/types.js';
import type { RefusalCause } from '../gates/refusal-cause.js';
import type { ResolvedPack } from '../packs/resolve.js';
import { missingSkills, satisfies } from '../verify/skill-match.js';
import { toSliceStamps, type SliceStamps } from '../state/skill-stamps.js';

/** The state fields the slice window reads. Hand-built test contexts may omit
 *  `openDrafts`/`activeDraft`, so every read is defensive. */
type WindowState = Pick<CadenceState, 'skillAudit'> &
  Partial<Pick<CadenceState, 'openDrafts' | 'activeDraft'>>;

/**
 * Phase 362 (362-01, T2): the slice's open time, the active draft's
 * `openDrafts[].since` (written by `draft new` or the first `draft approve`,
 * removed at settle), when it parses; otherwise `undefined`.
 */
export function sliceOpenTime(state: WindowState): string | undefined {
  const since = state.openDrafts?.find((d) => d.id === state.activeDraft)?.since;
  return since !== undefined && Number.isFinite(Date.parse(since)) ? since : undefined;
}

/** Phase 364: the active draft's slice key, when its openDrafts entry has one. */
export function sliceKey(state: WindowState): string | undefined {
  return state.openDrafts?.find((d) => d.id === state.activeDraft)?.key;
}

/** Phase 364: the stamps as a {@link SliceStamps} view. A plain record (phase
 *  363's shape, still accepted from existing callers) is read as
 *  `{ times: r, unkeyedTimes: r, inSlice: [] }`, so it never counts by key. */
function asView(stamps: SliceStamps | Readonly<Record<string, string>>): SliceStamps {
  return Array.isArray((stamps as Partial<SliceStamps>).inSlice)
    ? (stamps as SliceStamps)
    : toSliceStamps(stamps as Readonly<Record<string, string>>);
}

/** Phase 362: the stamped names whose stamp parses and is at or after
 *  `openTime`, in `lastInvokedAt` key order. */
export function skillsInvokedSince(
  lastInvokedAt: Readonly<Record<string, string>>,
  openTime: string,
): string[] {
  const openMs = Date.parse(openTime);
  return Object.entries(lastInvokedAt)
    .filter(([, stamp]) => {
      const ms = Date.parse(stamp);
      return Number.isFinite(ms) && ms >= openMs;
    })
    .map(([name]) => name);
}

/** Phase 362: the slice's invoked list — the windowed stamps when the active
 *  draft has an open time, else `invoked` whole. SUMMARYs record this list.
 *  Phase 363: `stamps` are supplied by the caller (settle reads them from
 *  `.cadence/local/skill-stamps/`, merged with legacy state stamps, at
 *  check time); they are no longer read from `state`.
 *  Phase 364: in a keyed slice the list is the skills stamped with the slice's
 *  key plus the skills whose newest unkeyed stamp (a pre-364 entry or a legacy
 *  state stamp) is at or after the open time, without duplicates, sorted by
 *  name; clock order decides nothing else. A keyless draft keeps the phase 362
 *  window over every stamp. */
export function sliceInvokedSkills(
  state: WindowState,
  stamps: SliceStamps | Readonly<Record<string, string>> = {},
): string[] {
  const view = asView(stamps);
  const open = sliceOpenTime(state);
  if (sliceKey(state) !== undefined) {
    const timed = open === undefined ? [] : skillsInvokedSince(view.unkeyedTimes, open);
    return [...new Set([...view.inSlice, ...timed])].sort();
  }
  return open === undefined ? [...state.skillAudit.invoked] : skillsInvokedSince(view.times, open);
}

/** Phase 362: `skill` followed by why it is missing, when there is a reason. */
function missingWithReason(
  skill: string,
  state: WindowState,
  open: string | undefined,
  stamps: Readonly<Record<string, string>>,
): string {
  // Phase 364: in a keyed slice only a stamp carrying the slice's key (or an
  // unkeyed one after the opening) counts, so the reason names the slice.
  if (sliceKey(state) !== undefined) return `${skill} (no invocation in this slice)`;
  if (open === undefined) return skill;
  let latest: string | undefined;
  for (const [name, stamp] of Object.entries(stamps)) {
    if (!satisfies(skill, [name]) || !Number.isFinite(Date.parse(stamp))) continue;
    if (latest === undefined || Date.parse(stamp) > Date.parse(latest)) latest = stamp;
  }
  if (latest !== undefined) return `${skill} (last invoked ${latest}, before this slice opened at ${open})`;
  if (satisfies(skill, state.skillAudit.invoked)) return `${skill} (no invocation time recorded)`;
  return skill;
}

/** Where one required-skill demand came from. `pack:<id>` names the resolved
 *  pack that declared it (phase 291, Slice 2). */
export type SkillRequirementSource = 'config' | 'draft' | `pack:${string}`;

/**
 * Result of the required-skill enforcement check. NOT a `GateResult`: it carries
 * `effectiveRequired` so the settle adapter can record it on
 * `state.skillAudit.required` (outside the `summaryPatch` contract), which is why
 * this check is intentionally not a `GateImpl`.
 */
export interface SkillAuditResult {
  readonly outcome: 'pass' | 'refuse';
  /** Phase 394 (394-01): the missing skills, on the `refuse` path only. */
  readonly causes?: readonly RefusalCause[];
  /** config.skillAudit.required ∪ DRAFT requiredSkills ∪ each successfully
   *  resolved pack's manifest.skillAudit.required (phase 291), deduped,
   *  order-preserved (config → draft → packs in resolution order).
   *  settle records it on state.skillAudit.required on every non-refuse path. */
  readonly effectiveRequired: string[];
  /** Phase 291 (291-01, T1): the same demands as `effectiveRequired`, but one
   *  entry per (skill, source) pair and NOT deduped across sources — a skill
   *  demanded by both config and a pack yields two entries, so a SUMMARY can
   *  attribute each requirement instead of collapsing it into one anonymous
   *  row. Same source order as `effectiveRequired`. Populated on both the
   *  `pass` and `refuse` paths; settle records it on
   *  `state.skillAudit.provenance` (T2). */
  readonly requiredWithProvenance: { skill: string; source: SkillRequirementSource }[];
  /**
   * Phase 311 (311-01, T1): present (and always `true`) only when a real
   * shortfall was turned into a pass by `--allow-skill-audit-miss`. Absent on
   * every other path — a clean pass (nothing was bypassed even if the flag was
   * passed), a refusal (nothing was bypassed), and the unenforceable
   * `telemetry.skillInvocations === false` path (a config state, not an
   * operator bypass; recording the flag there would name one nobody passed).
   *
   * Mirrors `PackResolutionResult.bypassed` deliberately. skill-audit cannot
   * use the registry's `gates[].skipReason` convention that records
   * `--allow-failing-build` and friends, because it is not a `Gate` enum member
   * and is dispatched outside the Phase 44.1 registry, so it produces no
   * `gates[]` entry at all. A direct `SUMMARY.gateBypasses` push by settle is
   * the only route, and this marker is what tells settle to make it. Before
   * this, the bypass reached stderr and the notifier and nothing else — the
   * durable artifact could not distinguish a bypassed settle from a clean one.
   */
  readonly bypassed?: true;
  /**
   * `required skill(s) not invoked: <missing, joined>`. Present iff
   * {@link SkillAuditResult.bypassed} is. Returned rather than only printed so
   * settle can record the bypass without re-deriving the message — the same
   * reason `PackResolutionResult` returns its own.
   */
  readonly reason?: string;
  /**
   * Phase 349 (349-01, T3): the full refusal line `runSkillAuditCheck` printed
   * to stderr, without its trailing newline. Present iff `outcome` is
   * `'refuse'`. Returned so settle's `--dry-run` reports the exact printed
   * line instead of rebuilding it (the dry run and the real run must agree).
   */
  readonly refusalLine?: string;
}

/**
 * Phase 349 (349-01, T3): the explanation appended after the missing-skill
 * list when one or more of the settling draft's tasks were recorded while no
 * host hook event was live. `ids` are in draft task order. Empty string when
 * there are none, so every pre-349 text stays byte-identical.
 */
const hooksUnobservedSuffix = (ids: readonly string[]): string =>
  ids.length === 0
    ? ''
    : `; host hooks were not observed when task(s) ${ids.join(', ')} were recorded, ` +
      'so a skill invoked in that session would not have been recorded';

/**
 * Required-skill enforcement check (Phase 34.1 — ROADMAP 23.4). Extracted from
 * settle.ts verbatim (Phase 39.6). NOT a `Gate` enum member — declaring required
 * skills IS the opt-in, so it is an anomaly check, not a profile×tier gate. Lives
 * in `checks/` and is dispatched EXPLICITLY by settle, OUTSIDE the Phase 44.1
 * registry. It reuses `SettleContext` and reaches the notifier only through
 * `ctx.emit.skillAuditMiss`.
 *
 * `config` is `… | null` (null when loadConfig failed). Deliberate null-config
 * behavior: still compute + return the effective required set (so SUMMARY stays
 * truthful) but SKIP enforcement — cannot read telemetry reliably; never
 * false-refuse on a degraded-config path. The `skill-audit-miss` anomaly is
 * UNCONDITIONAL (not under the `anomaly-notify` guard).
 *
 * Phase 291 (Slice 2): `resolvedPacks` is the output of `resolvePacks` — each
 * successfully resolved pack's `manifest.skillAudit.required` joins the union
 * and enforces exactly like a config- or DRAFT-declared requirement. An
 * error-shaped entry (`{ id, source, error }`) contributes nothing here; the
 * refusal for an enabled-but-unresolvable pack is a separate check (T3).
 * `resolvedPacks` is threaded as an explicit parameter rather than a
 * `SettleContext` field because `gates/types.ts` stays free of any `packs/`
 * import. It defaults to `[]`, which reproduces the pre-Slice-2 behavior
 * exactly — the null-config path passes nothing.
 */
export const runSkillAuditCheck = async (
  ctx: SettleContext,
  resolvedPacks: ResolvedPack[] = [],
  stamps: SliceStamps | Readonly<Record<string, string>> = {},
): Promise<SkillAuditResult> => {
  const config = ctx.config;

  // One pass builds both arrays: `requiredWithProvenance` keeps every
  // (skill, source) pair (deduped only WITHIN a source, so a degenerate
  // duplicate in one list collapses but a cross-source demand never does),
  // while `effectiveRequired` is the deduped, enforcement-facing union.
  const requiredWithProvenance: { skill: string; source: SkillRequirementSource }[] = [];
  const seenPairs = new Set<string>();
  const addAll = (skills: readonly string[], source: SkillRequirementSource): void => {
    for (const skill of skills) {
      const key = JSON.stringify([skill, source]);
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      requiredWithProvenance.push({ skill, source });
    }
  };

  addAll(config?.skillAudit?.required ?? [], 'config');
  addAll(ctx.draft.requiredSkills ?? [], 'draft');
  for (const pack of resolvedPacks) {
    if (!('manifest' in pack)) continue;
    addAll(pack.manifest.skillAudit?.required ?? [], `pack:${pack.id}`);
  }

  const effectiveRequired = [...new Set(requiredWithProvenance.map((e) => e.skill))];
  // Phase 311 (311-01, T1): set ONLY on the bypassed-shortfall branch below, so
  // the final `pass` return can hand settle the one fact it cannot re-derive.
  let bypassReason: string | undefined;
  if (effectiveRequired.length > 0 && config) {
    const open = sliceOpenTime(ctx.state);
    if (!config.telemetry.skillInvocations) {
      // Unchanged by phase 362: no stamps are written with telemetry off, so
      // this warning reports the whole `invoked` list as before.
      await ctx.emit.skillAuditMiss({
        required: effectiveRequired,
        invoked: ctx.state.skillAudit.invoked,
        missing: effectiveRequired,
        severity: 'warn',
        unenforceable: true,
      });
    } else {
      const invoked = sliceInvokedSkills(ctx.state, stamps);
      // Phase 364: a keyed slice counts by key, not the whole history, so the
      // notice applies only to a keyless one.
      if (open === undefined && sliceKey(ctx.state) === undefined) {
        ctx.io.err(
          "skill-audit: the active draft has no open time; counting invocations from this checkout's whole history\n",
        );
      }
      const missing = missingSkills(effectiveRequired, invoked);
      const missingList = missing.map((s) => missingWithReason(s, ctx.state, open, asView(stamps).times)).join(', ');
      if (missing.length > 0) {
        // Phase 349: ids in draft task order; key-absent rows count as
        // observed, and a PROGRESS row for an id not in the draft is never
        // named. Defensive reads: a real settle always supplies both
        // `draft.tasks` and `progress`, but hand-built contexts may omit
        // either, and this check must never throw on a miss path.
        const unobserved = (ctx.draft.tasks ?? [])
          .map((t) => t.id)
          .filter((id) => ctx.progress?.tasks?.[id]?.hooksObserved === false);
        const suffix = hooksUnobservedSuffix(unobserved);
        const bypass = ctx.opts.allowSkillAuditMiss === true;
        await ctx.emit.skillAuditMiss({
          required: effectiveRequired,
          invoked,
          missing,
          severity: bypass ? 'warn' : 'error',
          ...(bypass ? { bypassed: true } : {}),
        });
        if (!bypass) {
          // Built once: printed here and returned for settle's dry run.
          const refusalLine =
            `settle run refused: required skill(s) not invoked: ${missingList}${suffix}. ` +
            `Invoke them, or pass --allow-skill-audit-miss to override.`;
          ctx.io.err(`${refusalLine}\n`);
          return {
            outcome: 'refuse',
            effectiveRequired,
            requiredWithProvenance,
            refusalLine,
            causes: [{ kind: 'skill-not-used', skills: missing }],
          };
        }
        ctx.io.err(
          `skill-audit: --allow-skill-audit-miss set; proceeding past ${missing.length} missing skill(s).\n`,
        );
        // Recorded here and nowhere else: this is the only branch where a real
        // shortfall became a pass. The stderr line above is kept exactly as it
        // was — the durable record supplements the loud notice, never replaces
        // it.
        bypassReason = `required skill(s) not invoked: ${missingList}${suffix}`;
      }
    }
  }
  return {
    outcome: 'pass',
    effectiveRequired,
    requiredWithProvenance,
    // Conditional spread, not `bypassed: undefined` — `exactOptionalPropertyTypes`
    // rejects explicitly assigning undefined to an optional field.
    ...(bypassReason !== undefined ? { bypassed: true as const, reason: bypassReason } : {}),
  };
};
