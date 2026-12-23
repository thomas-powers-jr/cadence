import type {
  AnomalyEvent,
  CadenceConfig,
  CadenceState,
  AcEvidence,
  DeepVerdict,
  DeepVerifyMeta,
  Draft,
  Finding,
  GateProvenance,
  GateSet,
} from '@thomas-powers-jr/cadence-types';
import type { InteractiveVerdict } from '../verify/interactive.js';
import type { Interactivity } from './interactivity.js';
import type { RefusalCause } from './refusal-cause.js';
import type { Prompter } from '../verify/prompter.js';
import type { PerTaskVerifyRecord } from '../build/record.js';
import type {
  VerifierPort,
  VerifyInput,
  VerifyResult,
  VerifyTestRef,
  CodeReviewInput,
  CodeReviewResult,
  CodeReviewFinding,
  SecurityAuditInput,
  SecurityAuditResult,
} from '../contracts/index.js';

/** Canonical PROGRESS.json shape settle reads. settle.ts imports this (and
 *  AcResult below) rather than redefining them locally.
 *
 *  Phase 280 (280-01, T8): note there is a THIRD, independent `ProgressFile`
 *  interface at `packages/core/src/status.ts` (imported by `services/`
 *  status/settle code as `ProgressFile`, not `services/status.ts` itself —
 *  that file has no interface of its own, it just re-exports `loadStatus`/
 *  `renderStatus`). It is deliberately NOT widened with the fields below —
 *  out of scope for this phase. */
export interface ProgressJson {
  draftId: string;
  tasks: Record<
    string,
    {
      status: string;
      notes: string;
      touchedFiles: string[];
      updatedAt: string;
      /** Phase 275 (275-01, T1): per-task-verify's already-persisted verdict,
       *  mirrored from `build/record.ts`'s `ProgressJson` shape so settle can
       *  read `progress.tasks[id].perTaskVerify` (T4) without importing that
       *  file's narrower, differently-scoped `ProgressJson` interface. */
      perTaskVerify?: PerTaskVerifyRecord;
      /** Phase 280 (280-01, T8): dispatch-contract additions, mirrored from
       *  `build/record.ts`'s `ProgressJson` shape for the same reason as
       *  `perTaskVerify` above — additive/optional, populated by T11's real
       *  wiring, not by this file. */
      execution?: 'inline' | 'dispatch';
      isolation?: 'worktree' | 'none';
      modelClass?: 'mechanical' | 'standard' | 'complex';
      /** Phase 349 (349-01, T3): whether a host hook event was live when
       *  `build task` recorded this row, mirrored from `build/record.ts`.
       *  Absent on pre-349 rows and on rows written by `block` /
       *  `needs-context`; absent counts as observed. Read by skill-audit to
       *  name the tasks recorded without live hooks. */
      hooksObserved?: boolean;
    }
  >;
}

/** An AC verdict row destined for SUMMARY.acResults. */
export interface AcResult {
  id: string;
  pass: boolean;
  note?: string;
  /** Phase 140: strongest evidence class found for this AC (independent of
   *  `pass`/`fail`), derived post-gate-loop. */
  evidence?: AcEvidence;
}

/** Stderr seam. Defaults to process.stderr.write; tests inject a capture. */
export interface IoPort {
  err(s: string): void;
}

/**
 * Injected verifier collaborators. Phase 40.1 consolidates behind this; gates
 * never import a *-factory directly. 39.1 defines ONLY `deep` (what it
 * exercises); 39.4/39.5 add members when those gates are extracted.
 *
 * Phase 234: each member is restated as the published `VerifierPort<I, R>`
 * contract (`../contracts/index.js`) at that family's own input/result
 * types — no member added, no member removed, no bespoke per-member call
 * signature. Of the three members here, only `securityAudit`'s *port* already
 * carried the optional `{ signal?; traceId? }` second parameter (Phase 184);
 * `deep` and `codeReview` were both declared arity-1, so the restatement
 * widens their type-level call signature by the port's optional
 * `VerifierCallOptions`. Note the distinction: the underlying `Verifier`
 * interface (`verify/verifier.ts`) that backs `deep` has always accepted
 * `opts` — but this *port* did not expose it, and it is the port that is
 * being restated. That widening is source-compatible (every real call site
 * still passes one argument) and changes no runtime behaviour.
 */
