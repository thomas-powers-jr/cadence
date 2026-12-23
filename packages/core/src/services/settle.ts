import { isAbsolute, join, relative, resolve } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import type {
  AnomalyEvent,
  AssuranceRecord,
  CadenceConfig,
  CadenceState,
  Draft,
  GateBypass,
  GateProvenance,
  Summary,
} from '@thomas-powers-jr/cadence-types';
import { TaskStatusZ, defaultConfig } from '@thomas-powers-jr/cadence-types';
import { nextAction } from '../progress.js';
import { phaseNumber } from '../phases/collision.js';
import { missingRoadmapEntries, type RoadmapEntryFile } from '../roadmap/phase-entry.js';
import { assertSafePhaseSlug } from '../phases/id.js';
import { assertNoPhaseCollision } from '../phases/guard.js';
import { parseDraftMd } from '../parse/draft-parser.js';
import { draftContentHash } from '../parse/draft-content-hash.js';
import { renderSummaryMd } from '../parse/summary-writer.js';
import { computeSummaryContentHash } from './summary-hash.js';
import { buildRetroDigest, writeRetroArtifacts, runRetroOffer } from './retro.js';
import { SimpleStateBackend } from '../state/simple.js';
import { atomicWriteJSON, atomicWriteText } from '../state/atomic-write.js';
import { LoopViolationError } from '../errors.js';
import { deriveAcResults, PASS_STATUSES, type DerivedAcResult, type ProgressFile } from '../status.js';
import { loadConfig } from '../config/loader.js';
import { effectiveGateSet } from '../gates/engine.js';
import { tailLines } from '../gates/build-test-must-pass.js';
import { resolveInteractivity } from '../gates/interactivity.js';
import { selectVerifier } from '../verify/factory.js';
import { scanTestCoverage } from '../verify/coverage.js';
import { runTestCommand } from '../verify/test-runner.js';
import {
  resolveEffectiveProvider,
  MOCK_FALLBACK_BANNER,
  buildForeignBinaryBanner,
  type VerifierProvider,
} from '../verify/verifier-factory.js';
import type { VerifyTestRef } from '../contracts/index.js';
import { runSettleGates } from '../gates/registry.js';
import { coverageBypassFlag } from '../gates/coverage.js';
import { deriveAcEvidence, checkEvidenceFloor, isUnobservableAc } from '../gates/ac-evidence.js';
import { classifyAcObservability } from '../verify/criteria-observability.js';
import {
  deriveAssuranceRecord,
  type AssuranceAcResult,
  type AssuranceBypassInput,
} from '../gates/assurance-record.js';
import { effectiveEvidenceFloor, evidenceFloorRefusalReason } from '../gates/engine.js';
import { runSkillAuditCheck, sliceInvokedSkills, sliceKey } from '../checks/skill-audit.js';
import { readSliceStamps, toSliceStamps, type SliceStamps } from '../state/skill-stamps.js';
import { checkUnresolvablePacks } from '../checks/pack-resolution.js';
// Phase 291 (Slice 2, T2) introduced this as the ONE deliberate
// services/ -> packs/ import. Phase 292 (Slice 3, T2) widened that bar to
// exactly FOUR asserted services/ consumers — `settle.ts`,
// `draft-approve.ts`, `draft-check.ts`, `build-task.ts` — because
// `effectiveGateSet` now takes a required `resolvedPacks` argument and every
// services/ call site needs a real one. The set is still closed and asserted:
// see `packages/core/tests/gates/engine.test.ts`'s structural test
// (291-01/AC-3, extended by 292-01/AC-1). Do not add a FIFTH `packs/` import
// in `services/` without extending that test's expected list deliberately.
import { resolvePacks, type ResolvedPack } from '../packs/resolve.js';
import {
  addRecommendation,
  runAdvanceConvertedToSettlePendingForPhase,
  runRecommendationPromotion,
} from '../intelligence/store/recommendations.js';
import { readRecommendationLedger } from '../intelligence/store/io.js';
import {
  deriveRoutingCandidates,
  type RoutingSettlePointer,
} from '../intelligence/finding-routing.js';
import {
  type SettleContext,
  type EmitPort,
  type ProgressJson,
  type AcResult,
  type SettleAccumulator,
} from '../gates/types.js';
import type { PerTaskVerifyRecord } from '../build/record.js';
import { createDefaultPrompter } from '../verify/prompter.js';
import { createSettleDiffProvider } from './settle-diff.js';
import { selectNotifier } from '../notify/factory.js';
import type { Notifier } from '../notify/notifier.js';
import { collectAnomalies } from '../notify/collect.js';
import { gateChangeReviewGaps, matchGateChangingFiles } from '../coherence/gate-change.js';
import { emitLoopViolation } from '../notify/loop-violation.js';
import { selectCodeReviewVerifier } from '../verify/code-review-factory.js';
import { emitCodeReviewHigh, emitCodeReviewUnconverged } from '../notify/code-review.js';
import { emitSkillAuditMiss } from '../notify/skill-audit.js';
import { selectSecurityAuditVerifier } from '../verify/security-audit-factory.js';
import { formatCommandError } from './format-command-error.js';
import type { CommandIO, CommandResult } from './io.js';
import type { IncompleteAc, RefusalCause } from '../gates/refusal-cause.js';
import { renderRefusalMessages, type AcNames } from '../render/refusal-messages.js';
import { hasRealReviewer, renderSettledMessages, type SettledFacts } from '../render/settled-messages.js';
import { isInteractiveRequested } from '../gates/interactive.js';
import { renderSettleDryRunReport, type DryRunRefusal } from './settle-dry-run-report.js';

/**
 * Phase 362 (362-01, T2): the SUMMARY's `skillAudit`, built explicitly so the
 * per-machine `lastInvokedAt` stamps never reach a SUMMARY (`SummaryZ` would
 * strip them and `cadence summary verify` would then report the file as
 * tampered) and `invoked` is the slice's list, the one the audit checked.
 */
function summarySkillAudit(state: CadenceState, stamps: SliceStamps): Summary['skillAudit'] {
  return {
    required: state.skillAudit.required,
    invoked: sliceInvokedSkills(state, stamps),
    ...(state.skillAudit.provenance !== undefined ? { provenance: state.skillAudit.provenance } : {}),
  };
}

/**
 * Phase 394 (394-01): a refusal inside settle. `causes` is required, so a new
 * refusal site without one is a compile error. A dry run reports only `at` and
 * `reason` (`renderSettleDryRunReport` copies those two).
 */
interface SettleRefusal extends DryRunRefusal {
  readonly causes: readonly RefusalCause[];
}

export interface SettleArgs {
  ac?: string[];
  acPass?: string[];
  passAll?: boolean;
  auto?: boolean;
  force?: boolean;
  allowMissingCoverage?: boolean;
  deep?: boolean;
  allowAutoComplex?: boolean;
  allowStaleDraft?: boolean;
  allowOpenTasks?: boolean;
  allowFailingBuild?: boolean;
  allowVerifierFailure?: boolean;
  allowCodeReviewFailure?: boolean;
  allowSecurityAuditFailure?: boolean;
  allowSkillAuditMiss?: boolean;
  /** Phase 156: do not refuse on a boundary-scan violation; record the
   *  offenders into SUMMARY and settle anyway. */
  allowBoundaryScanFailure?: boolean;
  /** Phase 291 (Slice 2): do not refuse when an enabled pack fails to resolve;
   *  record the bypass into SUMMARY.gateBypasses and settle anyway. */
  allowUnresolvablePack?: boolean;
  /** Phase 83: bypass the worktree phase-collision backstop. */
  allowPhaseCollision?: boolean;
  interactive?: boolean;
  /** Phase 73: override config.verifier.provider for the deep-verify gate
   *  (precedence flag > config > default mock). */
  verifier?: VerifierProvider;
  /** Phase 148: when set, any `converted` recommendation targeting the
   *  settling phase is promoted straight to `shipped` (with this text as
   *  `shippedRef`) instead of the default `settle-pending` advance. */
  shipRef?: string;
  /** Phase 214 (T4): per-AC evidence-floor bypass, `AC-id:reason` pairs
   *  (repeatable). Exempts exactly the named AC from the `gates.evidenceFloor`
   *  refusal — never a blanket "skip the floor for everything" flag. A
   *  non-empty reason is required for every entry. */
  evidenceFloorBypass?: string[];
  /** Phase 247 (T2): injectable clock for `completedAt`, mirroring
   *  `verify/converge.ts`'s `now?: () => string` seam — lets a test inject a
   *  fixed timestamp instead of depending on real wall-clock spacing.
   *  Defaults to `() => new Date().toISOString()` when absent. Used for
   *  `completedAt` on BOTH the success path (`finalizeAndCloseSettle`) and
   *  the refused-settle path (`writeRefusedSettleSummary`) — the two stay
   *  symmetric so a later phase (T3) can build N-sibling-SUMMARY support on
   *  top of a clock seam that already covers both call sites. */
  now?: () => string;
  /** Phase 347 (347-01, T2): run what `settle run` would run — the same
   *  preconditions, gate set, gates, verifier calls and post-gate checks —
   *  and stop before the finalize step. Cadence writes nothing, notifies
   *  nothing and spends no convergence attempt; the decision is printed as a
   *  report on stdout and returned in `CommandResult.data` (exit 0 would pass,
   *  1 would refuse, 2 for `interactive`/`shipRef` with it). */
  dryRun?: boolean;
}

function parseAcArg(arg: string): AcResult {
  const eqIdx = arg.indexOf('=');
  if (eqIdx === -1) throw new Error(`bad --ac syntax: ${arg}`);
  const id = arg.slice(0, eqIdx);
  const rest = arg.slice(eqIdx + 1);
  const colonIdx = rest.indexOf(':');
  const verdict = colonIdx === -1 ? rest : rest.slice(0, colonIdx);
  const note = colonIdx === -1 ? undefined : rest.slice(colonIdx + 1).trim();
  return { id, pass: verdict === 'pass', ...(note ? { note } : {}) };
}

/**
 * Phase 214 (T4): parse one `--evidence-floor-bypass AC-id:reason` entry.
 * Mirrors `parseAcArg`'s plain-`Error`-on-malformed-input style (caught by
 * `settleService`'s outer try/catch and formatted via `formatCommandError`,
 * same as every other hand-parsed settle option). A non-empty reason is
 * required — `AC-1:` or `AC-1` alone are both refused — so a bypass can
 * never be recorded without an auditable justification.
 */
function parseEvidenceFloorBypassArg(arg: string): { id: string; reason: string } {
  const colonIdx = arg.indexOf(':');
  if (colonIdx === -1) {
    throw new Error(`bad --evidence-floor-bypass syntax (expected AC-id:reason): ${arg}`);
  }
  const id = arg.slice(0, colonIdx).trim();
  const reason = arg.slice(colonIdx + 1).trim();
  if (id.length === 0 || reason.length === 0) {
    throw new Error(
      `bad --evidence-floor-bypass syntax: both AC-id and a non-empty reason are required: ${arg}`,
    );
  }
  return { id, reason };
}

function mergePassShorthands(draftAcIds: string[], explicit: AcResult[], opts: SettleArgs): AcResult[] {
  const explicitIds = new Set(explicit.map((a) => a.id));
  const shorthand: AcResult[] = [];
  for (const id of opts.acPass ?? []) {
    if (!explicitIds.has(id)) shorthand.push({ id, pass: true });
  }
  if (opts.passAll) {
    const seen = new Set([...explicitIds, ...shorthand.map((a) => a.id)]);
    for (const id of draftAcIds) {
      if (!seen.has(id)) shorthand.push({ id, pass: true });
    }
  }
  return [...explicit, ...shorthand];
}

