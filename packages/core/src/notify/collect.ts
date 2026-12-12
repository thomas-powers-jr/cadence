import type {
  AnomalyEvent,
  DeepVerdict,
  Draft,
} from '@thomas-powers-jr/cadence-types';
import type { ProgressFile } from '../status.js';
import type { InteractiveVerdict } from '../verify/interactive.js';
import { runBoundaryCheck } from '../checks/boundary.js';
import { parseAcRefs } from '../parse/ac-refs.js';
import { displayCommand } from '../verify/test-runner.js';

export interface CollectAnomaliesContext {
  draft: Draft;
  progress: ProgressFile;
  /** True iff the `test-coverage` gate reported a bypass (`--allow-missing-coverage`,
   *  or, phase 346, bare `--force` over real assertion-mode gaps). */
  coverageBypassed: boolean;
  /**
   * Phase 346 (346-01, T5): the flag that fired for that coverage bypass. When
   * present, the coverage-bypassed event names it in its message and carries
   * it as `context.flag`, which settle maps onto the test-coverage gate
   * bypass. When absent the event is exactly the pre-346 one (message names
   * `--allow-missing-coverage`, empty context).
   */
  coverageBypassFlag?: '--allow-missing-coverage' | '--force';
  /** True iff `--force` was set on settle. */
  force: boolean;
  /**
   * Phase 187: true iff `--allow-auto-complex` was used AND `gateSet.softCap`
   * was true (auto profile x complex tier, DESIGN.md §4 M2). Records the
   * override into `gateBypasses` instead of leaving it as a stderr-only notice.
   */
  autoComplexOverride?: boolean;
  /** Per-AC deep verifier verdicts (Phase 15), if --deep / deep-verify gate ran. */
  deepVerify?: Record<string, DeepVerdict> | undefined;
  /** Per-AC interactive verdicts (Phase 16), if --interactive / interactive-verdict gate ran. */
  interactiveVerify?: Record<string, InteractiveVerdict> | undefined;
  /** Populated when the deep verifier transport itself failed (network/parse/etc). */
  verifierFailure?: { message: string; provider?: string } | undefined;
  /**
   * Phase 47 — repo root, forwarded to the boundary check so absolute
   * `touchedFiles` (recorded by the PreToolUse hook) are relativized before
   * comparison against the DRAFT's relative `files:` declarations. Optional:
   * when omitted, the boundary check falls back to exact-string matching.
   */
  root?: string | undefined;
  /**
   * Phase 336 (D-CE, `dec-20261022-002`): present iff settle found a
   * checkpoint Stop-gate ceiling force-release (`lastForcedAt` in
   * `.cadence/checkpoint/state.json`) at or after the active draft's
   * `openDrafts[].since`. The read and the comparison happen in settle; this
   * function only turns the already-decided fact into one event, so it stays
   * pure. Omit the key when there is no such fact.
   */
  checkpointForceRelease?: { lastForcedAt: string };
  /**
   * Phase 368 (368-01): present iff settle found a checkpoint reset while
   * armed (the sticky `lastResetArmedAt` in `.cadence/checkpoint/state.json`)
   * at or after the active draft's `openDrafts[].since` — a session reset
   * while the gate was still owed a handoff. Decided in settle, like
   * `checkpointForceRelease`; omit the key when there is no such fact.
   */
  checkpointResetWhileArmed?: { lastResetArmedAt: string };
  /**
   * Phase 371 (371-01, T3): the draft's task files that match
   * `verification.gateChangingPaths` and the review gaps in this settle's
   * `gates[]` (`gateChangeReviewGaps`). Both are decided in settle; one
   * warn-severity `gate-change-unreviewed` event fires only when both lists
   * are non-empty. Omit the key when either is empty.
   */
  gateChangeUnreviewed?: {
    readonly files: readonly string[];
    readonly gaps: readonly string[];
  };
  /**
   * Phase 346 (346-01): present iff the build-test-must-pass gate let a
   * failing test suite through (its `flags.buildTestBypass`) — `flag` is the
   * flag that fired, `command`/`exitCode` the failing run, `outputTail` its
   * captured output tail when there was one. Turned into one error-severity
   * `build-test-bypassed` event that never carries the tail, in its message
   * or its context, because events reach notifier transports (a webhook POSTs
   * them whole) and test output can hold secrets. Settle maps the event to a
   * `build-test-must-pass` gate bypass whose `detail` counts the tail lines
   * the notice showed, never the tail itself (dec-20261113-002). Omit the key
   * when there was no such bypass.
   */
  buildTestBypass?: {
    flag: '--allow-failing-build' | '--force';
    command: string;
    exitCode: number;
    outputTail?: string;
  };
  /**
   * Phase 352 (352-01, T2): present iff the boundary-scan gate let something
   * through (its `flags.boundaryScanBypass`) — `flag` is the flag that fired,
   * `causes` the bypassed causes in the order `merge-base`, `offenders`, and
   * `offenders` the repo-relative offending paths. Turned into one
   * error-severity `boundary-scan-bypassed` event per cause, which settle
   * maps to one `boundary-scan` gate bypass each. Omit the key when there was
   * no such bypass.
   */
  boundaryScanBypass?: {
    readonly flag: '--allow-boundary-scan-failure' | '--force';
    readonly causes: readonly ('merge-base' | 'offenders')[];
    readonly offenders: readonly string[];
  };
  /**
   * Phase 352 (352-01, T2): the configured `phaseGuard.integrationRef` the
   * boundary-scan merge-base is computed against, carried in the
   * `boundary-scan-bypassed` event context. Defaults to `main` when omitted.
   */
  integrationRef?: string;
}