export interface VerifierPorts {
  readonly deep: VerifierPort<VerifyInput, VerifyResult>;
  /** Code-review verifier (Phase 39.4), lazily `selectCodeReviewVerifier`. */
  readonly codeReview: VerifierPort<CodeReviewInput, CodeReviewResult>;
  /** Security-audit verifier (Phase 39.5), lazily `selectSecurityAuditVerifier`.
   *  Phase 184: `opts` mirrors `SecurityAuditVerifier.verify`'s optional
   *  `{ signal?; traceId? }` second parameter — the real gate call site
   *  passes a per-run `traceId`. Phase 234: that shape is now exactly the
   *  published `VerifierCallOptions`, via `VerifierPort`. */
  readonly securityAudit: VerifierPort<SecurityAuditInput, SecurityAuditResult>;
}

/**
 * Notification collaborator. Phase 42.1 consolidates the emitUnconverged spine
 * behind this. 39.1 defines only the `anomalies` finalizer hook it needs;
 * 39.4/39.7 add `codeReviewHigh`/`unconverged` members when those gates land.
 */
export interface EmitPort {
  anomalies(events: AnomalyEvent[]): Promise<void>;
  /** code-review-high anomalies (Phase 39.4). Wraps emitCodeReviewHigh over the
   *  selected notifier; the anomaly-notify membership guard is the gate's. */
  codeReviewHigh(
    findings: Record<string, CodeReviewFinding[]>,
    info: { provider: string; bypassed: boolean },
  ): Promise<void>;
  /** code-review unconverged escalation anomaly (Phase 39.4). */
  codeReviewUnconverged(info: {
    draftId: string;
    attempts: number;
    maxAttempts: number;
    findings: number;
    provider: string;
    model?: string;
    bypassed?: boolean;
  }): Promise<void>;
  /** skill-audit-miss anomaly (Phase 39.6 — checks/skill-audit). Wraps
   *  emitSkillAuditMiss over the selected notifier. UNCONDITIONAL — NOT under the
   *  anomaly-notify guard (a strict phase failing the requirement must still
   *  leave an audit trail). */
  skillAuditMiss(payload: {
    required: string[];
    invoked: string[];
    missing: string[];
    severity: 'warn' | 'error';
    bypassed?: boolean;
    unenforceable?: boolean;
  }): Promise<void>;
}

/**
 * Convergence sidecar collaborator (Phase 39.4). The gate owns the JSON byte
 * layout; the settle adapter owns the path + atomic write. `read()` yields the
 * prior failing-attempt count + history (absent/corrupt/legacy → {0, []}).
 * Reused by the 39.5 security-audit gate.
 */
export interface ConvergenceSidecar {
  read(): Promise<{ attemptsSoFar: number; history: unknown[] }>;
  write(text: string): Promise<void>;
}

/**
 * Result of the build-test-must-pass runner (Phase 39.2). `ran:false` means no
 * `verification.testCommand` is configured — the gate passes with a note rather
 * than guessing a command. `ok` is meaningful only when `ran === true`.
 */
export interface TestRunResult {
  readonly ran: boolean;
  readonly ok: boolean;
  readonly exitCode?: number;
  readonly command?: string;
  /** Phase 346 (346-01): set only on a failing run (`ok: false`) — a bounded
   *  tail (at most the last 40 lines and 8 KiB) of the command's combined
   *  stdout+stderr, with escape sequences and control characters stripped and
   *  secrets redacted. Observation only: it never affects `ok`.
   *  Absent on a passing run, on a `ran: false` run, and on a failing run
   *  that captured no output (never an empty string). */
  readonly outputTail?: string;
}

/**
 * Subprocess collaborator for the build-test-must-pass gate (Phase 39.2).
 * Injected so the gate (and its tests) never spawn a real process; settle
 * builds it from `config.verification.testCommand`.
 */
