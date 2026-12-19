import { describe, it, expect } from 'vitest';
import { formatConvergenceBudgetLine, runCodeReviewGate } from '../../src/gates/code-review.js';
import type { SettleContext } from '../../src/gates/types.js';
import type { Finding } from '@thomas-powers-jr/cadence-types';
import type { CodeReviewResult } from '../../src/verify/code-review.js';

// Phase 387 (387-01, T1): the code-review gate prints one
// `convergence attempt N of M` budget line on each failing-review path.
// The ctx helper mirrors tests/gates/code-review.test.ts.

const HIGH: Record<string, Finding[]> = { 'src/x.ts': [{ severity: 'high', message: 'bad', line: 3 }] };
const CLEAN: Record<string, Finding[]> = {};

const FINDING_LINE = 'code-review: src/x.ts:3 high — bad\n';
const BELOW_LIMIT_TAIL =
  'failing attempt 3 escalates and needs a human decision.\n';
const AT_LIMIT_TAIL =
  'the limit is reached, so a failing review is refused unless --allow-code-review-failure or --force is set.\n';

function budgetLine(attempt: number, tail: string): string {
  return (
    `code-review: convergence attempt ${attempt} of 3 for draft 01-01, counted in 01-01-CODE-REVIEW.json ` +
    `across settle runs (a bypassed failing review counts too); ${tail}`
  );
}

function ctx(over: {
  findings?: Record<string, Finding[]>;
  verifyThrows?: string;
  attemptsSoFar?: number;
  maxAttempts?: number;
  allowCodeReviewFailure?: boolean;
  force?: boolean;
  errs: string[];
  writes?: string[];
}): SettleContext {
  const errs = over.errs;
  const writes = over.writes ?? [];
  const opts: Record<string, boolean> = {};
  if (over.allowCodeReviewFailure) opts.allowCodeReviewFailure = true;
  if (over.force) opts.force = true;
  const result: CodeReviewResult = {
    findings: over.findings ?? CLEAN,
    provider: 'mock',
  };
  return {
    cwd: '/x',
    state: { draftReadAt: null, activePhase: '01-foundation', activeDraft: '01-01' } as never,
    // One boundary naming src/x.ts anchors the HIGH finding (tier `declared`),
    // so the pre-existing `criteria-gap` stderr line (phase 235) does not
    // print and the full `errs` arrays below hold only the lines this phase
    // orders. Without it the code-review.test.ts context (no ACs, no
    // boundaries) prints that gap line first on every failing review.
    draft: { acceptanceCriteria: [], tasks: [], boundaries: ['Do NOT touch src/x.ts'] } as never,
    progress: { draftId: '01-01', tasks: {} },
    config: { convergence: { maxAttempts: over.maxAttempts ?? 3 } } as never,
    gateSet: { gates: ['code-review'], softCap: false } as never,
    opts,
    explicitIds: new Set<string>(),
    touchedFiles: ['src/x.ts'],
    coverage: async () => new Map(),
    draftMtimeMs: async () => null,
    diff: () => 'DIFF',
    verifiers: {
      deep: { verify: async () => ({ verdicts: {}, provider: 'mock' }) },
      codeReview: {
        verify: async () => {
          if (over.verifyThrows) throw new Error(over.verifyThrows);
          return result;
        },
      },
    },
    emit: {
      anomalies: async () => {},
      codeReviewHigh: async () => {},
      codeReviewUnconverged: async () => {},
    },
    runner: { test: async () => ({ ran: false, ok: true }) },
    prompter: { create: () => ({ ask: async () => '' }) },
    codeReviewSidecar: {
      read: async () => ({ attemptsSoFar: over.attemptsSoFar ?? 0, history: [] }),
      write: async (text: string) => {
        writes.push(text);
      },
    },
    io: { err: (s: string) => errs.push(s) },
  } as unknown as SettleContext;
}