export interface CollectAnomaliesOptions {
  /** Test seam: stand in for `() => new Date()`. Production callers omit it. */
  now?: () => Date;
}

/**
 * Walks settle context and emits typed anomaly events for the auto / standard
 * profile. Pure — no I/O. Each event is stamped with `ts` from `opts.now`
 * (defaults to wall-clock).
 */
export function collectAnomalies(
  ctx: CollectAnomaliesContext,
  opts: CollectAnomaliesOptions = {},
): AnomalyEvent[] {
  const events: AnomalyEvent[] = [];
  const nowFn = opts.now ?? (() => new Date());
  const stamp = () => nowFn().toISOString();

  // ac-blocked / ac-needs-context — one event per task in the affected state.
  for (const task of ctx.draft.tasks) {
    const status = ctx.progress.tasks[task.id]?.status;
    const acs = parseAcRefs(task.done);
    if (status === 'BLOCKED') {
      events.push({
        type: 'ac-blocked',
        severity: 'warn',
        message: `${task.id} BLOCKED (${acs.length > 0 ? acs.join(', ') : 'no ACs linked'})`,
        context: { taskId: task.id, taskName: task.name, acs },
        ts: stamp(),
      });
    } else if (status === 'NEEDS_CONTEXT') {
      events.push({
        type: 'ac-needs-context',
        severity: 'warn',
        message: `${task.id} NEEDS_CONTEXT (${acs.length > 0 ? acs.join(', ') : 'no ACs linked'})`,
        context: {
          taskId: task.id,
          taskName: task.name,
          acs,
          notes: ctx.progress.tasks[task.id]?.notes ?? '',
        },
        ts: stamp(),
      });
    }
  }

  // coverage-bypassed — single event when bypass flag flipped a gate that was active.
  if (ctx.coverageBypassed) {
    const flag = ctx.coverageBypassFlag;
    events.push({
      type: 'coverage-bypassed',
      severity: 'warn',
      message: `test-coverage gate bypassed via ${flag ?? '--allow-missing-coverage'}`,
      context: flag !== undefined ? { flag } : {},
      ts: stamp(),
    });
  }

  // build-test-bypassed — single error event when build-test-must-pass let a
  // failing suite through (phase 346). The tail stays out of the event.
  if (ctx.buildTestBypass) {
    const { flag, exitCode } = ctx.buildTestBypass;
    // Program only, again here (idempotent): events reach notifier transports,
    // so no argument of the command rides in one, whoever built the context
    // (dec-20261116-001).
    const command = displayCommand(ctx.buildTestBypass.command);
    events.push({
      type: 'build-test-bypassed',
      severity: 'error',
      message: `build-test-must-pass gate bypassed via ${flag}: ${command} exited ${exitCode}`,
      context: { flag, command, exitCode },
      ts: stamp(),
    });
  }

  // boundary-scan-bypassed — one error event per bypassed cause when an
  // unsealed boundary-scan gate let something through (phase 352). Distinct
  // from the warn-severity files-outside-boundary events below, which stay.
  if (ctx.boundaryScanBypass) {
    const { flag, causes, offenders } = ctx.boundaryScanBypass;
    const integrationRef = ctx.integrationRef ?? 'main';
    for (const cause of causes) {
      const files = cause === 'offenders' ? [...offenders] : [];
      events.push({
        type: 'boundary-scan-bypassed',
        severity: 'error',
        message:
          cause === 'offenders'
            ? `boundary-scan gate bypassed via ${flag}: ${files.length} file(s) outside the declared boundary let through`
            : `boundary-scan gate bypassed via ${flag}: merge-base of origin/${integrationRef} and HEAD not computed; committed files not scanned`,
        context: { flag, cause, files, integrationRef },
        ts: stamp(),
      });
    }
  }

  // auto-complex-override — single event when --allow-auto-complex bypassed
  // the auto x complex soft cap (DESIGN.md §4 M2).
  if (ctx.autoComplexOverride) {
    events.push({
      type: 'auto-complex-override',
      severity: 'warn',
      message: 'auto × complex soft cap bypassed via --allow-auto-complex (DESIGN.md §4 M2)',
      context: {},
      ts: stamp(),
    });
  }

  // checkpoint-force-released — single error event when the checkpoint
  // Stop-gate released a session at its ceiling during this draft (phase 336,
  // D-CE). Mapped by settle to a `checkpoint-stop` gate bypass, so phase 283's
  // cap holds the grade at 'mixed'.
  if (ctx.checkpointForceRelease) {
    const { lastForcedAt } = ctx.checkpointForceRelease;
    events.push({
      type: 'checkpoint-force-released',
      severity: 'error',
      message: `checkpoint stop-gate force-released a session at its block ceiling during this draft (lastForcedAt ${lastForcedAt}), without a validated handoff`,
      context: { lastForcedAt },
      ts: stamp(),
    });
  }

  // checkpoint-reset-while-armed — single error event when a session reset
  // (startup, clear or compact) walked the checkpoint out of armed during this
  // draft, so no handoff passed the gate (phase 368). Mapped by settle to a
  // `checkpoint-stop` / `session-reset` gate bypass.
  if (ctx.checkpointResetWhileArmed) {
    const { lastResetArmedAt } = ctx.checkpointResetWhileArmed;
    events.push({
      type: 'checkpoint-reset-while-armed',
      severity: 'error',
      message: `a session reset while the checkpoint was armed during this draft (lastResetArmedAt ${lastResetArmedAt}), so no handoff passed the checkpoint gate`,
      context: { lastResetArmedAt },
      ts: stamp(),
    });
  }

  // gate-change-unreviewed — single warn event when a draft touching
  // gate-changing paths settles without a real code-review or deep-verify
  // (phase 371, dec-20261203-001). Mapped by settle to a
  // `gate-change-review` / `unreviewed` gate bypass; warn, so no cap.
  if (
    ctx.gateChangeUnreviewed &&
    ctx.gateChangeUnreviewed.files.length > 0 &&
    ctx.gateChangeUnreviewed.gaps.length > 0
  ) {
    const files = [...ctx.gateChangeUnreviewed.files];
    const gaps = [...ctx.gateChangeUnreviewed.gaps];
    events.push({
      type: 'gate-change-unreviewed',
      severity: 'warn',
      message: `gate-changing files (${files.join(', ')}) settled without a real review: ${gaps.join('; ')}`,
      context: { files, gaps },
      ts: stamp(),
    });
  }

  // files-outside-boundary — one event per touched file that is not in any
  // task's declared `files:` list. Detection shared with the PreToolEdit hook
  // via checks/boundary (Phase 43.1); the deduped Set keeps settle's behavior.
  const touched = new Set<string>();
  for (const entry of Object.values(ctx.progress.tasks)) {
    for (const f of entry.touchedFiles ?? []) touched.add(f);
  }
  events.push(
    ...runBoundaryCheck({
      declaredFiles: ctx.draft.tasks.flatMap((t) => t.files),
      touchedFiles: touched,
      stamp,
      ...(ctx.root !== undefined ? { root: ctx.root } : {}),
    }),
  );

  // verifier-failure — emitted when the deep verifier transport itself blew up.
  if (ctx.verifierFailure) {
    events.push({
      type: 'verifier-failure',
      severity: 'error',
      message: `deep verifier failed: ${ctx.verifierFailure.message}`,
      context: {
        message: ctx.verifierFailure.message,
        ...(ctx.verifierFailure.provider ? { provider: ctx.verifierFailure.provider } : {}),
      },
      ts: stamp(),
    });
  }

  // force-used — emitted when --force was set AND something it would have
  // bypassed actually failed (structural, deep, or interactive).
  if (ctx.force) {
    const failedAcs: string[] = [];
    const reasons: string[] = [];

    // structural: any AC whose linked tasks include BLOCKED/NEEDS_CONTEXT, or
    // that has no linked tasks at all.
    for (const ac of ctx.draft.acceptanceCriteria) {
      const linked = ctx.draft.tasks.filter((t) =>
        parseAcRefs(t.done).includes(ac.id),
      );
      if (linked.length === 0) {
        failedAcs.push(ac.id);
        continue;
      }
      const linkedStatuses = linked.map(
        (t) => ctx.progress.tasks[t.id]?.status ?? 'PENDING',
      );
      if (
        linkedStatuses.some((s) => s === 'BLOCKED' || s === 'NEEDS_CONTEXT')
      ) {
        failedAcs.push(ac.id);
      }
    }
    if (failedAcs.length > 0) reasons.push(`structural: ${failedAcs.join(', ')}`);

    if (ctx.deepVerify) {
      // Phase 274 (T4): a classifier-marked-`unobservable` verdict is always
      // recorded with `pass: false` (deep-verify.ts's conservative override,
      // Phase 274 T3) so it never accidentally reads as a pass — but that
      // means this bucket must explicitly exclude `unobservable: true`
      // entries too, or the honesty report would mislabel a structurally
      // unobservable AC as a real failure whenever `--force` is used for
      // some unrelated reason. Deliberately does NOT exclude entries from
      // the `--allow-verifier-failure` catch branch in deep-verify.ts (those
      // never carry `unobservable: true` in the first place) — a transport
      // failure means nothing was actually checked for ANY AC, which is not
      // evidence about any AC's observability; still reporting all of them
      // here, alongside the separate `verifier-failure` event, is the
      // correct honest signal.
      const failed = Object.entries(ctx.deepVerify)
        .filter(([, v]) => v.pass === false && v.unobservable !== true)
        .map(([id]) => id);
      if (failed.length > 0) reasons.push(`deep: ${failed.join(', ')}`);
    }
    if (ctx.interactiveVerify) {
      const failed = Object.entries(ctx.interactiveVerify)
        .filter(([, v]) => v.verdict === 'fail')
        .map(([id]) => id);
      if (failed.length > 0) reasons.push(`interactive: ${failed.join(', ')}`);
    }
    if (reasons.length > 0) {
      events.push({
        type: 'force-used',
        severity: 'error',
        message: `settle --force bypassed failing verdicts (${reasons.join('; ')})`,
        context: { reasons },
        ts: stamp(),
      });
    }
  }

  return events;
}
