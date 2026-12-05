import { z } from 'zod';

export const TierZ = z.enum(['quick-fix', 'standard', 'complex']);
export type Tier = z.infer<typeof TierZ>;

export const LoopPositionZ = z.enum(['SPEC', 'DRAFT', 'BUILD', 'SETTLE', 'IDLE']);
export type LoopPosition = z.infer<typeof LoopPositionZ>;

export const TaskStatusZ = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'DONE',
  'DONE_WITH_CONCERNS',
  'NEEDS_CONTEXT',
  'BLOCKED',
]);
export type TaskStatus = z.infer<typeof TaskStatusZ>;

export const DecisionZ = z.object({
  id: z.string(),
  phase: z.string(),
  draft: z.string().optional(),
  title: z.string(),
  rationale: z.string().optional(),
  decidedAt: z.string(),
});
export type Decision = z.infer<typeof DecisionZ>;

export const DeferredItemZ = z.object({
  id: z.string(),
  from: z.string(),
  title: z.string(),
  type: z.string().optional(),
  createdAt: z.string(),
});
export type DeferredItem = z.infer<typeof DeferredItemZ>;

export const CadenceStateZ = z.object({
  schemaVersion: z.literal(1),
  /**
   * Optimistic-concurrency counter (Phase 173). Bumped by exactly 1 on every
   * successful `SimpleStateBackend.commit()`. A caller's in-memory state
   * carries the revision it was read at; `commit()` refuses when the
   * on-disk revision has since moved, rather than silently overwriting a
   * concurrent writer's change. `.default(0)` keeps pre-Phase-173
   * `state.json` files parsing unchanged.
   */
  revision: z.number().int().nonnegative().default(0),
  project: z.object({ name: z.string(), createdAt: z.string() }),
  activePhase: z.string().nullable(),
  activeDraft: z.string().nullable(),
  /** Active `<id>-SPEC.md` while `loopPosition==='SPEC'`; `null` otherwise. */
  activeSpec: z.string().nullable().default(null),
  loopPosition: LoopPositionZ,
  tier: TierZ.nullable(),
  /**
   * ISO8601 timestamp of the most recent successful `cadence draft approve`.
   * The DRAFT-read mtime gate (Phase 23.1) refuses settle when the DRAFT.md
   * file's mtime is newer than this — the human edited the draft after
   * approving. `null` means no approve has happened yet (gate silently passes).
   */
  draftReadAt: z.string().datetime({ offset: true }).nullable().default(null),
  /**
   * sha256 (lowercase hex) of the DRAFT.md text after `normalizeText`, stamped
   * by `cadence draft approve` beside `draftReadAt` (phase 340). Lets the
   * DRAFT-read gate tell a real content edit from an mtime-only touch. `null`
   * (legacy state, or no approve yet) means the gate falls back to mtime-only.
   */
  draftReadHash: z.string().regex(/^[0-9a-f]{64}$/).nullable().default(null),
  /**
   * Phase 364: `key` is the slice key, a random UUID that `draft new`, or
   * `draft approve` when it creates the entry, records so the skill audit can
   * tell this slice's invocations by key rather than by clock. Optional with
   * no default: a pre-364 entry has none and keeps phase 362's time window.
   */
  openDrafts: z.array(z.object({ id: z.string(), since: z.string(), key: z.string().optional() })),
  decisions: z.array(DecisionZ),
  deferred: z.array(DeferredItemZ),
  session: z.object({
    tokenUtilization: z.number().min(0).max(1),
    lastHandoff: z.string().nullable(),
    subagentSpawns: z.number().int().nonnegative(),
    /**
     * Phase 349 (349-01, AC-1): ISO-8601 time of the last host hook event the
     * dispatcher handled on this machine (every event but `pre-compact`),
     * written by the revision-exempt `StateBackend.stampHookEvent` after the
     * event's handler returns, throttled to one write per 60 s. Read through
     * core's `isHookLive` to tell "the agent skipped a skill" apart from "the
     * host hooks never fired". A per-machine session fact: `cadence state
     * load` clears it like `tokenUtilization`.
     *
     * MUST stay `.optional()` with NO `.default(...)`: every pre-349
     * `state.json` has no key and must keep parsing without one being
     * injected.
     */
    lastHookEventAt: z.string().optional(),
    /**
     * Per-subagent baseline snapshot (subagent task-redundancy monitoring).
     * Keyed by the Claude Code `agentId` from the SubagentStart hook.
     * `taskStatuses` is a snapshot of every DRAFT task's status *at the
     * moment this subagent began* (baseline-at-start, not current-at-stop —
     * fairer to the subagent; see the design doc's "SubagentStop: safety
     * net" section). `touchedFiles` accumulates via PostToolUse for the
     * duration of this subagent's run. Entries are ephemeral — created at
     * SubagentStart, deleted at the matching SubagentStop; an orphaned entry
     * from a crash/interrupt is harmless (never compared against again).
     */
    subagentBaselines: z
      .record(
        z.string(),
        z.object({
          startedAt: z.string(),
          taskStatuses: z.record(z.string(), z.string()),
          touchedFiles: z.array(z.string()),
        }),
      )
      .default({}),
  }),
  skillAudit: z.object({
    required: z.array(z.string()),
    invoked: z.array(z.string()),
    /**
     * Phase 291 (291-01, T1): per-requirement provenance for `required` above —
     * one entry per (skill, source) pair, where `source` is `'config'`,
     * `'draft'`, or `` `pack:<id>` ``. `required` stays the deduped,
     * enforcement-facing union; this array is deliberately NOT deduped across
     * sources, so a skill demanded by both config and a pack yields two
     * entries rather than one collapsed row that hides who demanded it.
     * Absent on every pre-phase-291 record.
     *
     * MUST stay `.optional()` with NO `.default(...)`, mirroring
     * `SummaryZ.coverageScheme`/`GateProvenanceZ.providerSelection` (phase
     * 239/263 precedent): this same shape is mirrored onto `SummaryZ.skillAudit`,
     * and `cadence summary verify` Zod-parses a SUMMARY and then content-hashes
     * the PARSED object (`core/src/services/summary-hash.ts`), so a default
     * here would be injected into every historical SUMMARY at parse time,
     * change its digest, and falsely report every past settle as tampered.
     * `core/tests/summary-skill-audit-provenance-schema.test.ts` fails if a
     * default is added. Kept inline (not a named/exported schema) on purpose —
     * the shape has exactly one consumer pair and needs no public name.
     */
    provenance: z.array(z.object({ skill: z.string(), source: z.string() })).optional(),
    /**
     * Phase 362 (362-01, T1): skill name (as the host reported it, e.g.
     * `superpowers:brainstorming`) → ISO time of its latest invocation, written
     * by the skill-invoke hook on every invocation, a repeat included. Settle's
     * skill-audit counts a required skill as invoked only when its stamp is at
     * or after the active draft's `openDrafts[].since`, so the check proves the
     * skill ran during the slice being settled. Capped like `invoked`.
     *
     * MUST stay `.optional()` with NO `.default(...)`: every pre-362
     * `state.json` has no key and must keep parsing without one being
     * injected. Never copied into a SUMMARY (`SummaryZ.skillAudit` would strip
     * it and break `cadence summary verify`).
     */
    lastInvokedAt: z.record(z.string(), z.string()).optional(),
  }),
  activeTask: z
    .object({
      id: z.string(),
      status: TaskStatusZ,
      touchedFiles: z.array(z.string()),
    })
    .nullable(),
});

export type CadenceState = z.infer<typeof CadenceStateZ>;

export function emptyState(projectName = 'unnamed'): CadenceState {
  return {
    schemaVersion: 1,
    revision: 0,
    project: { name: projectName, createdAt: new Date().toISOString() },
    activePhase: null,
    activeDraft: null,
    activeSpec: null,
    loopPosition: 'IDLE',
    tier: null,
    openDrafts: [],
    decisions: [],
    deferred: [],
    session: { tokenUtilization: 0, lastHandoff: null, subagentSpawns: 0, subagentBaselines: {} },
    skillAudit: { required: [], invoked: [] },
    activeTask: null,
    draftReadAt: null,
    draftReadHash: null,
  };
}