export interface RunnerPort {
  test(): Promise<TestRunResult>;
}

/**
 * Prompter collaborator for the interactive-verdict gate (Phase 39.3).
 * `create()` builds the prompter (scripted via CADENCE_PROMPTER_SCRIPT, else
 * StdinPrompter) and may throw on a non-TTY — the gate turns that throw into a
 * refusal. The env/TTY construction policy lives in the settle-side adapter.
 */
export interface PrompterPort {
  create(): Prompter;
}

/** The subset of `settle run` flags gates read. Grows as gates are extracted. */
export interface SettleOpts {
  readonly force?: boolean;
  readonly auto?: boolean;
  readonly deep?: boolean;
  readonly allowMissingCoverage?: boolean;
  readonly allowVerifierFailure?: boolean;
  readonly allowStaleDraft?: boolean;
  readonly allowOpenTasks?: boolean;
  readonly allowFailingBuild?: boolean;
  readonly interactive?: boolean;
  readonly allowCodeReviewFailure?: boolean;
  readonly allowSecurityAuditFailure?: boolean;
  /** --allow-skill-audit-miss (Phase 39.6, skill-audit check). */
  readonly allowSkillAuditMiss?: boolean;
  /** --allow-boundary-scan-failure (Phase 156, boundary-scan gate). */
  readonly allowBoundaryScanFailure?: boolean;
  /** --allow-unresolvable-pack (Phase 291, pack-resolution check). */
  readonly allowUnresolvablePack?: boolean;
}

/** Everything a gate may read. Built once, before the gate loop. Readonly. */
export interface SettleContext {
  readonly cwd: string;
  readonly state: CadenceState;
  readonly draft: Draft;
  readonly progress: ProgressJson;
  readonly config: CadenceConfig | null;
  readonly gateSet: GateSet;
  readonly opts: SettleOpts;
  /** Phase 116: resolved non-TTY interactivity mode (`resolveInteractivity` over
   *  env + `process.stdin.isTTY`, computed by the settle-side adapter). `bypass`
   *  makes the interactive-verdict gate skip its walker and pass instead of
   *  refusing on a non-TTY. Absent → treated as attempt-prompt (back-compat). */
  readonly interactivity?: Interactivity;
  readonly explicitIds: ReadonlySet<string>;
  readonly touchedFiles: readonly string[];
  /** Shared, lazily-evaluated test-coverage scan; memoized so it runs at most
   *  once per settle (the inline gates scan it independently today). */
  coverage(): Promise<Map<string, VerifyTestRef[]>>;
  /** Memoized DRAFT.md mtime in ms (Phase 39.2, for the draft-read gate);
   *  `null` when there is no DRAFT or the stat fails. */
  draftMtimeMs(): Promise<number | null>;
  /** Memoized content hash of the DRAFT (Phase 340, for the draft-read gate):
   *  `draftContentHash` (sha256 of the normalized text) of the exact DRAFT text
   *  settle's preconditions read and parsed for this run — never a re-read, so
   *  what is hashed is what was parsed. Always non-null from settle (a failed
   *  read aborts the preconditions); `null` is for contexts without the text.
   *  Only called by draft-read when the mtime is newer and a stamp exists. */
  draftContentHash(): Promise<string | null>;
  /** Memoized `git diff --no-color <merge-base> -- <touchedFiles>` (Phase 39.4;
   *  merge-base basis since phase 307 / issue #501), where the merge-base is
   *  with `origin/<phaseGuard.integrationRef>` or the local ref, so committed
   *  phase work is included (tracked files only; never-added files are not).
   *  Falls back to the `HEAD` diff when no base
   *  resolves, with a stderr notice (see `services/settle-diff.ts`); empty
   *  outside a git work tree. Shared by deep-verify, code-review and
   *  security-audit. */
  diff(): string;
  readonly verifiers: VerifierPorts;
  readonly emit: EmitPort;
  readonly runner: RunnerPort;
  readonly prompter: PrompterPort;
  /** Code-review convergence sidecar (Phase 39.4). */
  readonly codeReviewSidecar: ConvergenceSidecar;
  readonly io: IoPort;
  /** Phase 241 (T1): gate-provenance entries recorded so far this settle, in
   *  GATE_ORDER. The registry (`runSettleGates`) populates a frozen snapshot
   *  of its own accumulating `gates: GateProvenance[]` onto a per-gate copy
   *  of this context before invoking each gate's `impl` — a gate reads only
   *  what ran/was skipped/refused *before* its own turn, never what comes
   *  after. Optional/additive so every existing `SettleContext` literal
   *  (production and test) keeps compiling unchanged; absent or empty both
   *  mean "nothing recorded yet" — a reader should treat a missing field the
   *  same as an empty array, never as "unknown".
   *
   *  `Readonly<GateProvenance>` is deliberate, not decorative: `readonly T[]`
   *  alone constrains the array's shape while leaving each entry's fields
   *  writable, so `ctx.gateProvenance[0].status = 'refused'` would compile
   *  cleanly with no cast and — before the registry's two-level freeze —
   *  would have rewritten the entry that lands in `SUMMARY.json.gates`.
   *  Marking the element type readonly makes that a compile error, so the
   *  runtime freeze is a backstop rather than the only guard. */
  readonly gateProvenance?: readonly Readonly<GateProvenance>[];
}