describe('code-review convergence budget line (phase 387)', () => {
  it('387-01/AC-1: a first failing review prints the below-limit budget line once, between the finding and the reason', async () => {
    const errs: string[] = [];
    const res = await runCodeReviewGate(
      ctx({ findings: HIGH, attemptsSoFar: 0, maxAttempts: 3, errs }),
    );
    const reason =
      'code-review: attempt 1/3 did not pass — fix the flagged code and re-run `cadence settle run`, ' +
      'or pass --allow-code-review-failure to proceed anyway.';
    expect(res.outcome).toBe('refuse');
    expect(res.reason).toBe(reason);
    expect(errs).toEqual([FINDING_LINE, budgetLine(1, BELOW_LIMIT_TAIL), reason + '\n']);
  });

  it('387-01/AC-2: a bypassed failing review prints the budget line for the attempt it spent', async () => {
    const errs: string[] = [];
    const writes: string[] = [];
    const res = await runCodeReviewGate(
      ctx({
        findings: HIGH,
        attemptsSoFar: 1,
        maxAttempts: 3,
        allowCodeReviewFailure: true,
        errs,
        writes,
      }),
    );
    expect(res.outcome).toBe('pass');
    expect(errs).toEqual([
      FINDING_LINE,
      'code-review: --allow-code-review-failure set; proceeding past 1 HIGH finding(s).\n',
      budgetLine(2, BELOW_LIMIT_TAIL),
    ]);
    expect(writes).toHaveLength(1);
    expect((JSON.parse(writes[0]!) as { attempts: number }).attempts).toBe(2);
  });

  it('387-01/AC-3: the escalating failing review prints the at-limit budget line', async () => {
    const errs: string[] = [];
    const res = await runCodeReviewGate(
      ctx({ findings: HIGH, attemptsSoFar: 2, maxAttempts: 3, errs }),
    );
    const reason =
      'settle run refused: code-review did NOT converge after 3 attempts — a human decision is required. ' +
      'Fix the flagged code, or pass --allow-code-review-failure to proceed anyway.';
    expect(res.outcome).toBe('refuse');
    expect(res.reason).toBe(reason);
    expect(errs).toEqual([FINDING_LINE, budgetLine(3, AT_LIMIT_TAIL), reason + '\n']);
  });

  it('387-01/AC-4: a failing review past the limit prints its real attempt number', async () => {
    const errs: string[] = [];
    const res = await runCodeReviewGate(
      ctx({ findings: HIGH, attemptsSoFar: 6, maxAttempts: 3, force: true, errs }),
    );
    expect(res.outcome).toBe('pass');
    expect(errs).toEqual([
      FINDING_LINE,
      'code-review: --force set; proceeding past 1 HIGH finding(s).\n',
      budgetLine(7, AT_LIMIT_TAIL),
    ]);
  });

  it('387-01/AC-5: a passing review and a verifier throw print no budget line', async () => {
    const cleanErrs: string[] = [];
    const cleanRes = await runCodeReviewGate(
      ctx({ findings: CLEAN, attemptsSoFar: 1, maxAttempts: 3, errs: cleanErrs }),
    );
    expect(cleanRes.outcome).toBe('pass');
    expect(cleanErrs.join('')).not.toContain('convergence attempt');

    const cleanBypassErrs: string[] = [];
    const cleanBypassRes = await runCodeReviewGate(
      ctx({
        findings: CLEAN,
        attemptsSoFar: 1,
        maxAttempts: 3,
        allowCodeReviewFailure: true,
        errs: cleanBypassErrs,
      }),
    );
    expect(cleanBypassRes.outcome).toBe('pass');
    expect(cleanBypassErrs.join('')).not.toContain('convergence attempt');

    const throwErrs: string[] = [];
    const throwRes = await runCodeReviewGate(
      ctx({
        verifyThrows: 'boom',
        attemptsSoFar: 1,
        maxAttempts: 3,
        allowCodeReviewFailure: true,
        errs: throwErrs,
      }),
    );
    expect(throwRes.outcome).toBe('pass');
    // The throw path did print its own bypass notice, so the absence below is
    // not just an empty stderr.
    expect(throwErrs.join('')).toContain('proceeding past a verifier failure (boom)');
    expect(throwErrs.join('')).not.toContain('convergence attempt');
  });

  it('387-01/AC-1 and AC-3: the line carries the real draft id and limit, not fixed values', () => {
    expect(formatConvergenceBudgetLine('42-07', 2, 5)).toBe(
      'code-review: convergence attempt 2 of 5 for draft 42-07, counted in 42-07-CODE-REVIEW.json ' +
        'across settle runs (a bypassed failing review counts too); ' +
        'failing attempt 5 escalates and needs a human decision.\n',
    );
    expect(formatConvergenceBudgetLine('42-07', 5, 5)).toBe(
      'code-review: convergence attempt 5 of 5 for draft 42-07, counted in 42-07-CODE-REVIEW.json ' +
        'across settle runs (a bypassed failing review counts too); ' +
        'the limit is reached, so a failing review is refused unless ' +
        '--allow-code-review-failure or --force is set.\n',
    );
  });
});