function anomalyToGateBypass(event: AnomalyEvent): GateBypass | null {
  if (event.severity === 'info') return null;
  if (event.type === 'coverage-bypassed') {
    // Phase 346 (346-01, T5): the flag that fired rides in context.flag
    // (collect.ts); an event without it is a pre-346 --allow-missing-coverage one.
    const flag = event.context.flag === '--force' ? '--force' : '--allow-missing-coverage';
    return {
      gate: 'test-coverage',
      flag,
      reason: event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'force-used') {
    return {
      gate: 'settle',
      flag: '--force',
      reason: event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'verifier-failure') {
    return {
      gate: 'deep-verify',
      flag: '--allow-verifier-failure',
      reason: event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'auto-complex-override') {
    return {
      gate: 'soft-cap',
      flag: '--allow-auto-complex',
      reason: event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'build-test-bypassed') {
    // Phase 346 (346-01): the flag, command and exit code come from the
    // event's context (collectAnomalies sets all three). The output tail is
    // never in the event; runAnomalyAndSkillAuditChecks attaches it as
    // `detail` from the gate's own facts.
    const { flag, command, exitCode } = event.context;
    return {
      gate: 'build-test-must-pass',
      flag: typeof flag === 'string' ? flag : '<unknown flag>',
      reason:
        typeof command === 'string' && typeof exitCode === 'number'
          ? `${command} exited ${exitCode}`
          : event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'boundary-scan-bypassed') {
    // Phase 352 (352-01, T2): one entry per bypassed cause; flag, cause,
    // files and integrationRef come from the event's context (collectAnomalies
    // sets all four). Missing or wrong-typed context falls back to the
    // event's own message, as the build-test-bypassed case does.
    const { flag, cause, files, integrationRef } = event.context;
    const fileList =
      Array.isArray(files) && files.every((f): f is string => typeof f === 'string') ? files : undefined;
    let reason = event.message;
    if (cause === 'offenders' && fileList !== undefined) {
      reason = `${fileList.length} file(s) outside the declared boundary: ${fileList.join(', ')}`;
    } else if (cause === 'merge-base' && typeof integrationRef === 'string') {
      reason = `the merge-base of origin/${integrationRef} and HEAD could not be computed; committed files were not scanned`;
    }
    return {
      gate: 'boundary-scan',
      flag: typeof flag === 'string' ? flag : '<unknown flag>',
      reason,
      severity: event.severity,
    };
  }
  if (event.type === 'checkpoint-force-released') {
    // Phase 336 (D-CE, `dec-20261022-002`): not a CLI flag — the checkpoint
    // Stop-gate's own ceiling release, recorded under its pseudo-gate name
    // (`GateBypassZ.gate` is a loose string for exactly this).
    return {
      gate: 'checkpoint-stop',
      flag: 'ceiling-release',
      reason: event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'checkpoint-reset-while-armed') {
    // Phase 368: a SessionStart reset out of armed, under the same pseudo-gate.
    return {
      gate: 'checkpoint-stop',
      flag: 'session-reset',
      reason: event.message,
      severity: event.severity,
    };
  }
  if (event.type === 'gate-change-unreviewed') {
    // Phase 371 (dec-20261203-001): not a CLI flag — a gate-changing draft
    // settled without a real code-review or deep-verify, recorded under its
    // pseudo-gate name. Warn severity, so no assurance cap. The files and the
    // gaps come from the event's context (collectAnomalies sets both); the
    // reason stays one line, as the stderr bypass line prints it verbatim.
    const { files, gaps } = event.context;
    const isStrings = (v: unknown): v is string[] =>
      Array.isArray(v) && v.every((x): x is string => typeof x === 'string');
    const reason =
      isStrings(files) && isStrings(gaps)
        ? `gate-changing files ${files.join(', ')} settled without a real review: ${gaps.join('; ')}`
        : event.message;
    return {
      gate: 'gate-change-review',
      flag: 'unreviewed',
      reason: reason.replace(/\s*[\r\n]+\s*/g, ' '),
      severity: event.severity,
    };
  }
  return null;
}

/**
 * Strict ISO-8601 date-time with an explicit `Z` or `±HH:MM` offset — the
 * shape `new Date().toISOString()` (and the checkpoint store) writes.
 * Writer contract: the checkpoint store writes `lastForcedAt` via
 * `toISOString()` and validates it with a verbatim copy of this regex
 * (`packages/checkpoint/src/state.ts`), so the store and settle agree on
 * which records count.
 */
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Phase 368 (Codex review): `Date.parse` rolls an impossible calendar date
 * over (`2026-02-31` becomes March 3) and accepts hour 24, so the regex and a
 * finite parse are not enough. The written fields must name a real instant.
 * The checkpoint store keeps a verbatim copy (`packages/checkpoint/src/state.ts`).
 */
function isCalendarTimestamp(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(value);
  if (m === null) return false;
  const [year, month, day, hour, minute, second] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (month < 1 || month > 12 || day < 1) return false;
  // Explicit Gregorian month lengths: Date.UTC maps years 0-99 to 1900-1999.
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  if (day > monthDays) return false;
  return hour <= 23 && minute <= 59 && second <= 59;
}

/**
 * Phase 336 (D-CE, `dec-20261022-002`): best-effort read of the checkpoint
 * store's sticky `lastForcedAt` from `<root>/.cadence/checkpoint/state.json`,
 * by path — core never imports the checkpoint package. Never throws: an
 * absent or unreadable file, invalid JSON, a non-object, or a `lastForcedAt`
 * that is missing, not a string, or not an ISO date-time all yield `null`
 * ("no information"), exactly like every other observation helper here.
 *
 * Phase 368: the same rule applies to the store's sticky `lastResetArmedAt`
 * (stamped when a SessionStart reset walked the checkpoint out of `armed`).
 * Both stamps come from ONE read and parse of the store.
 */
interface CheckpointStamps {
  lastForcedAt: string | null;
  lastResetArmedAt: string | null;
}

function checkpointStamp(record: Record<string, unknown>, key: keyof CheckpointStamps): string | null {
  const value = record[key];
  if (typeof value !== 'string' || !ISO_DATETIME_RE.test(value) || !isCalendarTimestamp(value)) return null;
  if (Number.isNaN(Date.parse(value))) return null;
  return value;
}

async function readCheckpointStamps(root: string): Promise<CheckpointStamps> {
  try {
    const raw = await readFile(join(root, '.cadence', 'checkpoint', 'state.json'), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { lastForcedAt: null, lastResetArmedAt: null };
    }
    const record = parsed as Record<string, unknown>;
    return {
      lastForcedAt: checkpointStamp(record, 'lastForcedAt'),
      lastResetArmedAt: checkpointStamp(record, 'lastResetArmedAt'),
    };
  } catch {
    return { lastForcedAt: null, lastResetArmedAt: null };
  }
}

/**
 * Phase 336 (D-CE): outcome of {@link checkpointForceReleaseFact}.
 * - `none`: no valid record, or a record from before the draft opened —
 *   nothing to say (AC-16 paths stay silent).
 * - `forced`: the record is at or after the draft's open time — a fact.
 * - `uncomparable`: a valid record exists but the active draft has no
 *   parseable `openDrafts[].since` to compare it against — not a fact, but
 *   never dropped silently (the caller prints one stderr notice).
 */
type CheckpointForceReleaseOutcome =
  | { kind: 'none' }
  | { kind: 'forced'; lastForcedAt: string }
  | { kind: 'uncomparable'; lastForcedAt: string };

/**
 * Phase 336 (D-CE): pure decision — a force-release counts against this
 * draft iff `lastForcedAt` is at or after the active draft's
 * `openDrafts[].since`, compared as parsed instants (not strings, so mixed
 * offsets order correctly). A valid record with no `since` entry, or an
 * unparseable one, is `uncomparable`.
 */
function checkpointForceReleaseFact(
  lastForcedAt: string | null,
  since: string | undefined,
): CheckpointForceReleaseOutcome {
  if (lastForcedAt === null) return { kind: 'none' };
  const forcedMs = Date.parse(lastForcedAt);
  if (Number.isNaN(forcedMs)) return { kind: 'none' };
  const sinceMs = since === undefined ? Number.NaN : Date.parse(since);
  if (Number.isNaN(sinceMs)) return { kind: 'uncomparable', lastForcedAt };
  return forcedMs >= sinceMs ? { kind: 'forced', lastForcedAt } : { kind: 'none' };
}

export function gateBypassesFromAnomalies(events: AnomalyEvent[]): GateBypass[] {
  return events.flatMap((event) => {
    const bypass = anomalyToGateBypass(event);
    return bypass ? [bypass] : [];
  });
}

/**
 * Phase 394 (394-01): the warnings a finished settle raised that no recorded
 * bypass stands for. When files outside the plan were waved through, the
 * `boundary-scan` bypass already tells of them.
 */
function countOtherWarnings(anomalies: AnomalyEvent[], outsideFilesBypassed: boolean): number {
  return anomalies.filter(
    (event) =>
      gateBypassesFromAnomalies([event]).length === 0 &&
      !(outsideFilesBypassed && event.type === 'files-outside-boundary'),
  ).length;
}

type WordingFacts = Pick<
  SettledFacts,
  'verdicts' | 'openTasks' | 'concernTasks' | 'reviewDiffProvided' | 'deepVerifyFailed' | 'otherWarnings'
>;

/**
 * Phase 394 (394-01): the facts for the plain wording that no SUMMARY field
 * holds. The coverage scan and the diff are the ones the gates used (both are
 * memoized on `ctx`); the diff is asked for only when a reviewer ran.
 */
async function gatherWordingFacts(
  ctx: SettleContext,
  acc: SettleAccumulator,
  gates: readonly GateProvenance[],
  acResults: readonly AcResult[],
  anomalies: AnomalyEvent[],
): Promise<WordingFacts> {
  const coverage = await ctx.coverage();
  const mode = ctx.config?.verification?.coverageMode ?? 'mention';
  return {
    // Evidence from the tests alone: a reviewer's pass would hide it, and does
    // not count when the reviewer was given no changes.
    verdicts: acResults.map((r) => {
      const evidence = deriveAcEvidence(r.id, coverage, mode, acc.buildTestRan !== false, undefined);
      return { ...r, ...(evidence !== undefined ? { evidence } : {}) };
    }),
    openTasks: ctx.draft.tasks
      .filter((t) => !PASS_STATUSES.some((s) => s === ctx.progress.tasks[t.id]?.status))
      .map((t) => t.id),
    concernTasks: ctx.draft.tasks
      .filter((t) => ctx.progress.tasks[t.id]?.status === 'DONE_WITH_CONCERNS')
      .map((t) => t.id),
    reviewDiffProvided: gates.some(hasRealReviewer) && ctx.diff().trim() !== '',
    deepVerifyFailed: acc.flags.verifierFailure !== undefined,
    otherWarnings: countOtherWarnings(
      anomalies,
      acc.flags.boundaryScanBypass?.causes.includes('offenders') === true,
    ),
  };
}

/**
 * Phase 170 (T4): `taskResults` derivation shared by both the normal settle
 * path and the refused-settle path — a BLOCKED-task falls back to 'BLOCKED'
 * for any task the PROGRESS file doesn't recognize as a valid TaskStatus.
 * Extracted so the refusal path can persist a SUMMARY with byte-identical
 * task-status logic instead of duplicating it.
 */
function buildTaskResults(
  draft: { tasks: { id: string }[] },
  progress: ProgressJson,
): Summary['taskResults'] {
  return draft.tasks.map((t) => {
    const row = progress.tasks[t.id];
    return {
      id: t.id,
      status: (TaskStatusZ.safeParse(row?.status).success
        ? (row!.status as Summary['taskResults'][number]['status'])
        : 'BLOCKED'),
      notes: row?.notes ?? '',
      // Phase 280 (280-01, T14): dispatch-contract provenance — spread
      // straight from PROGRESS.json when T8/T11/T12 populated it. Additive
      // only: absent on every pre-phase-280 record, so this never injects a
      // key (and thus never perturbs computeSummaryContentHash) for a
      // historical PROGRESS row that predates these fields.
      ...(row?.execution ? { execution: row.execution } : {}),
      ...(row?.isolation ? { isolation: row.isolation } : {}),
      ...(row?.modelClass ? { modelClass: row.modelClass } : {}),
    };
  });
}

/**
 * Concern 0 (phase 233 T3): derive the `assurance` field attached to
 * SUMMARY — a thin, independently-named wrapper around T2's pure
 * `deriveAssuranceRecord`, kept as its own step (matching the phase 228
 * "named step function" convention used throughout this file) rather than
 * inlined at each of the two SUMMARY-construction call sites below. Takes
 * only the gate provenance array and per-AC results already computed
 * earlier in the pipeline — no new I/O, no clock, no gate-name special-
 * casing. Purely reported: its result is attached to `summary.assurance`
 * strictly after each call site's PASS/REFUSE outcome is already decided,
 * and is never read back by any gate-outcome or refusal logic (AC-4).
 *
 * Phase 283 (283-01, T3): an optional third argument, `AssuranceBypassInput`
 * (same shape `deriveAssuranceRecord` itself now accepts — see that file's
 * doc comment for the D-S/D-R rules), is threaded straight through to it.
 * Only `finalizeAndCloseSettle` (the success path) supplies a populated one,
 * built from `gateBypasses`/`deepVerify` already in scope there.
 * `writeRefusedSettleSummary` (the refused path) keeps calling with two
 * arguments — it already passes `acResults: []`, so bypass/deepVerify data
 * would be a no-op there regardless (283-01 Boundaries).
 */
// deja:new pre-existing thin wrapper (phase 233 T3), being extended in place
// with the same optional third argument `deriveAssuranceRecord` (T2, phase
// 283) now takes — a pass-through, not a new utility; see the doc comment
// above.
function deriveSettleAssuranceRecord(
  gates: readonly GateProvenance[],
  acResults: readonly AssuranceAcResult[],
  bypassInput: AssuranceBypassInput = {},
): AssuranceRecord {
  return deriveAssuranceRecord(gates, acResults, bypassInput);
}

/**
 * Concern 1 (phase 228 T1): precondition + load. Reads state, refuses with a
 * `LoopViolationError` unless `loopPosition==='BUILD'` with an active
 * draft/phase, then parses the active phase, the DRAFT.md, and the
 * PROGRESS.json (defaulting to `{ draftId, tasks: {} }` when absent).
 * Verbatim extraction of the former `settleService` preamble — logic moved,
 * not rewritten.
 */
interface SettlePreconditionData {
  backend: SimpleStateBackend;
  state: CadenceState;
  activePhase: string;
  draftPath: string;
  draft: Draft;
  /** Phase 340: the exact DRAFT text `draft` was parsed from (the single
   *  read), carried so `draftContentHash()` hashes what was parsed. */
  draftRaw: string;
  progress: ProgressJson;
}

type SettlePreconditionResult =
  | { ok: true; data: SettlePreconditionData }
  | { ok: false; result: CommandResult; refusal: SettleRefusal };

async function loadSettlePreconditions(
  cwd: string,
  io: CommandIO,
  dryRunRecorder?: DryRunRecorder,
): Promise<SettlePreconditionResult> {
  const backend = new SimpleStateBackend(cwd);
  const state = await backend.readState();
  if (state.loopPosition !== 'BUILD' || !state.activeDraft || !state.activePhase) {
    const violation = new LoopViolationError(
      'settle run requires loopPosition=BUILD with an active draft',
      { expected: 'BUILD', actual: state.loopPosition },
    );
    const action = nextAction(state);
    io.err(`settle run failed: ${violation.message} Next: ${action.command}\n`);
    if (dryRunRecorder) {
      await recordLoopViolation(cwd, violation, 'settle.run', dryRunRecorder);
    } else {
      await emitLoopViolation(cwd, violation, 'settle.run');
    }
    return {
      ok: false,
      result: { exitCode: 1 },
      refusal: {
        at: 'loop-position',
        reason: `${violation.message} Next: ${action.command}`,
        causes: [{ kind: 'nothing-to-finish' }],
      },
    };
  }
  const activePhase = assertSafePhaseSlug(state.activePhase);
  const draftPath = join(cwd, '.cadence/phases', activePhase, `${state.activeDraft}-DRAFT.md`);
  const draftRaw = await readFile(draftPath, 'utf8');
  const draft = parseDraftMd(draftRaw);

  const progPath = join(cwd, '.cadence/phases', activePhase, `${state.activeDraft}-PROGRESS.json`);
  const progress: ProgressJson = existsSync(progPath)
    ? (JSON.parse(await readFile(progPath, 'utf8')) as ProgressJson)
    : { draftId: state.activeDraft, tasks: {} };

  return { ok: true, data: { backend, state, activePhase, draftPath, draft, draftRaw, progress } };
}

/**
 * Concern 2 (phase 228 T1): the Phase 83 worktree-collision backstop —
 * re-check the active phase number against sibling worktrees + upstream only
 * (the `local` source is self: the active phase dir lives in this worktree),
 * catching the rare scaffold-race. A `settleService` precondition, NOT a
 * gate-matrix gate. `--allow-phase-collision` bypasses. Returns the refusal
 * `CommandResult` on collision, else `null` to continue.
 */
async function checkPhaseCollisionBackstop(
  cwd: string,
  activePhase: string,
  cadenceConfig: CadenceConfig,
  opts: SettleArgs,
  io: CommandIO,
): Promise<{ result: CommandResult; refusal: SettleRefusal } | null> {
  const verdict = await assertNoPhaseCollision(cwd, phaseNumber(activePhase), {
    config: cadenceConfig ?? defaultConfig,
    excludeSources: ['local'],
    ...(opts.allowPhaseCollision !== undefined ? { allow: opts.allowPhaseCollision } : {}),
  });
  if (!verdict.ok) {
    io.err(verdict.message);
    return {
      result: { exitCode: 1 },
      refusal: { at: 'phase-collision', reason: verdict.message, causes: [{ kind: 'number-taken' }] },
    };
  }
  return null;
}

/**
 * Phase 244 (T1): pure detector for rec-20260729-001 — `cadence settle run`
 * silently writing a downgraded SUMMARY (`schemaVersion: 1`, no `assurance`
 * record) when the process actually executing it is a globally-installed
 * `cadence` binary that predates this repo's own build, rather than this
 * checkout's `packages/core/bin/cadence.cjs` (confirmed on phases 233/234).
 * The two binaries report an IDENTICAL `--version` string on an unreleased
 * branch (unbumped `package.json` matches whatever is currently published),
 * so version comparison cannot detect the mismatch — DO NOT key detection on
 * it. This checks instead whether the binary that is actually executing
 * lives inside this repo's own git worktree.
 *
 * Deliberately pure: takes already-resolved facts as plain string/boolean
 * arguments — no `process`/filesystem access inside the function itself, per
 * this repo's pure-core/impure-shell convention (CLAUDE.md) — so it is
 * directly unit-testable without fixtures. Both `runningBinaryRealpath` and
 * `repoToplevel` are expected CANONICAL (symlink-resolved), not merely
 * absolute — `isPathInside` below only normalizes via `path.resolve`, which
 * does not follow symlinks, so a symlinked `repoToplevel` passed in
 * unresolved can produce a false mismatch against an already-realpath'd
 * binary. `resolveForeignBinaryFacts` (the wired caller, T2) realpaths both.
 * `repoHasOwnCadenceBuild` (does `repoToplevel` have both
 * `packages/core/bin/cadence.cjs` and `.cadence/` at its root — i.e. is this
 * recognizably the CADENCE monorepo itself, not a consumer project) is the
 * caller's other responsibility before calling in.
 *
 * Reports a mismatch ONLY when BOTH are true: the running binary sits
 * outside `repoToplevel`, AND the repo is recognizably CADENCE's own
 * monorepo. An ordinary consumer repo settling via a globally-installed
 * `cadence` is never a mismatch — `repoHasOwnCadenceBuild` gates that off
 * (244-01's first acceptance criterion's false-positive-avoidance case). A
 * binary resolved from inside `repoToplevel` is never a mismatch either,
 * regardless of `repoHasOwnCadenceBuild` (the true-positive case only fires
 * on the conjunction, not on either condition alone).
 *
 * Wired into `resolveSettleGateSet` below (T2) via `resolveForeignBinaryFacts`.
 */
export function detectForeignCadenceBinary(
  runningBinaryRealpath: string,
  repoToplevel: string,
  repoHasOwnCadenceBuild: boolean,
): boolean {
  if (!repoHasOwnCadenceBuild) {
    return false;
  }
  return !isPathInside(runningBinaryRealpath, repoToplevel);
}

/**
 * True when `candidate` resolves to a path at or under `root`. Both inputs
 * are expected already-absolute AND canonical/symlink-resolved (a realpath
 * and a realpath'd repo toplevel, per this module's callers) — `resolve()`
 * here only normalizes a trailing-slash difference between two already-
 * canonical paths; it does not follow symlinks, so feeding it an unresolved
 * symlinked path can produce a false result. It is not a promise to handle
 * relative inputs either (that would read `process.cwd()`, breaking this
 * function's purity). Containment is checked via `path.relative` (not a
 * naive `startsWith` string compare) so a sibling directory whose name
 * happens to share `root`'s prefix — e.g. candidate
 * `/repo-other/bin/cadence.cjs` against root `/repo` — is correctly reported
 * as outside rather than as a false "inside" match.
 */
function isPathInside(candidate: string, root: string): boolean {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Phase 244 (T2): resolves the two facts `detectForeignCadenceBinary` needs
 * beyond `repoToplevel` (already available to callers as `cwd`) — whether
 * `cwd` is recognizably CADENCE's own monorepo checkout (both
 * `packages/core/bin/cadence.cjs` and `.cadence/` present at its root), and
 * the running binary's realpath. Takes `argv1` as an explicit parameter
 * (never reads `process.argv` itself) so a test can pass any string —
 * including an unresolvable one — without needing to mutate global state.
 * The one caller that reads `process.argv` for real,
 * `resolveSettleGateSet` below, does so via its own `argv1` parameter's
 * default value, keeping that read in one place and overridable. Mirrors
 * `settleService` itself taking `repoRoot` instead of reading `process.cwd()`
 * (CLAUDE.md's pure-core/impure-shell split).
 *
 * Returns `null` whenever there is no mismatch to report — `argv1` is
 * missing/unresolvable (best-effort: an unresolvable path degrades to "no
 * mismatch", never a false alarm — CLAUDE.md's "Throwing Observer" convention
 * for introspection code), `cwd` doesn't look like CADENCE's own build, or
 * the running binary genuinely is inside `cwd` — so callers can use
 * `foreignBinaryMismatch ? { foreignBinaryMismatch } : {}` directly for the
 * `exactOptionalPropertyTypes`-safe SUMMARY spread, with no separate boolean
 * to keep in sync.
 *
 * `cwd` is best-effort realpath'd before the containment check (never
 * before the `repoHasOwnCadenceBuild` check — `existsSync` already follows
 * symlinks fine there): `detectForeignCadenceBinary` requires both its path
 * arguments canonical, and `argv1` already is (via `realpathSync` below), so
 * a symlinked `cwd` — e.g. `cadence mcp serve --repo` pointed through a
 * symlink — would otherwise compare a canonical binary path against a
 * non-canonical repo path and report a false mismatch for a settle that is
 * genuinely running this repo's own build. The *returned* `repoToplevel`
 * stays the original `cwd` (what the operator/caller actually passed), not
 * the realpath — this field is for a human/audit trail, and resolving fails
 * closed (falls back to the original `cwd`) rather than throwing, matching
 * this function's existing best-effort-degrade shape.
 */
export function resolveForeignBinaryFacts(
  cwd: string,
  argv1: string | undefined,
): { runningBinaryPath: string; repoToplevel: string } | null {
  const repoHasOwnCadenceBuild =
    existsSync(join(cwd, 'packages/core/bin/cadence.cjs')) && existsSync(join(cwd, '.cadence'));

  if (!argv1) return null;
  let runningBinaryRealpath: string;
  try {
    runningBinaryRealpath = realpathSync(argv1);
  } catch {
    return null;
  }

  let cwdCanonical = cwd;
  try {
    cwdCanonical = realpathSync(cwd);
  } catch {
    // Best-effort: fall back to the unresolved cwd rather than throwing.
  }

  if (!detectForeignCadenceBinary(runningBinaryRealpath, cwdCanonical, repoHasOwnCadenceBuild)) {
    return null;
  }
  return { runningBinaryPath: runningBinaryRealpath, repoToplevel: cwd };
}

type GateSetResolutionResult =
  | {
      ok: true;
      gateSet: ReturnType<typeof effectiveGateSet>;
      verifierOverride: { override: VerifierProvider } | Record<string, never>;
      foreignBinaryMismatch: { runningBinaryPath: string; repoToplevel: string } | null;
    }
  | { ok: false; result: CommandResult; refusal: SettleRefusal };

/**
 * Concern 3 (phase 228 T1): gate-set resolution + mock-verifier banner +
 * soft-cap precondition. Derives `effectiveGateSet`, warns via
 * `MOCK_FALLBACK_BANNER` whenever deep-verify will actually run under the
 * mock provider, and refuses (DESIGN.md §4 M2) on the auto×complex soft cap
 * unless `--allow-auto-complex` is set (in which case it warns instead).
 * Also returns `verifierOverride` — computed here from `opts.verifier` but
 * still needed by the (not-yet-extracted) `SettleContext` construction below
 * it in `settleService`.
 *
 * Phase 244 (T2): also resolves and reports the foreign-binary mismatch
 * (rec-20260729-001) here, right alongside `MOCK_FALLBACK_BANNER` — both are
 * settle-time "loud notice, never a refusal" banners keyed off facts
 * available at this exact point in the pipeline. Never refuses: matches this
 * repo's Quiet Fallback convention (a loud stderr banner + recorded SUMMARY
 * provenance, settle still completes) rather than a new refuse-and-suggest
 * gate — see 244-01's Boundaries.
 *
 * Phase 292 (Slice 3, T2): `resolvedPacks` is threaded in by the caller
 * rather than resolved here, so this function stays sync AND so settle
 * performs exactly ONE pack resolution per run, shared with
 * `runAnomalyAndSkillAuditChecks`'s skill-audit union (phase 291). This is a
 * real-resolution site, not a `[]` one: a pack contributing to the active
 * cell genuinely changes behavior here — adding `deep-verify`, for instance,
 * flips `deepWillRun` below, which can newly (and correctly) print
 * `MOCK_FALLBACK_BANNER`.
 */
function resolveSettleGateSet(
  cwd: string,
  state: CadenceState,
  cadenceConfig: CadenceConfig,
  draft: Draft,
  resolvedPacks: ResolvedPack[],
  opts: SettleArgs,
  io: CommandIO,
  argv1: string | undefined = process.argv[1],
): GateSetResolutionResult {
  const gateSet = effectiveGateSet(state, cadenceConfig, draft, resolvedPacks);

  // Phase 71: warn whenever the deep-verify gate will actually run in mock —
  // i.e. on the gate's real firing condition, not just explicit --deep. A
  // standard×complex settle runs deep-verify by membership; without this it
  // would run mock verification silently.
  const deepWillRun =
    (opts.deep === true || gateSet.gates.includes('deep-verify')) &&
    opts.auto !== false;
  // Phase 73: the `--verifier` override must reach the banner decision so it
  // reflects the *effective* provider (explicit `mock` still warns).
  const verifierOverride = opts.verifier ? { override: opts.verifier } : {};
  if (
    deepWillRun &&
    resolveEffectiveProvider(cadenceConfig?.verifier, verifierOverride)
      .provider === 'mock'
  ) {
    io.err(MOCK_FALLBACK_BANNER + '\n');
  }

  // Phase 244 (T2): rec-20260729-001 — settle is executing through a
  // `cadence` binary that resolves outside this repo's own checkout despite
  // the repo having its own local build.
  const foreignBinaryMismatch = resolveForeignBinaryFacts(cwd, argv1);
  if (foreignBinaryMismatch) {
    io.err(
      buildForeignBinaryBanner(
        foreignBinaryMismatch.runningBinaryPath,
        foreignBinaryMismatch.repoToplevel,
      ) + '\n',
    );
  }

  // DESIGN.md §4 M2 — soft cap on auto × complex.
  if (gateSet.softCap && !opts.allowAutoComplex) {
    const reason =
      'settle run refused: auto × complex is soft-capped (DESIGN.md §4 M2). Pass --allow-auto-complex to override.';
    io.err(`${reason}\n`);
    return {
      ok: false,
      result: { exitCode: 1 },
      refusal: { at: 'auto-complex-soft-cap', reason, causes: [{ kind: 'needs-person' }] },
    };
  }
  if (gateSet.softCap && opts.allowAutoComplex) {
    io.err('settle: --allow-auto-complex set; proceeding past soft cap (auto × complex).\n');
  }

  return { ok: true, gateSet, verifierOverride, foreignBinaryMismatch };
}

/**
 * Concern 4 (phase 228 T2): `SettleContext` construction — the memoized
 * coverage/draft-mtime/diff closures, the deep/codeReview/securityAudit
 * verifier ports, and the emit/runner/prompter/codeReviewSidecar/io seams.
 * Verbatim extraction of the former `settleService` `ctx` object literal —
 * logic moved, not rewritten. `interactivity`, `explicitIds`, and
 * `touchedFiles` are computed by the caller and threaded in here rather than
 * recomputed; `interactivity` and `explicitIds` are also read outside `ctx`
 * elsewhere in `settleService`.
 */
function buildSettleContext(
  cwd: string,
  activePhase: string,
  state: CadenceState,
  draft: Draft,
  progress: ProgressJson,
  cadenceConfig: CadenceConfig,
  gateSet: ReturnType<typeof effectiveGateSet>,
  opts: SettleArgs,
  interactivity: ReturnType<typeof resolveInteractivity>,
  explicitIds: Set<string>,
  touchedFiles: string[],
  draftPath: string,
  draftRaw: string,
  verifierOverride: { override: VerifierProvider } | Record<string, never>,
  io: CommandIO,
): SettleContext {
  let coverageMemo: Promise<Map<string, VerifyTestRef[]>> | undefined;
  let draftMtimeMemo: Promise<number | null> | undefined;
  let draftContentHashMemo: Promise<string | null> | undefined;
  let deepVerifierMemo: ReturnType<typeof selectVerifier> | undefined;
  let codeReviewVerifierMemo: ReturnType<typeof selectCodeReviewVerifier> | undefined;
  let securityAuditVerifierMemo: ReturnType<typeof selectSecurityAuditVerifier> | undefined;
  const codeReviewSidecarPath = join(
    cwd, '.cadence/phases', activePhase, `${state.activeDraft}-CODE-REVIEW.json`,
  );
  return {
    cwd,
    state,
    draft,
    progress,
    config: cadenceConfig,
    gateSet,
    opts: {
      ...(opts.force !== undefined ? { force: opts.force } : {}),
      ...(opts.auto !== undefined ? { auto: opts.auto } : {}),
      ...(opts.deep !== undefined ? { deep: opts.deep } : {}),
      ...(opts.allowMissingCoverage !== undefined ? { allowMissingCoverage: opts.allowMissingCoverage } : {}),
      ...(opts.allowVerifierFailure !== undefined ? { allowVerifierFailure: opts.allowVerifierFailure } : {}),
      ...(opts.allowStaleDraft !== undefined ? { allowStaleDraft: opts.allowStaleDraft } : {}),
      ...(opts.allowOpenTasks !== undefined ? { allowOpenTasks: opts.allowOpenTasks } : {}),
      ...(opts.allowFailingBuild !== undefined ? { allowFailingBuild: opts.allowFailingBuild } : {}),
      ...(opts.interactive !== undefined ? { interactive: opts.interactive } : {}),
      ...(opts.allowCodeReviewFailure !== undefined ? { allowCodeReviewFailure: opts.allowCodeReviewFailure } : {}),
      ...(opts.allowSecurityAuditFailure !== undefined ? { allowSecurityAuditFailure: opts.allowSecurityAuditFailure } : {}),
      ...(opts.allowSkillAuditMiss !== undefined ? { allowSkillAuditMiss: opts.allowSkillAuditMiss } : {}),
      ...(opts.allowBoundaryScanFailure !== undefined ? { allowBoundaryScanFailure: opts.allowBoundaryScanFailure } : {}),
      ...(opts.allowUnresolvablePack !== undefined ? { allowUnresolvablePack: opts.allowUnresolvablePack } : {}),
    },
    interactivity,
    explicitIds,
    touchedFiles,
    coverage: () => {
      if (!coverageMemo) {
        const globs = cadenceConfig?.verification?.testGlobs;
        const mode = cadenceConfig?.verification?.coverageMode;
        // Phase 239 (T6): the shared scan is SCHEME-AWARE. Every consumer of
        // this thunk — the evidence derivation below, `gates/deep-verify.ts`,
        // `gates/interactive.ts` — must see the same AC↔test linkage the
        // test-coverage gate enforced. Before this, the thunk always scanned
        // bare, so under `phase-qualified` a settle could refuse an AC on
        // qualified matching while still crediting it `assertion` evidence
        // from a cross-phase bare token, and record that contradiction into
        // SUMMARY. The qualifier is the active draft id, matching
        // `gates/coverage.ts`. Map keys stay the bare `AC-N` id either way, so
        // no consumer's lookup changes.
        //
        // On an unusable draft id this contributes NO qualifier, which looks
        // like the silent bare fallback the gate explicitly refuses to make.
        // It is not, because it is unreachable: `settleService` refuses before
        // any gate runs when `state.activeDraft` is falsy, and
        // `derivePhaseTaskId` only ever mints `\d+-\d+`, which always matches
        // the regex below. Reaching this branch requires a hand-corrupted
        // `state.json`, and in that case `gates/coverage.ts` refuses loudly
        // first. If that precondition is ever weakened, this branch must gain
        // its own loud notice rather than quietly scanning bare — the two
        // branches resolving the same condition differently is the hazard.
        const scheme = cadenceConfig?.verification?.coverageScheme ?? 'bare';
        const activeDraft = state.activeDraft;
        const qualifier =
          scheme === 'phase-qualified' &&
          typeof activeDraft === 'string' &&
          /^[A-Za-z0-9._-]+$/.test(activeDraft)
            ? activeDraft
            : undefined;
        coverageMemo = scanTestCoverage(cwd, {
          ...(globs ? { globs } : {}),
          ...(mode ? { mode } : {}),
          ...(qualifier !== undefined ? { expectedQualifier: qualifier } : {}),
        });
      }
      return coverageMemo;
    },
    draftMtimeMs: () => {
      if (!draftMtimeMemo) {
        draftMtimeMemo = stat(draftPath)
          .then((s) => s.mtime.getTime())
          .catch(() => null);
      }
      return draftMtimeMemo;
    },
    // Phase 340: hashes the DRAFT text the preconditions already read and
    // parsed (no re-read, so no window between parse and hash). A plain
    // property closure like `draftMtimeMs`, so the per-gate spread in
    // `runSettleGates` keeps it (and its memo) by identity.
    draftContentHash: () => {
      if (!draftContentHashMemo) {
        draftContentHashMemo = (async () => draftContentHash(draftRaw))();
      }
      return draftContentHashMemo;
    },
    diff: createSettleDiffProvider(
      cwd,
      touchedFiles,
      cadenceConfig?.phaseGuard?.integrationRef ?? 'main',
      (s) => io.err(s),
    ),
    verifiers: {
      deep: {
        verify: (input) => {
          if (!deepVerifierMemo) {
            deepVerifierMemo = selectVerifier(cadenceConfig, {
              ...verifierOverride,
              cwd,
              ...(cadenceConfig?.verification?.fallback !== undefined
                ? { fallback: cadenceConfig.verification.fallback }
                : {}),
              ...(cadenceConfig?.verification?.hostCliIsolation !== undefined
                ? { hostCliIsolation: cadenceConfig.verification.hostCliIsolation }
                : {}),
            });
          }
          return deepVerifierMemo.verify(input);
        },
      },
      codeReview: {
        verify: (input) => {
          if (!codeReviewVerifierMemo) {
            codeReviewVerifierMemo = selectCodeReviewVerifier(cadenceConfig, {
              cwd,
              ...(cadenceConfig?.verification?.fallback !== undefined
                ? { fallback: cadenceConfig.verification.fallback }
                : {}),
              ...(cadenceConfig?.verification?.hostCliIsolation !== undefined
                ? { hostCliIsolation: cadenceConfig.verification.hostCliIsolation }
                : {}),
            });
          }
          return codeReviewVerifierMemo.verify(input);
        },
      },
      securityAudit: {
        verify: (input, opts) => {
          if (!securityAuditVerifierMemo) {
            securityAuditVerifierMemo = selectSecurityAuditVerifier(cadenceConfig, {
              cwd,
              ...(cadenceConfig?.verification?.fallback !== undefined
                ? { fallback: cadenceConfig.verification.fallback }
                : {}),
              ...(cadenceConfig?.verification?.hostCliIsolation !== undefined
                ? { hostCliIsolation: cadenceConfig.verification.hostCliIsolation }
                : {}),
            });
          }
          return securityAuditVerifierMemo.verify(input, opts);
        },
      },
    },
    emit: {
      anomalies: async (events) => {
        void events;
      },
      codeReviewHigh: (findings, info) =>
        emitCodeReviewHigh(selectNotifier(cadenceConfig), findings, info),
      codeReviewUnconverged: (info) =>
        emitCodeReviewUnconverged(selectNotifier(cadenceConfig), info),
      skillAuditMiss: (payload) =>
        emitSkillAuditMiss(selectNotifier(cadenceConfig), payload),
    },
    runner: {
      test: () => runTestCommand(cwd, cadenceConfig?.verification?.testCommand),
    },
    prompter: {
      create: () => createDefaultPrompter(),
    },
    codeReviewSidecar: {
      read: async () => {
        if (!existsSync(codeReviewSidecarPath)) {
          return { attemptsSoFar: 0, history: [] };
        }
        try {
          const prior = JSON.parse(await readFile(codeReviewSidecarPath, 'utf8'));
          return {
            attemptsSoFar: typeof prior.attempts === 'number' ? prior.attempts : 0,
            history: Array.isArray(prior.history) ? prior.history : [],
          };
        } catch {
          return { attemptsSoFar: 0, history: [] };
        }
      },
      write: (text) => atomicWriteText(codeReviewSidecarPath, text),
    },
    io: { err: (s) => io.err(s) },
  };
}

/**
 * Phase 347 (347-01, T1): one recorded `EmitPort` call — the port name and the
 * exact arguments a real settle would have dispatched to the notifier.
 */
export type DryRunEmitRecord = {
  [K in keyof EmitPort]: { readonly port: K; readonly args: Parameters<EmitPort[K]> };
}[keyof EmitPort];

/**
 * Phase 347 (347-01, T1): what a `settle run --dry-run` would have sent or
 * persisted through the settle context's ports. `emitted` holds every
 * `ctx.emit.*` call in order (a copy of its arguments); `events` holds the
 * anomaly events a real settle would have handed a notifier, built by the same
 * emit helpers settle uses, so the report never re-derives their messages;
 * `sidecarWrites` holds every would-be code-review convergence sidecar text in
 * order (the last one is what a real settle would leave on disk). In-memory
 * only — nothing here is ever written.
 */
export interface DryRunRecorder {
  readonly emitted: DryRunEmitRecord[];
  readonly events: AnomalyEvent[];
  readonly sidecarWrites: string[];
}

/** Phase 347 (347-01, T1): an empty {@link DryRunRecorder}. */
export function createDryRunRecorder(): DryRunRecorder {
  return { emitted: [], events: [], sidecarWrites: [] };
}

/**
 * Phase 347 (347-01, T1): a notifier that keeps the events it is handed in
 * `recorder.events` and sends nothing anywhere.
 */
export function dryRunNotifier(recorder: DryRunRecorder): Notifier {
  return {
    name: 'dry-run',
    notify: async (events) => {
      recorder.events.push(...structuredClone(events));
    },
  };
}

/**
 * Phase 347 (347-01, T1): returns a NEW `SettleContext` for a dry run without
 * mutating `ctx`; its ports' only side effects go into `recorder`:
 *  - every `emit.*` port records a copy of its call into `recorder.emitted` and
 *    runs settle's own emit helper against {@link dryRunNotifier}, so the
 *    events it would have sent land in `recorder.events` and no anomaly reaches
 *    any notifier transport;
 *  - the code-review sidecar `read` delegates to the original unchanged (so the
 *    attempt count is the real one), while `write` keeps the would-be text in
 *    `recorder.sidecarWrites` and persists nothing (no attempt is spent);
 *  - `interactivity` is `'bypass'`, the interactive-verdict gate's existing
 *    non-interactive path (skip the walker, record `interactiveVerifySkipped`),
 *    and `prompter.create` refuses rather than open a stdin prompter.
 * Every other field — verifiers, runner, diff, coverage, io — is the original's,
 * so the gates run exactly as settle runs them. The `emit` literal is typed as
 * `EmitPort`, so a port added to the interface without a recorder here fails
 * typecheck.
 */
export function withDryRunPorts(ctx: SettleContext, recorder: DryRunRecorder): SettleContext {
  const original = ctx.codeReviewSidecar;
  const notifier = dryRunNotifier(recorder);
  const emit: EmitPort = {
    // Production settle's `anomalies` port is a no-op (settle dispatches its
    // anomalies itself), so there is no event to build here.
    anomalies: async (events) => {
      recorder.emitted.push({ port: 'anomalies', args: structuredClone([events]) });
    },
    codeReviewHigh: async (findings, info) => {
      recorder.emitted.push({ port: 'codeReviewHigh', args: structuredClone([findings, info]) });
      await emitCodeReviewHigh(notifier, findings, info);
    },
    codeReviewUnconverged: async (info) => {
      recorder.emitted.push({ port: 'codeReviewUnconverged', args: structuredClone([info]) });
      await emitCodeReviewUnconverged(notifier, info);
    },
    skillAuditMiss: async (payload) => {
      recorder.emitted.push({ port: 'skillAuditMiss', args: structuredClone([payload]) });
      await emitSkillAuditMiss(notifier, payload);
    },
  };
  return {
    ...ctx,
    interactivity: 'bypass',
    emit,
    prompter: {
      create: () => {
        throw new Error('settle --dry-run never prompts: the interactive walker is skipped');
      },
    },
    codeReviewSidecar: {
      read: () => original.read(),
      write: async (text) => {
        recorder.sidecarWrites.push(text);
      },
    },
  };
}

/**
 * Concern 5 (phase 228 T3): refusal-path SUMMARY, shared by four callers. A
 * refusing gate previously left zero durable evidence besides its own
 * ephemeral stderr line — `gates` was discarded and no SUMMARY was written.
 * Persist one now, to the same path the success path uses, with
 * `acResults: []` and no loop-state mutation: `state.loopPosition`/
 * `activeDraft` stay exactly where they were so a human can fix the refusal
 * cause and retry `settle run`. Verbatim extraction of the former
 * `settleService` gate-loop refusal branch — logic moved, not rewritten —
 * later reused unchanged by three more callers (phase 249):
 *
 * - **Gate-loop refusal** (`runSettleGates`): `gates` already correctly ends
 *   in the refused entry; `acResults: []` because nothing was ever
 *   evaluated before the halt; `collectAnomalies`/`runSkillAuditCheck`/
 *   recommendation-promotion are skipped because none of those has run yet
 *   at this point in `settleService`.
 * - **AC-derivation, anomaly/skill-audit, and evidence-floor refusals**
 *   (phase 249): all three fire *after* the gate loop completes, so here
 *   `gates` holds every gate's final `ran`/`skipped` entry (never a
 *   `refused` one — no gate itself refused). `collectAnomalies` has already
 *   run by the time the anomaly/skill-audit and evidence-floor refusals can
 *   fire. `acResults: []` on these three is a **deliberate discard**, not
 *   "never evaluated" — the AC-derivation/evidence-floor refusals compute
 *   real `acResults` internally before deciding to refuse, and this
 *   function intentionally does not receive or persist that work, matching
 *   the gate-loop refusal's shape exactly rather than inventing a richer
 *   record for only some refusal families.
 *
 * Phase 244 (T2): `foreignBinaryMismatch` is threaded in from the caller
 * (already computed by `resolveSettleGateSet`, which runs before every
 * refusal point that can reach this function) rather than re-resolved here
 * — a refused settle still writes a SUMMARY, and the same provenance
 * applies to it: if the running binary was foreign, that is just as true of
 * the refused attempt as it would be of a successful one.
 */
/**
 * Phase 239 (T6, AC-7): the coverage scheme/mode in force at settle, as a
 * spreadable fragment for both SUMMARY assembly sites. Emitted unconditionally
 * (both keys always present on new records) so a reader never has to guess
 * whether an absent field means "bare" or "written before phase 239" — absent
 * means pre-239, full stop. NOT read back out of a parsed SUMMARY anywhere
 * in this file — it is provenance at emission time here, not an input to
 * settle. It IS read back as an input elsewhere: `verify/phase-replay.ts`
 * branches its coverage-scan scoping on `summary.coverageScheme` (phase 239
 * T7). Don't simplify this emission on the assumption nothing reads it back.
 */
function coverageProvenance(cadenceConfig: CadenceConfig): {
  coverageScheme: 'bare' | 'phase-qualified';
  coverageMode: 'mention' | 'assertion';
} {
  return {
    coverageScheme: cadenceConfig?.verification?.coverageScheme ?? 'bare',
    coverageMode: cadenceConfig?.verification?.coverageMode ?? 'mention',
  };
}

/**
 * Phase 247 (T3/T4): the base filename (no extension) for a refused
 * settle's per-attempt sibling snapshot. Exported so tests can derive the
 * exact name settle.ts produces rather than hardcoding a copy that could
 * silently drift from the real naming scheme — a review of this phase
 * flagged that risk (two consumer-invisibility tests asserted against a
 * literal, not this function). Deliberately does NOT end in
 * `-SUMMARY.json`/`-SUMMARY.md`: `mcp/resources.ts`'s readdir+endsWith
 * SUMMARY discovery and `git/diff-strict.ts`'s `-SUMMARY\.json$` regex/
 * pathspec must never pick it up.
 */
export function refusedSnapshotArtifactBase(draftId: string, completedAt: string): string {
  const slug = completedAt.replace(/[:.]/g, '-');
  return `${draftId}-refused-${slug}-SUMMARY-snapshot`;
}

async function writeRefusedSettleSummary(
  cwd: string,
  activePhase: string,
  state: CadenceState,
  draft: Draft,
  progress: ProgressJson,
  gates: GateProvenance[],
  codeReviewFindings: SettleAccumulator['codeReview'],
  securityAuditFindings: SettleAccumulator['securityAudit'],
  cadenceConfig: CadenceConfig,
  foreignBinaryMismatch: { runningBinaryPath: string; repoToplevel: string } | null,
  now: () => string,
  io: CommandIO,
  auditStamps?: SliceStamps,
): Promise<CommandResult> {
  // Phase 363: when the skill-audit check already read the stamps, record
  // that read (so the notice for an unreadable file prints once and the
  // SUMMARY shows what was audited); a refusal before the audit reads fresh.
  // Phase 364: both reads ask for the active slice's key.
  const refusedStamps =
    auditStamps ??
    (await readSliceStamps(
      join(cwd, '.cadence'),
      state.skillAudit.lastInvokedAt,
      { err: (line) => io.err(line) },
      sliceKey(state),
    ));
  const refusedSummary: Summary = {
    schemaVersion: 2,
    draftId: state.activeDraft!,
    completedAt: now(),
    acResults: [],
    gates,
    taskResults: buildTaskResults(draft, progress),
    decisions: [],
    deferred: [],
    skillAudit: summarySkillAudit(state, refusedStamps),
    // Phase 239 (T6, AC-7): a refused settle writes a SUMMARY too, and the
    // scheme is exactly the context needed to interpret WHY a coverage gate
    // refused — so record it here as well, not only on the success path.
    ...coverageProvenance(cadenceConfig),
    // Phase 247 (T1, AC-1): `runSettleGates` merges each gate's
    // `summaryPatch` into `acc` BEFORE checking for a refusal
    // (`registry.ts`'s `mergeInto(acc, res)` runs ahead of the
    // `outcome === 'refuse'` short-circuit), so whatever code-review/
    // security-audit findings accumulated before the refusing gate halted
    // the loop are already sitting in `acc` by the time this function is
    // called — mirrors the success path's exact conditional-spread shape
    // (settle.ts's `finalizeAndCloseSettle`, `~1132`) instead of silently
    // dropping them as before this phase.
    ...(codeReviewFindings ? { codeReview: codeReviewFindings } : {}),
    ...(securityAuditFindings ? { securityAudit: securityAuditFindings } : {}),
    assurance: deriveSettleAssuranceRecord(gates, []),
    ...(foreignBinaryMismatch ? { foreignBinaryMismatch } : {}),
  };
  // Phase 247 (T1, AC-1): a contentHash is attached only when there is
  // something worth being tamper-evident about — at least one NON-EMPTY
  // findings collection. Deliberately NOT plain truthiness on the two
  // params above: `codeReviewFindings` can be `{}` (code-review ran, zero
  // findings) and `securityAuditFindings` can be `[]` (security-audit ran,
  // zero findings) — both truthy, neither worth hashing, and both reachable
  // on a refused settle (e.g. strict×complex: code-review passes clean,
  // security-audit is what refuses). A refusal where NEITHER gate recorded
  // any findings at all (both params `undefined` — e.g. a bare
  // build-test-must-pass refusal) keeps producing the exact same output as
  // before this phase: no `codeReview`/`securityAudit`/`contentHash` keys
  // at all. A refusal where one gate ran clean and a LATER gate refused
  // (e.g. `codeReview: {}` present, `securityAudit` is what refused) is new
  // relative to pre-phase-247 output, but per spec (AC-1 mirrors the
  // success path's conditional spread exactly) — only the "zero findings
  // anywhere" case is held byte-identical, not "no gate present."
  const hasCodeReviewFindings =
    codeReviewFindings !== undefined &&
    Object.values(codeReviewFindings).some((findings) => findings.length > 0);
  const hasSecurityAuditFindings =
    securityAuditFindings !== undefined && securityAuditFindings.length > 0;
  if (hasCodeReviewFindings || hasSecurityAuditFindings) {
    refusedSummary.contentHash = computeSummaryContentHash(refusedSummary);
  }
  const refusedSummaryBase = join(
    cwd, '.cadence/phases', activePhase, `${state.activeDraft}-SUMMARY`,
  );

  // Phase 300 (T2, AC-1/AC-2/AC-3): guard the canonical write against
  // clobbering a prior SUCCESSFUL settle's on-disk record. Best-effort
  // read+parse of whatever is already at the canonical path — absent file
  // or malformed JSON means "nothing terminal to protect," matching this
  // repo's "best-effort introspection never throws" convention (mirrors the
  // codeReviewSidecar read above). The discriminator is `acResults.length >
  // 0` ALONE: `gates` is non-empty on every refused write too (the refusing
  // gate's own result is merged into `acc.gates` before the refusal
  // short-circuits, per the phase-247 comment above), while `acResults` is
  // hardcoded to `[]` on every refused write (see this function's own
  // `refusedSummary.acResults: []` above) — so a real prior settle's
  // non-empty `acResults` is the only reliable signal that the canonical
  // file already holds terminal evidence worth protecting.
  let priorCanonicalHasTerminalAcResults = false;
  try {
    const priorRaw = JSON.parse(await readFile(`${refusedSummaryBase}.json`, 'utf8')) as {
      acResults?: unknown;
    };
    priorCanonicalHasTerminalAcResults =
      Array.isArray(priorRaw.acResults) && priorRaw.acResults.length > 0;
  } catch {
    priorCanonicalHasTerminalAcResults = false;
  }

  if (priorCanonicalHasTerminalAcResults) {
    // Divert: never touch the canonical path. Reuse `refusedSummary.
    // completedAt` for the snapshot slug rather than calling `now()` again —
    // a second call could drift from the in-file timestamp (same reasoning
    // documented for the findings-triggered sibling below). This is the
    // ONLY place the refused record gets persisted in this branch, so both
    // the JSON and MD siblings are written unconditionally, not gated on
    // codeReview/securityAudit findings.
    const guardedSnapshotBase = join(
      cwd, '.cadence/phases', activePhase,
      refusedSnapshotArtifactBase(state.activeDraft!, refusedSummary.completedAt),
    );
    await atomicWriteJSON(`${guardedSnapshotBase}.json`, refusedSummary);
    await atomicWriteText(`${guardedSnapshotBase}.md`, renderSummaryMd(refusedSummary));
    io.err(
      `note: refused settle guarded the canonical SUMMARY — a prior successful `
      + `settle's terminal record is already at ${refusedSummaryBase}.json and was `
      + `not overwritten; this refused attempt was diverted to ${guardedSnapshotBase}\n`,
    );
    return { exitCode: 1 };
  }

  await atomicWriteJSON(`${refusedSummaryBase}.json`, refusedSummary);
  await atomicWriteText(`${refusedSummaryBase}.md`, renderSummaryMd(refusedSummary));

  // Phase 247 (T3, AC-2): an additive, best-effort per-attempt sibling —
  // written only when there is something worth being tamper-evident about
  // (identical condition to the contentHash attach above; a findings-free
  // refusal writes no sibling at all). Named so it deliberately does NOT end
  // in `-SUMMARY.json`/`-SUMMARY.md`: `mcp/resources.ts`'s readdir+endsWith
  // SUMMARY discovery and `git/diff-strict.ts`'s `-SUMMARY\.json$` regex/
  // pathspec must never pick it up (it's a `-SUMMARY-snapshot.json`/`.md`
  // pair, not a `-SUMMARY.json`/`.md` one). Reuses `refusedSummary.
  // completedAt` for the slug rather than calling `now()` a second time —
  // a second call could drift under the real clock and disagree with the
  // in-file timestamp. Written strictly AFTER the canonical write above has
  // already completed, and wrapped in try/catch matching the retro-digest
  // precedent (~1200) and the phase-242 finding-routing precedent (~1216):
  // a sibling-write failure can never affect the canonical record already on
  // disk, and never changes settle's exit code.
  if (hasCodeReviewFindings || hasSecurityAuditFindings) {
    try {
      const snapshotBase = join(
        cwd, '.cadence/phases', activePhase,
        refusedSnapshotArtifactBase(state.activeDraft!, refusedSummary.completedAt),
      );
      await atomicWriteJSON(`${snapshotBase}.json`, refusedSummary);
      await atomicWriteText(`${snapshotBase}.md`, renderSummaryMd(refusedSummary));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      io.err(`note: refused-settle sibling snapshot failed to write — ${msg}\n`);
    }
  }

  return { exitCode: 1 };
}

/** Data threaded out of {@link deriveSettleAcResults} into the concerns below. */
interface AcDerivationData {
  acResults: AcResult[];
  coverageBypassed: boolean;
  interactiveVerify: SettleAccumulator['interactiveVerify'];
  interactiveVerifySkipped: SettleAccumulator['interactiveVerifySkipped'];
  deepVerify: SettleAccumulator['deepVerify'];
  deepVerifyMeta: SettleAccumulator['deepVerifyMeta'];
  verifierFailure: SettleAccumulator['flags']['verifierFailure'];
  codeReviewFindings: SettleAccumulator['codeReview'];
  securityAuditFindings: SettleAccumulator['securityAudit'];
  boundaryScan: SettleAccumulator['boundaryScan'];
}

type AcDerivationResult =
  | { ok: true; data: AcDerivationData }
  | { ok: false; result: CommandResult; refusal: SettleRefusal };

/** Phase 394 (394-01): an unfinished criterion with the recorded status of the
 *  tasks holding it up. */
function incompleteAc(derived: DerivedAcResult, progress: ProgressJson): IncompleteAc {
  return {
    id: derived.id,
    // The caller passes only criteria whose verdict is not `pass`.
    verdict: derived.verdict === 'pass' ? 'pending' : derived.verdict,
    tasks: derived.blockers.map((id) => ({ id, status: progress.tasks[id]?.status ?? 'PENDING' })),
  };
}

/**
 * Concern 6 (phase 228 T3): AC-result derivation — the `--auto`/interactive
 * merge logic. Pulls `deepVerify`/`interactiveVerify`/etc. off `acc`, builds
 * `acResults` from the explicit verdicts plus any interactive verdicts, then
 * (when `opts.auto || interactiveRequested`) calls `deriveAcResults`, refuses
 * on any offender lacking `--force`, and merges the auto-derived verdicts
 * into the final `acResults`. Verbatim extraction of the former
 * `settleService` body between the gate loop and anomaly collection — logic
 * moved, not rewritten.
 */
function deriveSettleAcResults(
  acc: SettleAccumulator,
  draft: Draft,
  progress: ProgressJson,
  explicit: AcResult[],
  explicitIds: Set<string>,
  gateSet: ReturnType<typeof effectiveGateSet>,
  opts: SettleArgs,
  io: CommandIO,
): AcDerivationResult {
  const coverageBypassed = acc.flags.coverageBypassed === true;

  // Deliberately NOT the same predicate as gates/interactive.ts's
  // isInteractiveRequested (Phase 140) — this omits the `auto !== false`
  // clause because it's `||`'d with `opts.auto` at the call site below.
  // Do not "DRY" these together; they answer different questions.
  const interactiveRequested =
    opts.interactive === true ||
    (opts.interactive !== false && gateSet.gates.includes('interactive-verdict'));
  const interactiveVerify = acc.interactiveVerify;
  const interactiveVerifySkipped = acc.interactiveVerifySkipped;
  const deepVerify = acc.deepVerify;
  const deepVerifyMeta = acc.deepVerifyMeta;
  const verifierFailure = acc.flags.verifierFailure;
  const codeReviewFindings = acc.codeReview;
  const securityAuditFindings = acc.securityAudit;
  const boundaryScan = acc.boundaryScan;

  const interactiveIds = new Set(interactiveVerify ? Object.keys(interactiveVerify) : []);
  const userVerdictedIds = new Set([...explicitIds, ...interactiveIds]);

  let acResults: AcResult[] = [...explicit];
  if (interactiveVerify) {
    for (const [id, v] of Object.entries(interactiveVerify)) {
      if (explicitIds.has(id)) continue;
      acResults.push({
        id,
        pass: v.verdict === 'pass',
        ...(v.note ? { note: v.note } : {}),
      });
    }
  }
  if (opts.auto || interactiveRequested) {
    const derived = deriveAcResults(draft, progress as ProgressFile);
    const offenders = derived.filter(
      (d) => d.verdict !== 'pass' && !userVerdictedIds.has(d.id),
    );
    if (offenders.length > 0 && !opts.force) {
      const lines: string[] = [];
      for (const o of offenders) {
        const tasks = o.blockers.length > 0 ? ` (tasks: ${o.blockers.join(', ')})` : '';
        lines.push(`auto: ${o.id} ${o.verdict}${tasks}`);
        io.err(`auto: ${o.id} ${o.verdict}${tasks}\n`);
      }
      const refusedLine = 'settle run --auto refused: complete the blocking tasks or rerun with --force.';
      io.err(`${refusedLine}\n`);
      return {
        ok: false,
        result: { exitCode: 1 },
        refusal: {
          at: 'ac-derivation',
          reason: [...lines, refusedLine].join('; '),
          causes: [{ kind: 'work-incomplete', acs: offenders.map((o) => incompleteAc(o, progress)) }],
        },
      };
    }
    const merged: AcResult[] = [...acResults];
    for (const d of derived) {
      if (userVerdictedIds.has(d.id)) continue;
      if (d.verdict === 'pass') {
        merged.push({ id: d.id, pass: true });
      } else if (d.verdict === 'blocked') {
        merged.push({ id: d.id, pass: false, note: `auto: ${d.blockers.join(', ')} blocked` });
      } else if (d.verdict === 'needs-context') {
        merged.push({ id: d.id, pass: false, note: `auto: ${d.blockers.join(', ')} needs context` });
      } else {
        merged.push({
          id: d.id,
          pass: false,
          note: d.blockers.length > 0 ? `auto: ${d.blockers.join(', ')} incomplete` : 'auto: no linked tasks',
        });
      }
    }
    acResults = merged;
  }

  return {
    ok: true,
    data: {
      acResults,
      coverageBypassed,
      interactiveVerify,
      interactiveVerifySkipped,
      deepVerify,
      deepVerifyMeta,
      verifierFailure,
      codeReviewFindings,
      securityAuditFindings,
      boundaryScan,
    },
  };
}

type AnomalyAndSkillAuditResult =
  | {
      ok: true;
      anomalies: AnomalyEvent[];
      gateBypasses: GateBypass[];
      /** Phase 363: the stamps the skill-audit check counted, read at check time;
       *  the success SUMMARY records the same read. */
      skillStamps: SliceStamps;
    }
  | {
      ok: false;
      result: CommandResult;
      refusal: SettleRefusal;
      /** Phase 363: present when the skill-audit check itself refused, so the
       *  refused SUMMARY records the read the audit counted. */
      skillStamps?: SliceStamps;
    };

/**
 * Concern 7 (phase 228 T3): anomaly collection + notify + skill-audit check.
 * Runs `collectAnomalies`, derives `gateBypasses` from them (with the stderr
 * bypass lines), dispatches the `anomaly-notify` gate's `notifier.notify`
 * (best-effort, logged on failure), and runs `runSkillAuditCheck`, refusing
 * on its `refuse` outcome or else recording `state.skillAudit.required`.
 * Verbatim extraction of the former `settleService` body between AC-result
 * derivation and evidence derivation — logic moved, not rewritten.
 */
async function runAnomalyAndSkillAuditChecks(
  ctx: SettleContext,
  draft: Draft,
  progress: ProgressJson,
  cwd: string,
  cadenceConfig: CadenceConfig,
  gateSet: ReturnType<typeof effectiveGateSet>,
  resolvedPacks: ResolvedPack[],
  opts: SettleArgs,
  state: CadenceState,
  coverageBypassed: boolean,
  deepVerify: SettleAccumulator['deepVerify'],
  interactiveVerify: SettleAccumulator['interactiveVerify'],
  verifierFailure: SettleAccumulator['flags']['verifierFailure'],
  buildTestBypass: SettleAccumulator['flags']['buildTestBypass'],
  boundaryScanBypass: SettleAccumulator['flags']['boundaryScanBypass'],
  /** Phase 386 (386-01, T2): the draft-read gate's `--allow-stale-draft`
   *  bypass report, read off the merged gate flags (no other gate sets it). */
  staleDraftBypass: SettleAccumulator['flags']['staleDraftBypass'],
  /** Phase 386 (386-01, T2): the structural-verifier gate's
   *  `--allow-open-tasks` / `--force` bypass report, read off the merged gate
   *  flags (no other gate sets it). */
  openTasksBypass: SettleAccumulator['flags']['openTasksBypass'],
  /** Phase 371 (371-01, T3): this settle's `gates[]` provenance (with the
   *  prepended `per-task-verify` entries), read for the gate-change review
   *  gaps. */
  gates: readonly GateProvenance[],
  io: CommandIO,
  /** Phase 347 (347-01, T2): a dry run's recording notifier; absent → the
   *  configured transport, selected exactly as before. */
  notifierOverride?: Notifier,
): Promise<AnomalyAndSkillAuditResult> {
  // Phase 291 (Slice 2, T2) resolved packs here so the skill-audit union
  // (below) could fold in each successfully resolved pack's
  // `manifest.skillAudit.required`. Phase 292 (Slice 3, T2) hoisted that
  // resolution up into `settleService` and threads the result in instead:
  // `resolveSettleGateSet` needs the same data earlier in the same run, and
  // one settle must not read every enabled pack's manifest twice. The
  // hoisted call is equivalent — `settleService`'s `cadenceConfig` is always
  // non-null (`loadConfig` returns `defaultConfig` when there is no
  // `config.json`), so the former `ctx.config ? … : []` ternary could never
  // take its `[]` branch from that call path.
  //
  // Phase 336 (D-CE): the checkpoint force-release fact is gathered here (the
  // impure read) and handed to the pure `collectAnomalies`, so the anomaly
  // reaches `gateBypassesFromAnomalies` like every other bypass-carrying one.
  const checkpointStamps = await readCheckpointStamps(cwd);
  const draftOpenedAt = state.openDrafts.find((d) => d.id === state.activeDraft)?.since;
  const checkpointOutcome = checkpointForceReleaseFact(checkpointStamps.lastForcedAt, draftOpenedAt);
  if (checkpointOutcome.kind === 'uncomparable') {
    io.err(
      `settle: checkpoint force-release record (lastForcedAt ${checkpointOutcome.lastForcedAt}) found but the active draft has no open-time to compare it against; not recorded as a bypass\n`,
    );
  }
  const checkpointForceRelease =
    checkpointOutcome.kind === 'forced'
      ? { lastForcedAt: checkpointOutcome.lastForcedAt }
      : undefined;
  // Phase 368: the same at-or-after rule for a reset while armed. The pure
  // comparison is shared; only the key and the wording differ.
  const resetOutcome = checkpointForceReleaseFact(checkpointStamps.lastResetArmedAt, draftOpenedAt);
  if (resetOutcome.kind === 'uncomparable') {
    io.err(
      `settle: checkpoint reset-while-armed record (lastResetArmedAt ${resetOutcome.lastForcedAt}) found but the active draft has no open-time to compare it against; not recorded as a bypass
`,
    );
  }
  const checkpointResetWhileArmed =
    resetOutcome.kind === 'forced' ? { lastResetArmedAt: resetOutcome.lastForcedAt } : undefined;
  // Phase 371 (371-01, T3; dec-20261203-001): the draft's task files that
  // match `verification.gateChangingPaths` (default [] = off) and this
  // settle's code-review/deep-verify review gaps. Computed here, handed to
  // the pure `collectAnomalies`, which emits only when both are non-empty.
  const gateChangingFiles = matchGateChangingFiles(
    draft.tasks.flatMap((t) => t.files),
    cadenceConfig?.verification?.gateChangingPaths ?? [],
  );
  const reviewGaps =
    gateChangingFiles.length > 0
      ? gateChangeReviewGaps(gates, { deepVerifyFailed: verifierFailure !== undefined }).map((g) => g.detail)
      : [];
  const gateChangeUnreviewed =
    gateChangingFiles.length > 0 && reviewGaps.length > 0
      ? { files: gateChangingFiles, gaps: reviewGaps }
      : undefined;
  const anomalies = collectAnomalies({
    draft,
    progress,
    coverageBypassed,
    // Phase 346 (346-01, T5): name the flag that fired (shared rule with
    // registry.ts's gates[] skip reason). Passed only for a bare --force
    // bypass, so an --allow-missing-coverage event stays byte-identical to
    // today (message and empty context).
    ...(coverageBypassed && coverageBypassFlag(opts) === '--force' ? { coverageBypassFlag: '--force' as const } : {}),
    force: opts.force === true,
    root: cwd,
    autoComplexOverride: gateSet.softCap && opts.allowAutoComplex === true,
    ...(deepVerify ? { deepVerify } : {}),
    ...(interactiveVerify ? { interactiveVerify } : {}),
    ...(verifierFailure ? { verifierFailure } : {}),
    ...(checkpointForceRelease ? { checkpointForceRelease } : {}),
    ...(checkpointResetWhileArmed ? { checkpointResetWhileArmed } : {}),
    ...(gateChangeUnreviewed ? { gateChangeUnreviewed } : {}),
    // Phase 346 (346-01): the build-test-must-pass gate's bypass facts, read
    // off the merged gate flags (no other gate sets `buildTestBypass`).
    ...(buildTestBypass ? { buildTestBypass } : {}),
    // Phase 352 (352-01, T2): the boundary-scan gate's bypass report, read
    // off the merged gate flags (no other gate sets `boundaryScanBypass`),
    // and the integration ref its merge-base was computed against.
    ...(boundaryScanBypass ? { boundaryScanBypass } : {}),
    integrationRef: cadenceConfig?.phaseGuard?.integrationRef ?? 'main',
  });
  // Phase 346 (346-01, dec-20261113-002): the build-test-must-pass entry's `detail`
  // says how many output-tail lines the gate's stderr notice showed, never the
  // output itself: SUMMARY.json/.md are committed, and no redaction can know
  // every secret a test suite might print.
  // Every bypassed failing suite gets the note, a silent one included (0 lines).
  // Phase 348 (348-01): under `verification.buildTestOutputTail: "hide"` the
  // gate printed no tail and handed over only its line count, so the note says
  // the lines were captured and hidden rather than shown.
  const shownLines = tailLines(buildTestBypass?.outputTail).length;
  const hiddenLines = buildTestBypass?.hiddenTailLines;
  const tailNote = !buildTestBypass
    ? undefined
    : hiddenLines !== undefined
      ? `output tail: ${hiddenLines} line${hiddenLines === 1 ? '' : 's'} captured, hidden by config (verification.buildTestOutputTail); not recorded, since test output can hold secrets`
      : `output tail: ${shownLines} line${shownLines === 1 ? '' : 's'} shown on stderr at settle; not recorded, since test output can hold secrets`;
  const gateBypasses = gateBypassesFromAnomalies(anomalies).map((b) =>
    b.gate === 'build-test-must-pass' && tailNote ? { ...b, detail: tailNote } : b,
  );
  for (const bypass of gateBypasses) {
    io.err(`settle bypass [${bypass.severity}] ${bypass.gate}: ${bypass.reason} (${bypass.flag})\n`);
  }
  // Phase 386 (386-01, T2; rec-20260917-005): the draft-read and
  // structural-verifier bypasses are recorded the way `pack-resolution` is
  // below — a direct `GateBypass` push, NOT via `anomalyToGateBypass`. No
  // anomaly type carries either bypass, so the anomaly-derived path could not
  // record them. No second stderr line is emitted here: each gate already
  // printed its own `settle: <flag> set; proceeding past ...` line, and this
  // push happens after the generic bypass-echo loop above. draft-read is
  // `warn` (settle still verified the DRAFT text it parsed, it was just never
  // re-approved); structural-verifier is `error`, which caps
  // `assurance.overall` at `mixed` (dec-20260816-006): an unfinished task is
  // a completion gap, not a process slip.
  if (staleDraftBypass) {
    gateBypasses.push({
      gate: 'draft-read',
      flag: staleDraftBypass.flag,
      reason: staleDraftBypass.reason,
      severity: 'warn',
    });
  }
  if (openTasksBypass) {
    gateBypasses.push({
      gate: 'structural-verifier',
      flag: openTasksBypass.flag,
      reason: openTasksBypass.reason,
      severity: 'error',
    });
  }

  if (gateSet.gates.includes('anomaly-notify')) {
    if (anomalies.length > 0) {
      const notifier = notifierOverride ?? selectNotifier(cadenceConfig);
      try {
        await notifier.notify(anomalies);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        io.err(`notify: ${notifier.name} transport failed — ${msg} (continuing)\n`);
      }
    }
  }

  // Phase 363: assigned at the skill-audit check below, returned for the
  // success SUMMARY.
  let skillStamps: SliceStamps = toSliceStamps({});
  {
    // Phase 291 (Slice 2, T3): the enabled-but-unresolvable-pack refusal runs
    // BEFORE the skill-audit check, deliberately. If a broken pack were left
    // in `resolvedPacks` while skill-audit ran first, a skill-audit "pass"
    // could be computed from a pack that contributed nothing (its manifest
    // never loaded) — the check would silently reason on incomplete data.
    // Checking resolution first means settle refuses on the right grounds.
    // Placed here (rather than beside the `resolvedPacks` computation above)
    // so the refusal path still collects anomalies and notifies exactly like
    // every other refusal in this function, and so the bypass record below
    // sits at the same site as the check itself.
    const packRes = checkUnresolvablePacks(resolvedPacks, ctx.opts, io);
    if (packRes.outcome === 'refuse') {
      return {
        ok: false,
        result: { exitCode: 1 },
        // The full line `checkUnresolvablePacks` printed (checks/pack-resolution.ts).
        refusal: {
          at: 'pack-resolution',
          reason:
            `settle run refused: ${resolvedPacks.filter((p) => 'error' in p).length} enabled pack(s) could not be resolved: ${packRes.reason ?? ''}. ` +
            `Fix the pack manifest(s) or remove the id(s) from config.packs.enabled, ` +
            `or pass --allow-unresolvable-pack to override.`,
          causes: packRes.causes ?? [],
        },
      };
    }
    if (packRes.bypassed === true) {
      // Recorded the way `evidenceFloorBypassesUsed` is — a direct
      // `GateBypass` push, NOT via `anomalyToGateBypass`. There is no
      // `pack-resolution` anomaly type (and `collectAnomalies` is pure, with
      // no pack input), so the anomaly-derived path could not carry this.
      // `gate` is a loose `z.string()` on `GateBypassZ` precisely so
      // non-`Gate`-enum names like this one can be recorded. The stderr line
      // is not re-emitted here: `checkUnresolvablePacks` already printed its
      // own, and this push happens after the generic bypass-echo loop above.
      gateBypasses.push({
        gate: 'pack-resolution',
        flag: '--allow-unresolvable-pack',
        reason: packRes.reason ?? 'enabled pack(s) failed to resolve',
        severity: 'warn',
      });
    }

    // Phase 363: read the stamps now, at check time, from
    // `.cadence/local/skill-stamps/` merged with v1.77.0's legacy state
    // stamps — not from the state settle read when it started.
    // Phase 364: the read also lists the skills stamped with the active
    // slice's key, which is what a keyed slice counts.
    skillStamps = await readSliceStamps(
      join(cwd, '.cadence'),
      state.skillAudit.lastInvokedAt,
      { err: (line) => io.err(line) },
      sliceKey(state),
    );
    const res = await runSkillAuditCheck(ctx, resolvedPacks, skillStamps);
    if (res.outcome === 'refuse') {
      return {
        ok: false,
        result: { exitCode: 1 },
        skillStamps,
        // The full line `runSkillAuditCheck` printed (checks/skill-audit.ts),
        // returned by it rather than rebuilt here (phase 349), so the dry run
        // and the real run cannot drift apart.
        refusal: {
          at: 'skill-audit',
          // `refusalLine` is always set on the refuse path; the fallback is
          // unreachable and only satisfies the optional field's type.
          reason: res.refusalLine ?? 'settle run refused: required skill(s) not invoked',
          causes: res.causes ?? [],
        },
      };
    }
    state.skillAudit.required = res.effectiveRequired;
    state.skillAudit.provenance = res.requiredWithProvenance;
    if (res.bypassed === true) {
      // Phase 311 (311-01, T2): recorded the same way `pack-resolution` is
      // directly above — a `GateBypass` push, NOT via `anomalyToGateBypass`.
      // Two independent reasons the anomaly-derived path cannot carry this:
      // `anomalyToGateBypass` has no `skill-audit-miss` case, and
      // `emitSkillAuditMiss` writes straight to the notifier, so the event
      // never joins the `anomalies` array `gateBypassesFromAnomalies` reads.
      // skill-audit also cannot use the registry's `gates[].skipReason`
      // convention (which records --allow-failing-build and friends) because
      // it is deliberately not a `Gate` enum member and runs outside the
      // Phase 44.1 registry, so it produces no `gates[]` entry at all.
      // `gate` is a loose `z.string()` on `GateBypassZ`, which is why the
      // non-`Gate`-enum name is recordable at all. No stderr line is emitted
      // here: `runSkillAuditCheck` already printed its own, and this push
      // happens after the generic bypass-echo loop — exactly as
      // `pack-resolution` documents.
      gateBypasses.push({
        gate: 'skill-audit',
        flag: '--allow-skill-audit-miss',
        reason: res.reason ?? 'required skill(s) not invoked',
        severity: 'warn',
      });
    }
  }

  return { ok: true, anomalies, gateBypasses, skillStamps };
}

interface EvidenceFloorData {
  acResultsWithEvidence: AcResult[];
  evidenceFloorBypassesUsed: GateBypass[];
  /**
   * Phase 274 (code-review finding, gap fix): every AC id excluded from
   * off-ladder reporting — the union of the deep-verify marker
   * (`isUnobservableAc`) and, on a verifier-failure run, direct
   * re-classification (the marker is never set by `deep-verify.ts`'s catch
   * branch). Computed once here over every AC (not just PASS ones —
   * `finalizeAndCloseSettle`'s assurance derivation tallies every AC
   * regardless of pass/fail), so the evidence-floor check below and
   * assurance's `evidenceTally`/`overall` can never drift out of sync again
   * the way they did before this fix (floor correctly excluded a
   * catch-branch-classified AC; assurance still counted it as
   * `'unverified'`).
   */
  offLadderExcludedIds: ReadonlySet<string>;
}

type EvidenceFloorResult =
  | { ok: true; data: EvidenceFloorData }
  | { ok: false; result: CommandResult; refusal: SettleRefusal };

/**
 * Concern 8 (phase 228 T3): evidence derivation + evidence-floor gate.
 * Derives the strongest evidence per AC via `deriveAcEvidence` (Phase 140,
 * no new I/O beyond the already-memoized `ctx.coverage()`), then refuses
 * settle when any AC's PASS verdict rests on evidence weaker than the
 * effective `gates.evidenceFloor` (Phase 214) — unless a per-AC
 * `--evidence-floor-bypass AC-id:reason` exempts it, in which case the
 * exemption is recorded into `evidenceFloorBypassesUsed` for SUMMARY
 * auditability instead of refusing. Verbatim extraction of the former
 * `settleService` body between the skill-audit check and the
 * `stateAtSettle` snapshot — logic moved, not rewritten.
 */
async function deriveEvidenceAndCheckFloor(
  ctx: SettleContext,
  cadenceConfig: CadenceConfig,
  acc: SettleAccumulator,
  acResults: AcResult[],
  deepVerify: SettleAccumulator['deepVerify'],
  evidenceFloorBypassById: Map<string, string>,
  io: CommandIO,
): Promise<EvidenceFloorResult> {
  // Phase 140: strongest evidence per AC, derived from data the gate loop
  // already produced — no new I/O. `ctx.coverage()` is memoized so this is a
  // cache hit when the test-coverage gate already ran (common case), but may be
  // the first scan if that gate was skipped (e.g., --allow-missing-coverage,
  // --auto=false, or a tier×profile without test-coverage in its gate set).
  const coverageForEvidence = await ctx.coverage();
  const coverageModeForEvidence = cadenceConfig?.verification?.coverageMode ?? 'mention';
  const buildTestRan = acc.buildTestRan !== false;
  // Phase 274 (T5, D-H): `deriveAcEvidence` returns `undefined` — off the
  // `AcEvidenceZ` ladder entirely — for a classifier-marked-unobservable AC
  // (`isUnobservableAc`). `exactOptionalPropertyTypes` forbids assigning
  // `evidence: undefined` directly (that's a distinct, disallowed state from
  // "key absent"), so the field is included only when a real ladder value
  // was derived — never explicitly set to `undefined`.
  const acResultsWithEvidence: AcResult[] = acResults.map((r) => {
    const evidence = deriveAcEvidence(r.id, coverageForEvidence, coverageModeForEvidence, buildTestRan, deepVerify);
    return { ...r, ...(evidence !== undefined ? { evidence } : {}) };
  });

  // Phase 214 (T4): the evidence-floor gate — refuses settle when any AC's
  // PASS verdict rests on evidence weaker than the effective
  // `gates.evidenceFloor`. Only PASS verdicts carry an evidentiary claim
  // worth checking; a fail/blocked AC isn't asserting anything the floor
  // needs to back up. `--evidence-floor-bypass AC-id:reason` exempts
  // exactly the named AC (never all of them) — an offender with a bypass
  // is dropped from the refusal, but recorded into SUMMARY.gateBypasses so
  // the exemption is auditable.
  //
  // Phase 274 (T5, D-H): a classifier-marked-unobservable AC is additionally
  // excluded here — never evaluated against the floor at all, regardless of
  // its `pass` verdict. This is load-bearing, not defensive: `acResults[].
  // pass` is derived from task linkage/terminal-status (`deriveAcResults`,
  // `status.ts`) or an explicit/interactive human verdict
  // (`parseAcArg`/`mergePassShorthands`/`interactiveVerify` — all in this
  // file), never from `deepVerify`. An unobservable AC with a task-derived
  // `pass:false` (the common no-linked-task shape, e.g. phase 272's real
  // AC-7) would already be filtered out by `.filter((r) => r.pass)` alone —
  // but an explicit `--ac <id>=pass` / `--ac-pass <id>` / interactive `pass`
  // verdict sets `pass:true` independent of task linkage, and would
  // otherwise reach `checkEvidenceFloor` with zero coverage refs, derive
  // `'unverified'` evidence, and refuse settle under a floor like
  // `'assertion'` — exactly the hazard D-H exists to prevent.
  // `checkEvidenceFloor` also guards this itself (skips any entry with
  // `unobservable: true`), but the exclusion belongs here too rather than
  // relying solely on that inner guard.
  //
  // Gap closed post-T5 (independent review, same phase): the exclusion above
  // only fires when `deepVerify[id].unobservable` was actually set — but
  // `gates/deep-verify.ts`'s catch branch (verifier transport failure +
  // `--allow-verifier-failure`) marks EVERY AC `pass:false` WITHOUT that
  // marker, deliberately: a transport failure means nothing was checked for
  // ANY AC, and selectively exempting some would misrepresent
  // `notify/collect.ts`'s honesty report (left untouched on purpose). So an
  // AC that is both genuinely unobservable and explicitly overridden to pass
  // (`--ac <id>=pass` — the only way `pass:true` reaches here off a
  // catch-branch verdict) still lands with `unobservable` unset. When this
  // run actually hit that branch (`acc.flags.verifierFailure`), classify
  // each surviving PASS AC's text directly instead of trusting the marker —
  // same D-H hazard, reached through the one path the marker can't cover.
  // Unlike the marker-present exclusion above, this path leaves no trace in
  // `deepVerify`/`acResults` at all (both are deliberately untouched here —
  // see the Do NOT list), so it needs its own stderr notice per AC excluded,
  // matching this codebase's "every fallback/auto-bypass is loud" convention
  // (`deep-verify.ts:100-103`'s analogous `not counted as an offender` line).
  const evidenceFloor = effectiveEvidenceFloor(cadenceConfig);
  const verifierFailure = acc.flags.verifierFailure;
  const draftAcById = new Map(ctx.draft.acceptanceCriteria.map((a) => [a.id, a]));
  // Computed once, over every AC (not just PASS ones — see the
  // `EvidenceFloorData.offLadderExcludedIds` doc comment above for why),
  // so the evidence-floor check just below and `finalizeAndCloseSettle`'s
  // later assurance derivation both read from the same exclusion set.
  const offLadderExcludedIds = new Set<string>();
  for (const r of acResultsWithEvidence) {
    if (isUnobservableAc(r.id, deepVerify)) {
      offLadderExcludedIds.add(r.id);
      continue;
    }
    if (!verifierFailure) continue;
    const ac = draftAcById.get(r.id);
    if (!ac) continue;
    const acText = [ac.given, ac.when, ac.then].join('\n');
    const refs = coverageForEvidence.get(r.id) ?? [];
    const verdict = classifyAcObservability({ id: r.id, text: acText }, refs);
    if (!verdict.observable) {
      offLadderExcludedIds.add(r.id);
      io.err(
        `settle: ${r.id} excluded from off-ladder reporting (evidence floor + assurance) — ` +
          `structurally unobservable during a verifier-failure run: ${verdict.reason}\n`,
      );
    }
  }
  const floorInput = acResultsWithEvidence.filter(
    (r) => r.pass && !offLadderExcludedIds.has(r.id),
  );
  const floorCheck = checkEvidenceFloor(floorInput, evidenceFloor);
  const evidenceFloorBypassesUsed: GateBypass[] = [];
  if (floorCheck.outcome === 'refuse') {
    const remaining = floorCheck.offenders.filter((o) => !evidenceFloorBypassById.has(o.id));
    for (const o of floorCheck.offenders) {
      const reason = evidenceFloorBypassById.get(o.id);
      if (reason === undefined) continue;
      evidenceFloorBypassesUsed.push({
        gate: `evidence-floor:${o.id}`,
        flag: '--evidence-floor-bypass',
        reason,
        severity: 'warn',
      });
      io.err(
        `settle bypass [warn] evidence-floor:${o.id}: ${reason} (--evidence-floor-bypass)\n`,
      );
    }
    if (remaining.length > 0) {
      const detail = remaining
        .map((o) => `${o.id} is '${o.actual}', requires '${o.required}'`)
        .join('; ');
      const genericReason =
        `settle run refused: evidence-floor requires at least '${evidenceFloor}' evidence for every AC, but ${detail}. ` +
        'Strengthen the evidence (add/execute a qualifying test, or run a real deep-verify pass) or ' +
        'apply a named, reason-required per-AC bypass (--evidence-floor-bypass AC-id:reason), then re-settle.';
      // Phase 214 (T3): when the floor is 'ai-verified' under the mock
      // provider, that evidence level is structurally unreachable (Phase
      // 140 never counts a mock pass as ai-verified) — name that instead
      // of the generic below-floor message, or every settle refuses
      // forever with no hint why.
      const reason = evidenceFloorRefusalReason(evidenceFloor, cadenceConfig, genericReason);
      io.err(`${reason}\n`);
      return {
        ok: false,
        result: { exitCode: 1 },
        refusal: {
          at: 'evidence-floor',
          reason,
          causes: [
            {
              kind: 'proof-too-weak',
              // A criterion judged twice (`--ac` repeated) is one offender.
              acs: [...new Map(remaining.map((o) => [o.id, o])).values()].map(({ id, actual, required }) => ({
                id,
                actual,
                required,
              })),
            },
          ],
        },
      };
    }
  }

  return { ok: true, data: { acResultsWithEvidence, evidenceFloorBypassesUsed, offLadderExcludedIds } };
}

/**
 * Concerns 9 + 10 (phase 228 T4): summary build + write + retro digest +
 * recommendation ship-promotion, then the state commit to IDLE + post-commit
 * retro offer + final success result. Combined into one function rather than
 * two because `retroDigest` is built partway through concern 9 and consumed
 * again in concern 10 — splitting them would only mean threading it back out
 * through `settleService` and back in. The ordering within is unchanged and
 * load-bearing: the Phase 174 comment below explains why `runRetroOffer` must
 * run strictly *after* `backend.commit(state)`, not before or interleaved.
 * Verbatim extraction of the former `settleService` tail — logic moved, not
 * rewritten.
 *
 * Phase 244 (T2): `foreignBinaryMismatch` (already computed by
 * `resolveSettleGateSet`, before the gate loop) is attached onto `summary`
 * before `computeSummaryContentHash` runs, so a mismatch is covered by the
 * content-hash digest like every other field, not silently excluded from it.
 */
async function finalizeAndCloseSettle(
  cwd: string,
  activePhase: string,
  backend: SimpleStateBackend,
  state: CadenceState,
  draft: Draft,
  progress: ProgressJson,
  gates: GateProvenance[],
  acResultsWithEvidence: AcResult[],
  deepVerify: SettleAccumulator['deepVerify'],
  deepVerifyMeta: SettleAccumulator['deepVerifyMeta'],
  interactiveVerify: SettleAccumulator['interactiveVerify'],
  interactiveVerifySkipped: SettleAccumulator['interactiveVerifySkipped'],
  codeReviewFindings: SettleAccumulator['codeReview'],
  securityAuditFindings: SettleAccumulator['securityAudit'],
  boundaryScan: SettleAccumulator['boundaryScan'],
  gateBypasses: GateBypass[],
  evidenceFloorBypassesUsed: GateBypass[],
  cadenceConfig: CadenceConfig,
  opts: SettleArgs,
  interactivity: ReturnType<typeof resolveInteractivity>,
  io: CommandIO,
  foreignBinaryMismatch: { runningBinaryPath: string; repoToplevel: string } | null,
  now: () => string,
  offLadderExcludedIds: ReadonlySet<string>,
  skillStamps: SliceStamps,
  /** Phase 394 (394-01): facts only the plain wording needs. */
  wordingFacts: WordingFacts,
): Promise<CommandResult> {
  // issue #177: snapshot loop state as it stands DURING settle, before the
  // reset-to-IDLE block below mutates it. This is the only place this data
  // is durably recorded now that state.json/STATE.md are gitignored — see
  // the field's doc comment in packages/types/src/summary.ts.
  const stateAtSettle = {
    loopPositionBeforeSettle: state.loopPosition,
    revision: state.revision,
    sessionSubagentSpawns: state.session.subagentSpawns,
  };

  const summary: Summary = {
    schemaVersion: 2,
    draftId: state.activeDraft!,
    completedAt: now(),
    acResults: acResultsWithEvidence,
    gates,
    taskResults: buildTaskResults(draft, progress),
    decisions: [],
    deferred: [],
    skillAudit: summarySkillAudit(state, skillStamps),
    ...coverageProvenance(cadenceConfig),
    ...(deepVerify ? { deepVerify } : {}),
    ...(deepVerifyMeta ? { deepVerifyMeta } : {}),
    ...(interactiveVerify ? { interactiveVerify } : {}),
    ...(interactiveVerifySkipped ? { interactiveVerifySkipped } : {}),
    ...(codeReviewFindings ? { codeReview: codeReviewFindings } : {}),
    ...(securityAuditFindings ? { securityAudit: securityAuditFindings } : {}),
    ...(boundaryScan ? { boundaryScan } : {}),
    ...(gateBypasses.length + evidenceFloorBypassesUsed.length > 0
      ? { gateBypasses: [...gateBypasses, ...evidenceFloorBypassesUsed] }
      : {}),
    stateAtSettle,
    // Phase 274 (T5→T4 gap fix, whole-branch review, then a code-review
    // finding): `acResultsWithEvidence` is `summary.acResults` verbatim
    // above (every AC, unobservable included — that field must stay
    // complete). `deriveAssuranceRecord` itself stays agnostic and correct:
    // it tallies whatever array it's handed. The bug was here, at the call
    // site — the full array was passed in, so an off-ladder AC's absent
    // `evidence` fell into the `?? 'unverified'` default and inflated
    // `evidenceTally`/`overall` exactly like a real failure would.
    // `offLadderExcludedIds` (computed once in `deriveEvidenceAndCheckFloor`,
    // covering BOTH the marker-based exclusion and the verifier-failure
    // catch-branch's direct re-classification — a first version of this fix
    // used only `isUnobservableAc` here and missed the catch-branch case,
    // caught by code-review) filters it out, making `evidenceTally`'s sum
    // mean "total OBSERVABLE ACs," consistent with D-H's off-ladder
    // placement everywhere else.
    // Phase 283 (283-01, T3): `gateBypasses` (this function's own parameter,
    // above) and `deepVerify` (this function's own parameter too) are both
    // already in local scope — threaded through verbatim as the third
    // argument so D-S/D-R can see them. `evidenceFloorBypassesUsed` is
    // deliberately NOT included here: every entry it ever contains is
    // hardcoded `severity: 'warn'` (`~line 1262` above), so it can never
    // trigger D-S's error-severity cap and folding it in would only add a
    // reader's doubt, not a behavior change. `exactOptionalPropertyTypes` is
    // on, so `deepVerify` — typed `Record<string, DeepVerdict> | undefined`
    // — needs the same conditional-spread shape already used a few lines up
    // for the SUMMARY's own `deepVerify` field, rather than a direct
    // assignment.
    assurance: deriveSettleAssuranceRecord(
      gates,
      acResultsWithEvidence.filter((r) => !offLadderExcludedIds.has(r.id)),
      {
        gateBypasses,
        ...(deepVerify ? { deepVerify } : {}),
      },
    ),
    ...(foreignBinaryMismatch ? { foreignBinaryMismatch } : {}),
  };

  // Phase 223 (T2): compute the content hash over `summary` as built above
  // (before this field is attached) and attach it — the digest never
  // includes `contentHash` itself, so it is always computed first.
  summary.contentHash = computeSummaryContentHash(summary);

  const summaryBase = join(cwd, '.cadence/phases', activePhase, `${state.activeDraft}-SUMMARY`);
  await atomicWriteJSON(`${summaryBase}.json`, summary);
  await atomicWriteText(`${summaryBase}.md`, renderSummaryMd(summary));

  // Phase 174: friction digest, purely derived from `summary` above — no
  // extra I/O. Best-effort: never blocks or fails settle. The digest is
  // kept in-memory regardless of whether the write below succeeds, so the
  // post-commit offer (below) can still use it even if the file write failed.
  let retroDigest: ReturnType<typeof buildRetroDigest> | undefined;
  try {
    retroDigest = buildRetroDigest(summary);
    if (cadenceConfig?.retro.enabled !== false) {
      await writeRetroArtifacts(retroDigest, {
        cwd,
        activePhase,
        draftId: state.activeDraft!,
        io,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    io.err(`note: retro artifact failed to write — ${msg}\n`);
  }

  // Phase 242 (T3, §7.3): route identified code-review findings into the
  // recommendation ledger as `source: 'review'` recs. Best-effort — matches
  // the retro-digest block above exactly: a failure here (e.g. a ledger
  // write error) never blocks or fails settle, and is never silent (AC-5).
  // Config-gated on `recommendations.autoRoute` (default on, same precedent
  // as `autoArchive` below). Skipped entirely when the code-review gate
  // didn't run at all (`codeReviewFindings` is `undefined` — never for the
  // gate having run with zero findings, which is `{}` and derives to no
  // candidates anyway) — no ledger read for a settle that never ran the gate.
  if (cadenceConfig?.recommendations.autoRoute !== false && codeReviewFindings) {
    try {
      const routingLedger = await readRecommendationLedger(cwd);
      // AC-2: a previously-routed finding can already be soft-archived
      // (`autoArchive` defaults on) by the time this phase is re-settled —
      // check BOTH arrays, or a re-settle would silently re-route it.
      const alreadyRoutedIds = new Set<string>();
      for (const rec of routingLedger.recommendations) {
        if (rec.sourceFindingId) alreadyRoutedIds.add(rec.sourceFindingId);
      }
      for (const rec of routingLedger.archived) {
        if (rec.sourceFindingId) alreadyRoutedIds.add(rec.sourceFindingId);
      }
      const pointer: RoutingSettlePointer = {
        phaseId: activePhase,
        draftId: summary.draftId,
        contentHash: summary.contentHash?.value ?? '',
        // Repo-relative, forward-slash artifact path — matches the existing
        // `kind: 'file'` Evidence.path convention elsewhere in the ledger
        // (e.g. `src/foo.ts`), not an absolute filesystem path.
        summaryPath: `.cadence/phases/${activePhase}/${state.activeDraft}-SUMMARY.json`,
      };
      const candidates = deriveRoutingCandidates(
        codeReviewFindings,
        alreadyRoutedIds,
        pointer,
        new Date(),
      );
      // Sequential, not Promise.all: addRecommendation re-reads the ledger
      // and mints the next id from what it read each call — concurrent
      // writes would collide ids and lose writes.
      for (const candidate of candidates) {
        await addRecommendation(cwd, candidate);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      io.err(`note: finding-ledger routing failed — ${msg}\n`);
    }
  }

  // Phase 145: advance any recommendation converted into the phase that just
  // settled to `settle-pending` (visible, not archived — a reminder to confirm
  // shipping). Best-effort + config-gated (`recommendations.autoArchive`,
  // default on, the same flag phase 102 used) — a failure here never blocks or
  // fails the settle. Replaces phase 102's auto-archive-on-settle behavior.
  const settledPhase = state.activePhase!;
  if (cadenceConfig?.recommendations.autoArchive !== false) {
    try {
      if (opts.shipRef) {
        // Phase 148: --ship-ref shortcut. Promote every `converted` rec
        // targeting this phase straight to `shipped` instead of the default
        // settle-pending advance, reusing the existing tested
        // `converted → shipped` transition (no new transition logic).
        const ledger = await readRecommendationLedger(cwd);
        const shipTargets = ledger.recommendations.filter(
          (r) => r.status === 'converted' && r.convertedToPhaseId === settledPhase,
        );
        for (const rec of shipTargets) {
          const res = await runRecommendationPromotion(cwd, rec.id, {
            status: 'shipped',
            shippedRef: opts.shipRef,
          });
          if (res.ok) {
            io.out(`recommendation ${rec.id} moved to shipped (--ship-ref)\n`);
          }
        }
      } else {
        const settlePendingRecIds = await runAdvanceConvertedToSettlePendingForPhase(
          cwd,
          settledPhase,
        );
        for (const rid of settlePendingRecIds) {
          io.out(`recommendation ${rid} moved to settle-pending (converted phase settled)\n`);
        }
      }
    } catch (err) {
      // best-effort: leave the rec untouched, keep settling.
      const msg = err instanceof Error ? err.message : String(err);
      io.err(`note: converted-recommendation advance failed — ${msg}\n`);
    }
  }

  const draftId = state.activeDraft!;
  state.openDrafts = state.openDrafts.filter((d) => d.id !== draftId);
  state.activeDraft = null;
  state.activeTask = null;
  state.loopPosition = 'IDLE';
  state.tier = null;
  await backend.commit(state);
  io.out(`Settled ${draftId}\n`);

  await noteMissingRoadmapEntries(cwd, activePhase, io);

  // Phase 174: the interactive GitHub-issue offer runs AFTER the state
  // commit, deliberately — an open prompt sitting between the SUMMARY write
  // and the commit would let a Ctrl-C strand the loop mid-BUILD despite a
  // SUMMARY already existing, and could collide with the optimistic-
  // concurrency revision check (Phase 173) on settle's own final commit.
  // By this point IDLE is already durable; nothing below can undo it.
  if (retroDigest) {
    try {
      await runRetroOffer(retroDigest, {
        cwd,
        activePhase,
        draftId,
        io,
        interactivity,
        isRealTTY: Boolean(process.stdin.isTTY),
        createPrompter: createDefaultPrompter,
        cadenceConfig,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      io.err(`note: retro issue offer failed — ${msg}\n`);
    }
  }

  const messages = renderSettledMessages({
    draftId,
    criteria: draft.acceptanceCriteria,
    gates,
    bypasses: [...gateBypasses, ...evidenceFloorBypassesUsed],
    ...(deepVerify ? { deepVerify } : {}),
    ...(interactiveVerify ? { personVerdicts: interactiveVerify } : {}),
    personSkipped: interactiveVerifySkipped !== undefined,
    ...wordingFacts,
  });
  return { exitCode: 0, data: { settled: draftId, acResults: acResultsWithEvidence, messages } };
}

/**
 * Phase 320 (T2, rec-20261004-001): after a successful settle, name on
 * stderr each roadmap file that uses its phase convention but has no entry
 * for the settled phase. Detection only — roadmap prose is never
 * auto-generated (phase 259), so nothing is written. Best-effort observer:
 * each file is read independently (absent/unreadable → null, so one bad file
 * never hides the other's genuine miss), and the outer catch swallows every
 * error so this can never throw, change the exit code, or touch stdout.
 */
async function noteMissingRoadmapEntries(
  cwd: string,
  activePhase: string,
  io: CommandIO,
): Promise<void> {
  try {
    const n = phaseNumber(activePhase);
    if (n === null) return;
    const readOrNull = async (file: RoadmapEntryFile): Promise<string | null> => {
      try {
        return await readFile(join(cwd, '.cadence', file), 'utf8');
      } catch {
        return null;
      }
    };
    const missing = missingRoadmapEntries({
      phaseNumber: n,
      roadmapText: await readOrNull('ROADMAP.md'),
      milestonesText: await readOrNull('MILESTONES.md'),
    });
    if (missing.length === 0) return;
    const forms: string[] = [];
    if (missing.includes('ROADMAP.md')) {
      forms.push(`a "### Phase ${n} — <title>" heading to .cadence/ROADMAP.md`);
    }
    if (missing.includes('MILESTONES.md')) {
      forms.push(`a "- **Phase ${n}** — <summary>" bullet to .cadence/MILESTONES.md`);
    }
    io.err(
      `note: phase ${n} has no roadmap entry in ${missing.join(' and ')} — add ` +
        `${forms.join(' and/or ')} before committing this settle ` +
        `(roadmap prose is never auto-generated).\n`,
    );
  } catch {
    // best-effort: a roadmap observation failure never affects settle.
  }
}

/**
 * Phase 275 (275-01, T4): surfaces per-task-verify's already-persisted
 * per-task provenance (`progress.tasks[id].perTaskVerify`, populated during
 * BUILD by `recordTaskOutcome`) into `gates[]` — one entry per task
 * execution, keyed by `taskId` so distinct tasks running under different
 * providers are never collapsed into a single row (unlike
 * `verifierRollup`'s distinct-pair fold one layer up). `observedProvider`/
 * `observedModel` are used (not `provider`/`model`) so
 * `deriveAssuranceRecord`'s rollup fold stays structurally blind to these
 * entries (see `dec-20260808-008`/`dec-20260811-002`). `status: 'ran'` is
 * recorded uniformly for `pass`/`concerns`/`refuse`-bypassed verdicts alike
 * — an unbypassed refuse never reaches PROGRESS.json at all, so every
 * refuse-shaped record here already carries `bypassed: true`; the audit
 * trail for the bypass itself lives in `gateBypasses[]`, a distinct
 * mechanism this helper does not touch.
 */
function perTaskVerifyGateEntries(progress: ProgressJson): GateProvenance[] {
  const entries: GateProvenance[] = [];
  for (const [taskId, task] of Object.entries(progress.tasks)) {
    const record: PerTaskVerifyRecord | undefined = task.perTaskVerify;
    if (!record) continue;
    entries.push({
      gate: 'per-task-verify',
      status: 'ran',
      taskId,
      observedProvider: record.provider,
      ...(record.model ? { observedModel: record.model } : {}),
    });
  }
  return entries;
}

/**
 * `cadence settle run` — close the loop: run the settle gate stack, write
 * SUMMARY.{json,md}, and return to IDLE. Faithful extraction of the former CLI
 * action body (process streams + exit code routed through `io`/the result).
 */
export async function settleService(
  repoRoot: string,
  opts: SettleArgs,
  io: CommandIO,
): Promise<CommandResult> {
  const cwd = repoRoot;
  // Phase 347 (347-01, T2): dry-run-only usage rules, before anything runs.
  if (opts.dryRun === true) {
    const usageError = dryRunUsageError(opts);
    if (usageError !== null) {
      io.err(usageError);
      return { exitCode: 2, data: { refusal: { at: 'usage', reason: usageError.trim() } } };
    }
  }
  const dryRun: DryRunSession | null =
    opts.dryRun === true ? { recorder: createDryRunRecorder(), io, draftId: null } : null;
  // Phase 394 (394-01): criterion names for the plain wording; empty until the
  // DRAFT is parsed.
  let acNames: AcNames = {};
  try {
    const preconditionResult = await loadSettlePreconditions(cwd, io, dryRun?.recorder);
    if (!preconditionResult.ok) {
      return dryRun
        ? finishDryRun(dryRun, { refusal: preconditionResult.refusal })
        : withRefusal(preconditionResult.result, preconditionResult.refusal, acNames);
    }
    const { backend, state, activePhase, draftPath, draft, draftRaw, progress } = preconditionResult.data;
    if (dryRun) dryRun.draftId = state.activeDraft;
    acNames = Object.fromEntries(draft.acceptanceCriteria.map((ac) => [ac.id, ac.name]));

    // Phase 288 (288-01, T3): a genuinely-empty AC set (parses fine, no
    // malformed heading — that's a separate parse-time failure, T1) is
    // schema-legal (D-AD) and settle must still be able to complete for
    // one. But left unflagged, `acResults: []` sails through
    // structural-verifier / test-coverage / evidence-floor / the
    // completeness check with nothing to check, and `settle run --auto`
    // exits 0 with an `assurance.overall` verdict that reads as an
    // unqualified pass. Fire this as early as `draft` is available — one
    // shared `settleService` handles BOTH `settle run --auto` and
    // interactive settle (there is no separate interactive entry point in
    // this file; `opts.auto` only changes downstream branching), so this
    // single call site covers both. Unconditional on outcome (fires ahead
    // of the collision/gate-set checks below, on both the eventual
    // success and refusal paths) — the fact that nothing here can be
    // verified is true regardless of how this settle attempt resolves.
    // Guarded strictly on `.length === 0`, so a non-empty-AC draft's
    // output is completely unaffected (byte-identical).
    if (draft.acceptanceCriteria.length === 0) {
      io.err(
        'settle: this draft has zero acceptance criteria — nothing here can be verified, ' +
          'regardless of how this settle attempt resolves.\n',
      );
    }

    const explicit = mergePassShorthands(
      draft.acceptanceCriteria.map((ac) => ac.id),
      (opts.ac ?? []).map(parseAcArg),
      opts,
    );
    const explicitIds = new Set(explicit.map((a) => a.id));

    // Phase 214 (T4): parse --evidence-floor-bypass up front — fail fast on
    // malformed syntax before any gate work (deep-verify calls, etc.) runs.
    const evidenceFloorBypasses = (opts.evidenceFloorBypass ?? []).map(parseEvidenceFloorBypassArg);
    const evidenceFloorBypassById = new Map(evidenceFloorBypasses.map((b) => [b.id, b.reason]));

    const cadenceConfig = await loadConfig(cwd);

    const collisionRefusal = await checkPhaseCollisionBackstop(cwd, activePhase, cadenceConfig, opts, io);
    if (collisionRefusal) {
      return dryRun
        ? finishDryRun(dryRun, { refusal: collisionRefusal.refusal })
        : withRefusal(collisionRefusal.result, collisionRefusal.refusal, acNames);
    }

    // Phase 292 (Slice 3, T2): ONE pack resolution per settle run, hoisted
    // above `resolveSettleGateSet` (which needs it for `effectiveGateSet`)
    // and reused by `runAnomalyAndSkillAuditChecks` below (which needs it for
    // phase 291's skill-audit union). Best-effort per the
    // `config-explain/gather.ts` idiom: `resolvePacks` folds every
    // read/parse/schema failure into a per-pack `{error}` entry instead of
    // throwing, so this catch is unreachable defense-in-depth and the
    // reachable honesty path is unchanged — `checkUnresolvablePacks` still
    // surfaces every `{error}` pack loudly further down.
    let resolvedPacks: ResolvedPack[] = [];
    try {
      resolvedPacks = await resolvePacks(cwd, cadenceConfig);
    } catch {
      resolvedPacks = [];
    }

    const gateSetResult = resolveSettleGateSet(cwd, state, cadenceConfig, draft, resolvedPacks, opts, io);
    if (!gateSetResult.ok) {
      return dryRun
        ? finishDryRun(dryRun, { refusal: gateSetResult.refusal })
        : withRefusal(gateSetResult.result, gateSetResult.refusal, acNames);
    }
    const { gateSet, verifierOverride, foreignBinaryMismatch } = gateSetResult;

    const touchedFiles = Array.from(new Set(draft.tasks.flatMap((t) => t.files)));
    // Phase 174: computed once and reused by both the gate-registry ctx below
    // and the post-commit retro offer, rather than recomputing resolveInteractivity
    // twice against process.env/process.stdin.isTTY.
    const interactivity = resolveInteractivity(process.env, Boolean(process.stdin.isTTY));
    const settleCtx: SettleContext = buildSettleContext(
      cwd,
      activePhase,
      state,
      draft,
      progress,
      cadenceConfig,
      gateSet,
      opts,
      interactivity,
      explicitIds,
      touchedFiles,
      draftPath,
      draftRaw,
      verifierOverride,
      io,
    );
    // Phase 347 (347-01, T2): a dry run hands every consumer below the same
    // context with its side-effecting ports swapped for recording ones
    // (`withDryRunPorts`). Whether settle itself would prompt is decided on
    // the ORIGINAL context — the dry one takes the bypass path. One exception:
    // `require-tty` without a TTY, where settle's real prompter refuses at
    // construction (before reading stdin) and interactive-verdict refuses —
    // there the dry context keeps the original interactivity and prompter so
    // the dry run refuses exactly as settle does, and nothing ever prompts.
    let ctx: SettleContext = settleCtx;
    if (dryRun) {
      const isTTY = Boolean(process.stdin.isTTY);
      dryRun.promptIfReached =
        isInteractiveRequested(settleCtx) &&
        (settleCtx.interactivity === 'interactive' ||
          (settleCtx.interactivity === 'require-tty' && isTTY));
      dryRun.maxAttempts = cadenceConfig?.convergence?.maxAttempts ?? 3;
      // Read-only (the read port never throws): the count settle starts from.
      dryRun.attemptsSoFar = (await settleCtx.codeReviewSidecar.read()).attemptsSoFar;
      const dryCtx = withDryRunPorts(settleCtx, dryRun.recorder);
      ctx =
        settleCtx.interactivity === 'require-tty' && !isTTY
          ? { ...dryCtx, interactivity: settleCtx.interactivity, prompter: settleCtx.prompter }
          : dryCtx;
    }
    // Phase 247 (T2): resolve the clock seam once, here, so both the refused
    // and success paths below share the exact same default-vs-injected
    // resolution rather than each independently re-deriving it.
    const now = opts.now ?? (() => new Date().toISOString());

    const { acc, refused, gates: settleGates, findingsBypasses, causes } = await runSettleGates(ctx);
    // Phase 275 (275-01, T4; as-built): extended exactly once, before any
    // branch below, so all 5 downstream call sites (4
    // `writeRefusedSettleSummary` + the final `finalizeAndCloseSettle`) see
    // per-task-verify's entries uniformly regardless of how this settle
    // resolves. Prepended, not appended: per-task-verify already ran during
    // BUILD, temporally before this settle's own gate loop even starts, and
    // a widespread existing convention (~15 call sites) treats the LAST
    // entry in `gates[]` as "the gate that most recently ran/refused during
    // this settle's own loop" — appending would silently break that
    // convention for every settle whose draft has any `perTaskVerify`
    // records. Prepending preserves it while still surfacing the data.
    const gates = [...perTaskVerifyGateEntries(progress), ...settleGates];
    if (dryRun) {
      dryRun.gates = gates;
      dryRun.acc = acc;
      dryRun.findingsBypasses = findingsBypasses;
      // Settle prompts only if the loop actually reached interactive-verdict.
      dryRun.wouldPrompt =
        dryRun.promptIfReached === true && settleGates.some((g) => g.gate === 'interactive-verdict');
      if (dryRun.wouldPrompt) {
        io.err('settle --dry-run: interactive-verdict would prompt for AC verdicts; the walk is skipped\n');
        // dec-20261118-001: the verdict assumes every AC is confirmed, so AC
        // derivation sees exactly what the walk would have produced with
        // every AC confirmed: an `interactiveVerify` pass for each AC, which
        // settle counts as a user verdict (no `--auto` offender refusal).
        delete acc.interactiveVerifySkipped;
        acc.interactiveVerify = Object.fromEntries(
          draft.acceptanceCriteria.map((a) => [a.id, { verdict: 'pass' as const }]),
        );
      }
    }
    if (refused) {
      const last = gates[gates.length - 1];
      const gateRefusal: SettleRefusal = { at: last?.gate ?? 'gates', reason: last?.reason ?? '', causes };
      if (dryRun) return finishDryRun(dryRun, { refusal: gateRefusal });
      return withRefusal(
        await writeRefusedSettleSummary(
          cwd, activePhase, state, draft, progress, gates,
          acc.codeReview, acc.securityAudit, cadenceConfig, foreignBinaryMismatch, now, io,
        ),
        gateRefusal,
        acNames,
      );
    }

    const acDerivation = deriveSettleAcResults(acc, draft, progress, explicit, explicitIds, gateSet, opts, io);
    if (!acDerivation.ok) {
      if (dryRun) return finishDryRun(dryRun, { refusal: acDerivation.refusal });
      return withRefusal(
        await writeRefusedSettleSummary(
          cwd, activePhase, state, draft, progress, gates,
          acc.codeReview, acc.securityAudit, cadenceConfig, foreignBinaryMismatch, now, io,
        ),
        acDerivation.refusal,
        acNames,
      );
    }
    const {
      acResults,
      coverageBypassed,
      interactiveVerify,
      interactiveVerifySkipped,
      deepVerify,
      deepVerifyMeta,
      verifierFailure,
      codeReviewFindings,
      securityAuditFindings,
      boundaryScan,
    } = acDerivation.data;

    const anomalyResult = await runAnomalyAndSkillAuditChecks(
      ctx,
      draft,
      progress,
      cwd,
      cadenceConfig,
      gateSet,
      resolvedPacks,
      opts,
      state,
      coverageBypassed,
      deepVerify,
      interactiveVerify,
      verifierFailure,
      acc.flags.buildTestBypass,
      acc.flags.boundaryScanBypass,
      acc.flags.staleDraftBypass,
      acc.flags.openTasksBypass,
      gates,
      io,
      dryRun ? dryRunNotifier(dryRun.recorder) : undefined,
    );
    if (!anomalyResult.ok) {
      if (dryRun) return finishDryRun(dryRun, { refusal: anomalyResult.refusal });
      return withRefusal(
        await writeRefusedSettleSummary(
          cwd, activePhase, state, draft, progress, gates,
          acc.codeReview, acc.securityAudit, cadenceConfig, foreignBinaryMismatch, now, io,
          anomalyResult.skillStamps,
        ),
        anomalyResult.refusal,
        acNames,
      );
    }
    // Phase 332 (332-01, T3, D-CA dec-20261016-004): code-review/security-
    // audit findings bypasses (`runSettleGates`' `findingsBypasses`) join the
    // list here — a direct `GateBypass` push, the same shape `pack-resolution`,
    // `skill-audit` and `evidenceFloorBypassesUsed` use, NOT via
    // `anomalyToGateBypass`: code-review's `codeReviewHigh` emit (only when
    // `anomaly-notify` is in the gate set) goes straight to the notifier, and
    // security-audit emits no anomaly at all (settle's `emit.anomalies` is a
    // no-op), so neither bypass ever joins the `anomalies` array
    // `gateBypassesFromAnomalies` reads. Joined
    // into `gateBypasses` itself (not beside `evidenceFloorBypassesUsed`)
    // because `finalizeAndCloseSettle` hands only `gateBypasses` to
    // `deriveSettleAssuranceRecord` — that is what lets phase 283's D-S
    // error-severity cap see them. The refused SUMMARY records no
    // `gateBypasses` (Boundaries) because `writeRefusedSettleSummary` is never
    // handed this list, including the evidence-floor refusal below. Placed
    // after the generic bypass-echo loop: each gate already printed its own
    // stderr line, so no second echo.
    const gateBypasses = [...anomalyResult.gateBypasses, ...findingsBypasses];

    const evidenceResult = await deriveEvidenceAndCheckFloor(
      ctx,
      cadenceConfig,
      acc,
      acResults,
      deepVerify,
      evidenceFloorBypassById,
      io,
    );
    if (!evidenceResult.ok) {
      if (dryRun) return finishDryRun(dryRun, { refusal: evidenceResult.refusal });
      return withRefusal(
        await writeRefusedSettleSummary(
          cwd, activePhase, state, draft, progress, gates,
          acc.codeReview, acc.securityAudit, cadenceConfig, foreignBinaryMismatch, now, io,
          anomalyResult.skillStamps,
        ),
        evidenceResult.refusal,
        acNames,
      );
    }
    const { acResultsWithEvidence, evidenceFloorBypassesUsed, offLadderExcludedIds } = evidenceResult.data;

    // Phase 347 (347-01, T2): a dry run stops here — finalize (SUMMARY,
    // RETRO, ledgers, state to IDLE, the retro offer) never runs.
    if (dryRun) return finishDryRun(dryRun, { refusal: null });

    const wordingFacts = await gatherWordingFacts(ctx, acc, gates, acResults, anomalyResult.anomalies);
    return await finalizeAndCloseSettle(
      cwd,
      activePhase,
      backend,
      state,
      draft,
      progress,
      gates,
      acResultsWithEvidence,
      deepVerify,
      deepVerifyMeta,
      interactiveVerify,
      interactiveVerifySkipped,
      codeReviewFindings,
      securityAuditFindings,
      boundaryScan,
      gateBypasses,
      evidenceFloorBypassesUsed,
      cadenceConfig,
      opts,
      interactivity,
      io,
      foreignBinaryMismatch,
      now,
      offLadderExcludedIds,
      anomalyResult.skillStamps,
      wordingFacts,
    );
  } catch (err) {
    const formatted = formatCommandError('settle run', err);
    io.err(`${formatted}\n`);
    if (err instanceof LoopViolationError) {
      if (dryRun) {
        await recordLoopViolation(cwd, err, 'settle.run', dryRun.recorder);
      } else {
        await emitLoopViolation(cwd, err, 'settle.run');
      }
    }
    const errorRefusal: SettleRefusal = { at: 'error', reason: formatted, causes: [{ kind: 'error' }] };
    if (dryRun) return finishDryRun(dryRun, { refusal: errorRefusal });
    return withRefusal({ exitCode: 1 }, errorRefusal, acNames);
  }
}

/**
 * Phase 372 (372-01, T3): attach settle's own refusal to a non-dry-run
 * refusal result as `data.refusal`, keeping any data the result already has.
 * Phase 394 (394-01): the refusal's `causes` ride along, and the same facts
 * in plain words become `data.messages`.
 */
function withRefusal(result: CommandResult, refusal: SettleRefusal, acNames: AcNames): CommandResult {
  const existing =
    typeof result.data === 'object' && result.data !== null ? (result.data as Record<string, unknown>) : {};
  return { ...result, data: { ...existing, refusal, messages: renderRefusalMessages({ ...refusal, acNames }) } };
}

/**
 * Phase 347 (347-01, T2): the usage error for a flag `--dry-run` refuses, or
 * `null`. `--interactive` needs a human to record AC verdicts at a settle
 * that records nothing; `--ship-ref` only changes the finalize step a dry run
 * never reaches.
 */
function dryRunUsageError(opts: SettleArgs): string | null {
  const lines: string[] = [];
  if (opts.interactive === true) {
    lines.push(
      'settle run --dry-run: --interactive cannot be combined with --dry-run — an interactive AC walk ' +
        'needs a human to record verdicts, and a dry run records nothing.\n',
    );
  }
  if (opts.shipRef !== undefined) {
    lines.push(
      'settle run --dry-run: --ship-ref cannot be combined with --dry-run — --ship-ref only affects ' +
        "settle's finalize step (recommendation promotion), which a dry run never reaches.\n",
    );
  }
  return lines.length > 0 ? lines.join('') : null;
}

/** Phase 347 (347-01, T2): what a dry run has observed so far. */
interface DryRunSession {
  readonly recorder: DryRunRecorder;
  readonly io: CommandIO;
  draftId: string | null;
  /** Settle would prompt if its gate loop reached interactive-verdict. */
  promptIfReached?: boolean;
  /** …and it did (set after the gate loop). */
  wouldPrompt?: boolean;
  maxAttempts?: number;
  /** The code-review sidecar's attempt count before this run. */
  attemptsSoFar?: number;
  gates?: GateProvenance[];
  acc?: SettleAccumulator;
  findingsBypasses?: readonly GateBypass[];
}

/**
 * Phase 347 (347-01, T2): render the dry-run report, print it to stdout and
 * return it as data — exit 0 when settle would pass, 1 when it would refuse.
 */
function finishDryRun(session: DryRunSession, end: { refusal: DryRunRefusal | null }): CommandResult {
  const acc = session.acc;
  const { text, data } = renderSettleDryRunReport({
    draftId: session.draftId,
    gates: session.gates ?? [],
    findingsBypasses: session.findingsBypasses ?? [],
    refusal: end.refusal,
    ...(acc?.deepVerify ? { deepVerify: acc.deepVerify } : {}),
    ...(acc?.codeReview ? { codeReview: acc.codeReview } : {}),
    ...(acc?.securityAudit ? { securityAudit: acc.securityAudit } : {}),
    sidecarWrites: session.recorder.sidecarWrites,
    maxAttempts: session.maxAttempts ?? 3,
    ...(session.attemptsSoFar !== undefined ? { attemptsSoFar: session.attemptsSoFar } : {}),
    events: session.recorder.events,
    wouldPrompt: session.wouldPrompt === true,
  });
  session.io.out(text);
  return { exitCode: end.refusal ? 1 : 0, data };
}

/**
 * Phase 347 (347-01, T2): the dry-run counterpart of `emitLoopViolation`
 * (`notify/loop-violation.ts`): the same `anomaly-notify` membership probe and
 * the same `loop-violation` event, handed to {@link dryRunNotifier} so it lands
 * in `recorder.events` instead of a transport. Best-effort like the original.
 * Mirrored here rather than parameterizing the original because the dry run
 * must not change `emitLoopViolation`'s behaviour for its other callers.
 */
async function recordLoopViolation(
  cwd: string,
  err: LoopViolationError,
  source: string,
  recorder: DryRunRecorder,
): Promise<void> {
  try {
    const state = await new SimpleStateBackend(cwd).readState();
    const cfg = await loadConfig(cwd).catch(() => null);
    let resolvedPacks: ResolvedPack[] = [];
    if (cfg) {
      try {
        resolvedPacks = await resolvePacks(cwd, cfg);
      } catch {
        resolvedPacks = [];
      }
    }
    const gateSet = effectiveGateSet(state, cfg, null, resolvedPacks);
    if (!gateSet.gates.includes('anomaly-notify')) return;
    await dryRunNotifier(recorder).notify([
      {
        type: 'loop-violation',
        severity: 'error',
        message: err.message,
        context: {
          ...(err.expected !== undefined ? { expected: err.expected } : {}),
          ...(err.actual !== undefined ? { actual: err.actual } : {}),
          source,
        },
        ts: new Date().toISOString(),
      },
    ]);
  } catch {
    /* best-effort — never escalate from loop-violation recording */
  }
}