/**
 * Phase 344 (344-01, T3): the isolation flags a host-cli verifier recorded on
 * its result (`tagHostCliIsolation` in `verify/verifier.ts`, a NON-ENUMERABLE
 * `hostCliIsolation` property), or `undefined` when it recorded none: the mock
 * or any other provider, isolation off, a call that fell back to mock, a
 * host-cli verifier that returned without spawning. Returns a copy, so a
 * caller that stores or mutates the list cannot change what a later read
 * returns.
 *
 * Lives here, not beside the writer, because the gates may not import
 * `verify/verifier.js` (the phase 234 `no-restricted-imports` zone) - the same
 * split as `providerSelection`, written in `verify/verifier-factory.ts` and
 * read by name in `verify/converge.ts`. The parameter is a minimal structural
 * shape rather than the three result interfaces, which stay unchanged;
 * `provider: string` keeps the type from being all-optional ("weak"), which
 * would reject those interfaces.
 */
export function readHostCliIsolation(res: {
  provider: string;
  hostCliIsolation?: readonly string[];
}): string[] | undefined {
  const flags = res.hostCliIsolation;
  return Array.isArray(flags) ? [...flags] : undefined;
}

/** Cross-cutting flags a gate sets for the finalizers to read. */
export interface GateFlags {
  coverageBypassed?: boolean;
  /** Phase 226 (T3): true iff build-test-must-pass proceeded specifically
   *  because a failing test run was let through via --allow-failing-build or
   *  --force while the gate was NOT sealed — never set on a genuinely
   *  passing run or a sealed refusal. Mirrors `coverageBypassed`'s role: lets
   *  the registry's gate-provenance collection report "skipped (bypassed)"
   *  instead of a misleading "ran". */
  buildTestBypassed?: boolean;
  /** Phase 346 (346-01): set on exactly the same bypass fall-through as
   *  `buildTestBypassed` above (a failing suite let through while the gate
   *  was NOT sealed), carrying what that bypass actually was — `flag` is the
   *  flag that fired (`--allow-failing-build` whenever it is set, else
   *  `--force`, the registry.ts rule), `command` and `exitCode` the failing
   *  test run, `outputTail` its bounded output tail when one was captured.
   *  Settle turns it into an error-severity `build-test-must-pass`
   *  `GateBypass` whose `detail` counts the tail lines the notice showed, or under hide the lines captured and hidden (the
   *  tail itself is never recorded, dec-20261113-002). A separate field rather than
   *  widening the boolean, following the phase 332 `reviewFindingsBypass`
   *  precedent: provenance collection keeps reading `buildTestBypassed`. */
  buildTestBypass?: {
    readonly flag: '--allow-failing-build' | '--force';
    readonly command: string;
    readonly exitCode: number;
    readonly outputTail?: string;
    /** Phase 348 (348-01): set only under
     *  `verification.buildTestOutputTail: "hide"` when a tail was captured —
     *  the number of tail lines the gate's notice counted and did not print.
     *  Carried instead of `outputTail`, never beside it; settle writes the
     *  hidden `detail` text from it. Absent under show and for a silent run. */
    readonly hiddenTailLines?: number;
  };
  /** Phase 226 (T3): true iff boundary-scan proceeded past a real
   *  out-of-boundary finding via --force or --allow-boundary-scan-failure
   *  while the gate was NOT sealed. Same provenance-parity role as
   *  `coverageBypassed`/`buildTestBypassed` above. */
  boundaryScanBypassed?: boolean;
  /** Phase 352 (352-01): set on every boundary-scan bypass return, beside
   *  `boundaryScanBypassed` (an unsealed gate let something through via
   *  `--allow-boundary-scan-failure` or `--force`), carrying what that bypass
   *  actually was — `flag` is the flag that fired (`--allow-boundary-scan-failure`
   *  whenever it is set, else `--force`, the registry.ts rule); `causes` lists,
   *  in the order `merge-base` then `offenders`, whether an `upstream-failed`
   *  base was let through (committed files not scanned) and whether
   *  out-of-boundary files were let through; `offenders` the repo-relative
   *  offending paths as the gate reported them (`[]` when none). Settle turns
   *  each cause into an error-severity `boundary-scan` `GateBypass`. A
   *  separate field rather than widening the boolean, following the phase 346
   *  `buildTestBypass` precedent: provenance collection keeps reading
   *  `boundaryScanBypassed`. */
  boundaryScanBypass?: {
    readonly flag: '--allow-boundary-scan-failure' | '--force';
    readonly causes: readonly ('merge-base' | 'offenders')[];
    readonly offenders: readonly string[];
  };
  /** Phase 386 (386-01): set only when draft-read passed because
   *  `--allow-stale-draft` let a DRAFT.md edited after approve through (the
   *  mtime is newer than `draftReadAt` and the content check did not clear it:
   *  no stamp, an unavailable hash, or a different hash). `reason` names the same mtime and draftReadAt values the refusal
   *  names. Settle turns it into a warn-severity `draft-read` `GateBypass`.
   *  Absent on every other pass. */
  staleDraftBypass?: {
    readonly flag: '--allow-stale-draft';
    readonly reason: string;
  };
  /** Phase 386 (386-01): set only when structural-verifier passed because
   *  `--allow-open-tasks` or `--force` let non-terminal PROGRESS.json tasks
   *  through. `flag` is `--allow-open-tasks` whenever it is set, else
   *  `--force`; `reason` is the text the gate's stderr line puts in
   *  parentheses (`<n> task(s) not terminal: <id> <status>, ...`). Settle
   *  turns it into an error-severity `structural-verifier` `GateBypass`.
   *  Absent when every task is terminal. */
  openTasksBypass?: {
    readonly flag: '--allow-open-tasks' | '--force';
    readonly reason: string;
  };
  verifierFailure?: { message: string; provider?: string };
  /** Phase 248 (T1): set iff a *review* verifier (code-review or
   *  security-audit — never deep-verify) failed to run and the gate
   *  proceeded anyway via a bypass.
   *  Deliberately distinct from `verifierFailure` above: that field feeds
   *  `notify/collect.ts`'s anomaly emission, which is hardcoded to attribute
   *  the failure to `deep-verify` and record it in `SUMMARY.gateBypasses`.
   *  Reusing `verifierFailure` for code-review/security-audit would
   *  fabricate a false `deep-verify` bypass record for a gate that never
   *  ran. No `model` sub-field, matching `verifierFailure`'s own actual
   *  shape — `deep-verify.ts` never threads a model through it either. */
  reviewVerifierFailure?: { message: string; provider?: string };
  /** Phase 267 (267-01, T2): set iff code-review/security-audit had a REAL
   *  finding (a HIGH code-review finding or a CRITICAL security-audit
   *  finding) that was waved through via --force or the gate-specific
   *  --allow-*-failure flag — i.e. the gate's `outcome:'pass'` return does
   *  NOT mean "nothing was found," it means "something was found and
   *  bypassed." Distinct from `reviewVerifierFailure` (the verifier call
   *  itself never returned): here the verifier ran and reported findings.
   *  Required so `registry.ts`'s mock-identified-clean-pass abstention
   *  (dec-20260809-004) does not mislabel a bypassed real finding as a
   *  "clean pass" — a mock-identified pass is only abstained when this flag
   *  is absent/false. */
  reviewFindingsBypassed?: boolean;
  /** Phase 332 (332-01, T3, D-CA dec-20261016-004): set on exactly the same
   *  findings-bypass fall-through as `reviewFindingsBypassed` above, carrying
   *  what that bypass actually was — `flag` is the very value the gate's own
   *  stderr line printed (`--force` wins when both flags are set, D-CB
   *  dec-20261016-005), `count` the number of bypassed refusing findings
   *  (code-review's HIGHs / security-audit's CRITICALs), `highestSeverity`
   *  the most severe of them. `registry.ts` turns it into one error-severity
   *  `GateBypass` per gate (`RunGatesResult.findingsBypasses`). A separate
   *  field rather than widening the boolean: the registry's mock-abstain
   *  guard compares `reviewFindingsBypassed !== true` and must keep doing so. */
  reviewFindingsBypass?: {
    flag: string;
    count: number;
    highestSeverity: Finding['severity'];
  };
  /** Phase 232: verifier identity that actually ran a gate (currently set
   *  only by `code-review`/`security-audit`), for the registry to merge onto
   *  that gate's persisted GateProvenance entry (`provider`/`model`) without
   *  the registry importing gate-specific verifier types.
   *
   *  Phase 263 (T3): `providerSelection` widens this internal runtime shape
   *  additively, mirroring `GateProvenanceZ.providerSelection`
   *  (`@thomas-powers-jr/cadence-types`) one level up the same three-value
   *  enum. `'configured'`/`'fallback'` come from `verify/verifier-factory.ts`'s
   *  universal tagging (threaded through untouched by the gate); `'empty-diff'`
   *  is gate-level, diff-scoped knowledge only `code-review`/`security-audit`
   *  compute themselves (T4) — this file does not compute either value, only
   *  names the shape both producers (T3's tagging, T4's gates) write into. */
  verifierIdentity?: {
    family: string;
    model?: string;
    providerSelection?: 'configured' | 'fallback' | 'empty-diff';
    /** Phase 344 (344-01, T3): the isolation flags the host-cli review agent
     *  was spawned with, copied by the gate from its verifier result
     *  (`readHostCliIsolation`). Present only when a host-cli child ran with
     *  isolation on; the registry lifts it onto
     *  `GateProvenanceZ.hostCliIsolation`. */
    hostCliIsolation?: string[];
  };
  /** Phase 275 (275-01, T1): verifier identity that actually ran a gate whose
   *  provider/model must NOT feed `deriveAssuranceRecord`'s `verifierRollup`/
   *  `overall` fold (currently `deep-verify` and, at settle time,
   *  `per-task-verify`) — structurally separate from `verifierIdentity`
   *  above, which IS read by that fold. `registry.ts`'s
   *  `observedVerifierIdentityProvenance()` maps this onto
   *  `GateProvenanceZ.observedProvider`/`observedModel`, a distinct field
   *  pair `deriveAssuranceRecord` never reads (AC-3's safety property). Same
   *  shape as `verifierIdentity` minus `providerSelection` — deep-verify has
   *  no analogous fallback/empty-diff distinction to carry. */
  observedVerifierIdentity?: {
    family: string;
    model?: string;
    /** Phase 344 (344-01, T3): as `verifierIdentity.hostCliIsolation` above,
     *  for `deep-verify`. Never set on the `--allow-verifier-failure` path,
     *  whose identity is built from config, not from a verifier result. */
    hostCliIsolation?: string[];
  };
}

