import type { Draft, CadenceState } from '@thomas-powers-jr/cadence-types';
import { heuristicTaskClass } from '../dispatch/policy.js';
import { matchGateChangingFiles } from './gate-change.js';

export interface CoherenceIssue {
  severity: 'warn' | 'block';
  code: string;
  message: string;
}

export interface CoherenceResult {
  issues: CoherenceIssue[];
}

/**
 * Universal words an AC's Then-text should not promise (350-01). A hostile
 * settle-time review agent can always find one more corner under "every" or
 * "unchanged"; a bounded AC names example inputs and outputs instead.
 */
export const UNIVERSAL_AC_WORDS = ['any', 'every', 'each', 'same', 'unchanged'] as const;

const STOP_LINE_RE = /^[ \t]*not covered:/i;

/**
 * Pure: the distinct universal words (lowercased, in order of first
 * appearance) in one Then-text. The scan reads only up to the first stop
 * line (a line that, after leading spaces and tabs, begins with
 * `Not covered:`, case-insensitively). A word is a maximal run of ASCII
 * letters; every other character separates words.
 */
export function findUniversalAcWords(thenText: string): string[] {
  const lines = thenText.split(/\r\n|\r|\n/);
  const stopAt = lines.findIndex((line) => STOP_LINE_RE.test(line));
  const scanned = stopAt === -1 ? lines : lines.slice(0, stopAt);
  const universal = new Set<string>(UNIVERSAL_AC_WORDS);
  const found: string[] = [];
  for (const word of scanned.join('\n').split(/[^A-Za-z]+/)) {
    const lower = word.toLowerCase();
    if (universal.has(lower) && !found.includes(lower)) found.push(lower);
  }
  return found;
}

const DO_NOT_RE = /DO NOT\s+(?:edit|change|modify|touch)\s+`?([^\s`\n]+?)(?:`|\.(?:\s|$)|$)/gi;

export interface CoherenceCheckOpts {
  /**
   * Glob patterns naming gate-changing code (`verification.gateChangingPaths`,
   * phase 371). Empty (the default) turns the `GATE_CHANGE_TIER` warning off.
   */
  gateChangingPaths?: readonly string[];
}

export function coherenceCheck(
  draft: Draft,
  state: CadenceState,
  projectMd: string,
  opts: CoherenceCheckOpts = {},
): CoherenceResult {
  const issues: CoherenceIssue[] = [];
  const touched = new Set(draft.tasks.flatMap((t) => t.files));

  for (const d of state.decisions) {
    for (const f of touched) {
      if (d.title.includes(f)) {
        issues.push({
          severity: 'warn',
          code: 'DECISION_TOUCH',
          message: `Draft touches ${f} which is the subject of decision ${d.id}: "${d.title}". Review before approving.`,
        });
      }
    }
  }

  const forbidden = new Set<string>();
  let m: RegExpExecArray | null;
  DO_NOT_RE.lastIndex = 0;
  while ((m = DO_NOT_RE.exec(projectMd)) !== null) {
    if (m[1]) forbidden.add(m[1]);
  }
  for (const f of touched) {
    if (forbidden.has(f)) {
      issues.push({
        severity: 'block',
        code: 'PROJECT_FORBIDDEN',
        message: `Draft touches ${f} which PROJECT.md marks DO NOT edit.`,
      });
    }
  }

  // First real wiring of the declared-vs-heuristic warn pattern into
  // coherence/check.ts (D-DQ1, dec-20260815-001). This is NOT a
  // continuation of classify/tier.ts's classifyTier — that module
  // implements a similarly-shaped idea but was never wired into this
  // check, and remains explicitly out of scope for this phase.
  for (const t of draft.tasks) {
    if (t.class === undefined) continue;
    const heuristic = heuristicTaskClass(t);
    if (heuristic !== t.class) {
      issues.push({
        severity: 'warn',
        code: 'CLASS_MISMATCH',
        message: `Task ${t.id} declares class: ${t.class} but the heuristic classifies it as ${heuristic} (files=${t.files.length}, depends=${t.depends?.length ?? 0}); declared value wins.`,
      });
    }
  }

  // AC-7 (280-01, DP-B): a task that declares files: but no stop: gets a
  // warn-severity STOP_CONDITION_MISSING issue. Draft-local signal only --
  // does not depend on DP-A's runtime execution-class verdict, and never
  // escalates to block.
  for (const t of draft.tasks) {
    if (t.files.length > 0 && !t.stop) {
      issues.push({
        severity: 'warn',
        code: 'STOP_CONDITION_MISSING',
        message: `Task ${t.id} declares files: but no stop: condition. Consider adding one so a dispatched agent knows when to halt.`,
      });
    }
  }

  // 375-01 (rec-20261214-001): a task whose files: line carried bare text
  // that is not a path (parsed into filesDropped) gets one warn-severity
  // FILES_NOT_PARSED issue, so an empty declared file set is not silent.
  // Never escalates to block.
  for (const t of draft.tasks) {
    const dropped = t.filesDropped ?? [];
    if (dropped.length > 0) {
      issues.push({
        severity: 'warn',
        code: 'FILES_NOT_PARSED',
        message: `Task ${t.id}'s files: line has text that is not a path: ${dropped.map((d) => JSON.stringify(d)).join(', ')}; write paths in backticks, or write (none) if the task edits no files.`,
      });
    }
  }

  // 350-01: an AC whose Then-text promises a universal gets a warn-severity
  // UNBOUNDED_AC_THEN issue. Never escalates to block.
  for (const ac of draft.acceptanceCriteria) {
    const words = findUniversalAcWords(ac.then);
    if (words.length > 0) {
      issues.push({
        severity: 'warn',
        code: 'UNBOUNDED_AC_THEN',
        message: `${ac.id}'s Then-text uses universal word(s) ${words.map((w) => `"${w}"`).join(', ')}; bound it with named example inputs and outputs, or move the boundary to a "Not covered:" line.`,
      });
    }
  }

  // 371-01 (dec-20261203-001): a quick-fix or standard tier draft whose task
  // files match a configured gate-changing pattern gets one warn-severity
  // GATE_CHANGE_TIER issue. A missing tier is parsed as 'standard' and warns
  // too. Never escalates to block.
  if (draft.tier === 'quick-fix' || draft.tier === 'standard') {
    const matched = matchGateChangingFiles(
      draft.tasks.flatMap((t) => t.files),
      opts.gateChangingPaths ?? [],
    );
    if (matched.length > 0) {
      issues.push({
        severity: 'warn',
        code: 'GATE_CHANGE_TIER',
        message: `Draft touches gate-changing path(s) ${matched.join(', ')} (verification.gateChangingPaths) but declares tier: ${draft.tier}; declare tier: complex so the standard profile adds code-review and deep-verify, and settle where a real reviewer can run (dec-20261203-001).`,
      });
    }
  }

  return { issues };
}
