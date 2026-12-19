import { InvalidArgumentError, type Command } from 'commander';
import { settleService, type SettleArgs } from '../../services/settle.js';
import { refuse } from '../../services/io.js';
import { runServiceCommand } from '../json-output.js';
import type { VerifierProvider } from '../../verify/verifier-factory.js';

/** Commander arg-parser for `--verifier`: reject anything outside the four
 *  providers rather than silently downgrading (Phase 73 AC-3; 'host-cli'
 *  added Phase 165). */
function parseVerifier(value: string): VerifierProvider {
  if (value === 'mock' || value === 'anthropic' || value === 'local' || value === 'host-cli') {
    return value;
  }
  throw new InvalidArgumentError(
    `invalid --verifier "${value}" — expected one of: mock | anthropic | local | host-cli`,
  );
}

/** Commander arg-parser for `--ship-ref`: reject an empty/whitespace-only
 *  value rather than silently recording a blank ref (Phase 148). */
function parseShipRef(value: string, dryRun = false): string {
  // Phase 347: under --dry-run any --ship-ref,
  // empty included, is the dry-run usage error (exit 2), so the value passes
  // through to dryRunCliUsageError instead of failing the parse with exit 1.
  if (!dryRun && value.trim().length === 0) {
    throw new InvalidArgumentError('--ship-ref requires a non-empty value');
  }
  return value;
}

/** Phase 347 (347-01, T3): the `--dry-run` usage rules, checked in the CLI
 *  before `settleService` is called (the service re-checks them for direct
 *  callers). Only an explicit `--interactive` is refused: `--no-interactive`
 *  (`interactive: false`) and the unset default (`undefined`) are fine.
 *  Returns the stderr message, or null when the flags are compatible. */