/**
 * The shared bag the driver owns: gate `summaryPatch`es merge here; finalizers
 * read + write it too. `acResults` is finalizer-built, not a gate contribution.
 */
export interface SettleAccumulator {
  deepVerify?: Record<string, DeepVerdict>;
  /** Phase 70: run-level provenance for the deep-verify pass. */
  deepVerifyMeta?: DeepVerifyMeta;
  interactiveVerify?: Record<string, InteractiveVerdict>;
  /** Phase 116: walker auto-skipped in a non-TTY (mutually exclusive with above). */
  interactiveVerifySkipped?: 'non-tty';
  codeReview?: Record<string, Finding[]>;
  securityAudit?: Finding[];
  /** Phase 156: audit trail for a bypassed boundary-scan refusal. */
  boundaryScan?: { offenders: string[] };
  acResults?: AcResult[];
  /** Phase 140: false when build-test-must-pass couldn't execute (no
   *  testCommand configured) — undefined/true means it ran normally. Read by
   *  the registry's gate-provenance collection and by AC-evidence derivation. */
  buildTestRan?: boolean;
  flags: GateFlags;
}

/**
 * A gate's entire contribution. No shared mutable state. `P` is the producer
 * accumulator the `summaryPatch` targets — defaults to `SettleAccumulator` so
 * settle gates and `mergeInto` are unchanged. The draft/build surfaces (Phase
 * 39.7) parameterize `P` with their own product type (e.g. `BuildProducts`)
 * while keeping the shared `{ outcome, summaryPatch?, flags? }` shape.
 */
