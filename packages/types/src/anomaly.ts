import { z } from 'zod';

/**
 * Anomaly event types. Phase 17 introduced the first six; Phase 23.2 adds
 * `coherence-warn` (emitted from `cadence draft check`/`draft approve` per
 * warn issue). DESIGN.md §3.3 is the canonical list. Phase 187 adds
 * `auto-complex-override` (emitted when `--allow-auto-complex` bypasses the
 * settle/draft-approve soft cap). Phase 205 adds `ui-spec-review-unconverged`
 * (emitted when the `ui-spec-review` gate hard-escalates at `cadence spec
 * approve`).
 *
 * Fired when the `'anomaly-notify'` gate is in the effective gate set
 * (auto + standard×{standard,complex} cells). Informational only —
 * never block the emitting command.
 *
 * Phase 286-01 adds `boundary-pattern-unmatched` (emitted by
 * `findUnmatchedBoundaryPatterns`, `packages/core/src/checks/boundary.ts`,
 * when a wildcard `files:` entry matches zero touched files). Deliberately
 * NOT part of `runBoundaryCheck`'s own return array and always
 * `severity: 'warn'` — see dec-20260821-001 (D-Y).
 *
 * Phase 336-01 adds `checkpoint-force-released` (emitted by settle's
 * `collectAnomalies` when the checkpoint Stop-gate's sticky `lastForcedAt`
 * is at or after the active draft's `openDrafts[].since`; always
 * `severity: 'error'`, mapped to a `checkpoint-stop` gate bypass) — see
 * dec-20261022-002 (D-CE).
 *
 * Phase 346-01 adds `build-test-bypassed` (emitted by settle's
 * `collectAnomalies` when the build-test-must-pass gate let a failing test
 * suite through via `--allow-failing-build` or `--force`; always
 * `severity: 'error'`, mapped to a `build-test-must-pass` gate bypass whose
 * `detail` carries the output tail — the tail never enters the message).
 *
 * Phase 352-01 adds `boundary-scan-bypassed` (emitted by settle's
 * `collectAnomalies`, one per bypassed cause, when the boundary-scan gate let
 * out-of-boundary files or an uncomputable merge-base through via
 * `--allow-boundary-scan-failure` or `--force`; always `severity: 'error'`,
 * mapped to a `boundary-scan` gate bypass).
 *
 * Phase 368-01 adds `checkpoint-reset-while-armed` (emitted by settle's
 * `collectAnomalies` when the checkpoint store's sticky `lastResetArmedAt` —
 * stamped when a SessionStart reset walked the checkpoint out of `armed` —
 * is at or after the active draft's `openDrafts[].since`; always
 * `severity: 'error'`, mapped to a `checkpoint-stop` `session-reset` gate
 * bypass).
 *
 * Phase 371-01 adds `gate-change-unreviewed` (emitted by settle's
 * `collectAnomalies` when the draft's task `files:` match
 * `verification.gateChangingPaths` and `code-review` or `deep-verify` was
 * missing, skipped or served by mock, a fallback or an empty diff; always
 * `severity: 'warn'`, mapped to a `gate-change-review` `unreviewed` gate
 * bypass).
 */
export const AnomalyTypeZ = z.enum([
  'ac-blocked',
  'ac-needs-context',
  'coverage-bypassed',
  'files-outside-boundary',
  'verifier-failure',
  'force-used',
  'coherence-warn',
  'loop-violation',
  'per-task-fail',
  'code-review-high',
  'skill-audit-miss',
  'plan-review-unconverged',
  'spec-review-unconverged',
  'ui-spec-review-unconverged',
  'code-review-unconverged',
  'redundant-task-work',
  'auto-complex-override',
  'boundary-pattern-unmatched',
  'checkpoint-force-released',
  'build-test-bypassed',
  'boundary-scan-bypassed',
  'checkpoint-reset-while-armed',
  'gate-change-unreviewed',
]);
export type AnomalyType = z.infer<typeof AnomalyTypeZ>;

export const AnomalySeverityZ = z.enum(['info', 'warn', 'error']);
export type AnomalySeverity = z.infer<typeof AnomalySeverityZ>;

export const AnomalyEventZ = z.object({
  type: AnomalyTypeZ,
  severity: AnomalySeverityZ,
  /** One-line human-readable description. */
  message: z.string(),
  /** Type-specific free-form payload. */
  context: z.record(z.string(), z.unknown()),
  /**
   * Wall-clock when the event was constructed. ISO8601 with offset
   * (e.g., `"2026-05-14T22:30:00.000Z"`). Emitters stamp via
   * `new Date().toISOString()`. Phase 17.3.
   */
  ts: z.string().datetime({ offset: true }),
});
export type AnomalyEvent = z.infer<typeof AnomalyEventZ>;