export function dryRunCliUsageError(opts: SettleArgs): string | null {
  if (opts.dryRun !== true) return null;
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

/** Whether `--dry-run` is on the command line being parsed. An option's
 *  arg-parser runs mid-parse, before the other options are known, so this
 *  reads the raw argv Commander keeps on the root program (set by
 *  parse/parseAsync, absent from its type declarations), falling back to
 *  `process.argv`. */
function argvHasDryRun(program: Command): boolean {
  const raw = (program as unknown as { rawArgs?: unknown }).rawArgs;
  const argv = Array.isArray(raw) ? raw : process.argv;
  return argv.includes('--dry-run');
}

export function registerSettleCommand(program: Command): void {
  const cmd = program.command('settle').description('Close the loop');

  cmd
    .command('run')
    .description('Generate SUMMARY.md + JSON and return to IDLE')
    .option('--ac <pair...>', 'AC verdicts: AC-1=pass  or  AC-1=fail:reason')
    .option('--ac-pass <id...>', 'Mark one or more AC ids as pass, e.g. --ac-pass AC-1 AC-2')
    .option('--pass-all', 'Mark every AC in the active draft as pass')
    .option('--auto', 'derive AC verdicts from task statuses (blocks on incomplete ACs)')
    .option('--force', 'settle even when --auto detects blocked or pending ACs')
    .option(
      '--allow-missing-coverage',
      "skip the test-coverage gate even if the active profile would enforce it",
    )
    .option(
      '--deep',
      'run the independent verifier agent against each AC (provider from config.verifier)',
    )
    .option(
      '--verifier <provider>',
      'override config.verifier.provider for the deep-verify gate (mock | anthropic | local | host-cli); precedence flag > config > default mock',
      parseVerifier,
    )
    .option(
      '--allow-verifier-failure',
      'do not refuse on verifier transport failures; record failure into SUMMARY and treat as pass=false',
    )
    .option(
      '--interactive',
      'walk each AC and prompt the user for a pass/fail/skip verdict (Phase 16)',
    )
    .option(
      '--no-interactive',
      'bypass the interactive-verdict gate even if the active profile would enforce it',
    )
    .option(
      '--allow-auto-complex',
      "override DESIGN.md §4 M2 soft cap: settle an auto × complex draft anyway",
    )
    .option(
      '--allow-stale-draft',
      "skip the draft-read gate even if DRAFT.md's content changed after approve. A bypass of an edited DRAFT is recorded as a warn-severity SUMMARY.json.gateBypasses entry (recorded since Phase 386)",
    )
    .option(
      '--allow-open-tasks',
      'skip the structural-verifier gate even if a task is still PENDING / IN_PROGRESS. The bypass (by this flag or --force) prints one stderr line naming the open tasks and is recorded as an error-severity SUMMARY.json.gateBypasses entry, which caps assurance.overall at mixed, never strong (Phase 39.2; recorded since Phase 386)',
    )
    .option(
      '--allow-failing-build',
      "do not refuse on a non-zero verification.testCommand exit; settle anyway. The bypass (by this flag or --force) prints one stderr notice with the run's output tail and is recorded as an error-severity SUMMARY.json.gateBypasses entry (the tail itself is never recorded), which caps assurance.overall at mixed, never strong (Phase 39.2; recorded since Phase 346). Tail redaction is best-effort; the tail is shown unless verification.buildTestOutputTail is \"hide\" (Phase 348)",
    )
    .option(
      '--allow-code-review-failure',
      'do not refuse on HIGH-severity code-review findings; record them in SUMMARY and emit anomalies anyway. The bypass (by this flag or --force) is recorded as an error-severity SUMMARY.json.gateBypasses entry, which caps assurance.overall at mixed, never strong (Phase 24.3; recorded since Phase 332). A bypassed failing review still spends a convergence attempt, counted in <id>-CODE-REVIEW.json across settle runs (Phase 387)',
    )
    .option(
      '--allow-security-audit-failure',
      'do not refuse on CRITICAL security-audit findings; record them in SUMMARY and settle anyway. The bypass (by this flag or --force) is recorded as an error-severity SUMMARY.json.gateBypasses entry, which caps assurance.overall at mixed, never strong (Phase 25.2; recorded since Phase 332)',
    )
    .option(
      '--allow-skill-audit-miss',
      'do not refuse when required skills were not invoked; emit a warn anomaly (bypassed:true), record the bypass in SUMMARY.gateBypasses and settle anyway (Phase 34.1; recorded since Phase 311)',
    )
    .option(
      '--allow-boundary-scan-failure',
      'do not refuse on a boundary-scan violation (files touched outside the declared boundary, or an origin merge-base that cannot be computed); record the bypass in SUMMARY.gateBypasses, which caps assurance at mixed, and settle anyway (Phase 156; recorded since Phase 352)',
    )
    .option(
      '--allow-unresolvable-pack',
      'do not refuse when an id in config.packs.enabled fails to resolve (missing/invalid pack manifest); record the bypass in SUMMARY.gateBypasses and settle anyway (Phase 291)',
    )
    .option(
      '--allow-phase-collision',
      'bypass the worktree phase-collision backstop (Phase 83): settle even if a sibling worktree or upstream claims this phase number',
    )
    .option(
      '--evidence-floor-bypass <ACid:reason...>',
      'exempt exactly one AC id from the gates.evidenceFloor refusal (Phase 214), with a required reason; repeatable, never a blanket bypass',
    )
    .option(
      '--ship-ref <text>',
      "when the settling phase has a `converted` recommendation pointed at it, promote it straight to `shipped` with this text as the ref (e.g. \"PR #NNN\") instead of the default settle-pending advance (Phase 148)",
      (value: string) => parseShipRef(value, argvHasDryRun(program)),
    )
    .option(
      '--dry-run',
      "run settle's preconditions, gates and post-gate checks (same gate set, providers and bypass flags; never prompts; stops before finalize) and print what settle would decide and why; cadence writes and notifies nothing (the test command and review agents still run) and spends no convergence attempt; exit 0 if settle would pass, 1 if it would refuse, 2 when combined with --interactive or --ship-ref (Phase 347)",
    )
    .option('--json', 'emit one JSON result envelope on stdout; human text goes to stderr')
    .action(async (opts: SettleArgs & { json?: boolean }) => {
      // `json` is a CLI-only flag: keep it out of the SettleArgs the service sees.
      const { json, ...args } = opts;
      // Phase 372: the --dry-run usage error is a `usage` refusal run through
      // the same path as the service (envelope under --json, same text otherwise).
      await runServiceCommand(json, 'settle run', async (io) => {
        const usageError = dryRunCliUsageError(args);
        if (usageError !== null) return refuse(io, 2, 'usage', usageError);
        return settleService(process.cwd(), args, io);
      });
    });
}