export interface GateResult<P = SettleAccumulator> {
  readonly outcome: 'pass' | 'refuse';
  readonly summaryPatch?: Partial<P>;
  readonly flags?: GateFlags;
  /** Phase 170: human-readable refusal reason a gate impl attaches when
   *  `outcome === 'refuse'`, surfaced onto the refusing gate's provenance entry. */
  readonly reason?: string;
  /** Phase 394 (394-01): the facts behind a refusal, beside `reason`. Handed to
   *  `RunGatesResult.causes`, never to the provenance entry. */
  readonly causes?: readonly RefusalCause[];
}

export type GateImpl = (ctx: SettleContext) => Promise<GateResult>;

/**
 * Phase 141: is `gateId` in `config.gates.sealed`? A sealed gate ignores its
 * usual bypass flags (`--force`, `--allow-missing-coverage`,
 * `--allow-failing-build`) — the `test-coverage` and `build-test-must-pass`
 * gates each consult this before honoring a bypass. Loosely typed (`string`,
 * not `SettleGate`) to match `gates.sealed: string[]` in the config schema; a
 * typo in config just never matches at runtime rather than a type error.
 * Safe on a missing/null config or an absent/empty `gates.sealed` — never
 * throws, always `false` in that case.
 */
export function isGateSealed(ctx: SettleContext, gateId: string): boolean {
  return ctx.config?.gates?.sealed?.includes(gateId) ?? false;
}

/** Most-severe-first order of `Finding['severity']`. */
const FINDING_SEVERITY_ORDER = ['critical', 'high', 'medium', 'low'] as const satisfies readonly Finding['severity'][];

/**
 * Phase 332 (332-01, T3): the most severe severity among `findings`, or
 * `undefined` for an empty list. Shared by code-review and security-audit to
 * derive `GateFlags.reviewFindingsBypass.highestSeverity` from the findings
 * they actually bypassed rather than hardcoding it.
 */
export function highestFindingSeverity(
  findings: readonly Pick<Finding, 'severity'>[],
): Finding['severity'] | undefined {
  return FINDING_SEVERITY_ORDER.find((s) => findings.some((f) => f.severity === s));
}

/** Shallow-merge a GateResult's contribution into the accumulator. */
export function mergeInto(acc: SettleAccumulator, res: GateResult): void {
  if (res.summaryPatch) {
    const rest: Partial<SettleAccumulator> = { ...res.summaryPatch };
    delete rest.flags;
    Object.assign(acc, rest);
  }
  if (res.flags) {
    Object.assign(acc.flags, res.flags);
  }
}
