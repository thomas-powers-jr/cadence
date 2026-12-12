import type { GateProvenance } from '@thomas-powers-jr/cadence-types';
import { toMatcher } from '../util/glob.js';

/**
 * Phase 371 (dec-20261203-001, rec-20261203-002) — pure: the files (in input
 * order, de-duplicated) that match at least one gate-changing glob pattern
 * (`verification.gateChangingPaths`). Matching uses `util/glob.ts`
 * semantics: `**` spans any number of path segments, `*` stays within one
 * segment. An empty pattern list matches nothing.
 */
export function matchGateChangingFiles(
  files: readonly string[],
  patterns: readonly string[],
): string[] {
  if (patterns.length === 0) return [];
  const matchers = patterns.map(toMatcher);
  const matched: string[] = [];
  for (const f of files) {
    if (matched.includes(f)) continue;
    if (matchers.some((m) => m(f))) matched.push(f);
  }
  return matched;
}

/** Phase 371 (371-01, T3): one review gate a gate-changing settle lacked. */
export interface GateChangeReviewGap {
  gate: 'code-review' | 'deep-verify';
  /** One line naming the gate and why it does not count as a real review. */
  detail: string;
}

/**
 * Phase 371 (371-01, T3; dec-20261203-001) — pure: the review gaps in one
 * settle's `gates[]` provenance, `code-review` first, then `deep-verify`.
 * Reads only those two gates' entries; the list also holds prepended
 * `per-task-verify` entries, which are ignored. The first entry per gate
 * counts.
 *
 * - `code-review` is a gap when it has no entry, is `skipped`, or `ran` with
 *   `provider: 'mock'`, with no `provider` recorded (the assurance fold does
 *   not count that as a real reviewer either), or with `providerSelection`
 *   `fallback` / `empty-diff`.
 * - `deep-verify` is a gap when it has no entry, is `skipped`, or `ran` with
 *   `observedProvider` `mock` or absent.
 *
 * - `deep-verify` is also a gap when `opts.deepVerifyFailed` is set: under
 *   `--allow-verifier-failure` the gate records `ran` with the configured
 *   provider as `observedProvider` although the verifier call failed.
 *
 * A `refused` entry is not a gap: a refused settle returns before anomalies
 * are collected, so settle never passes one here.
 */
export function gateChangeReviewGaps(
  gates: readonly Pick<
    GateProvenance,
    'gate' | 'status' | 'skipReason' | 'provider' | 'providerSelection' | 'observedProvider'
  >[],
  opts: { deepVerifyFailed?: boolean } = {},
): GateChangeReviewGap[] {
  const gaps: GateChangeReviewGap[] = [];

  const review = gates.find((g) => g.gate === 'code-review');
  if (review === undefined) {
    gaps.push({ gate: 'code-review', detail: 'code-review: no gate record' });
  } else if (review.status === 'skipped') {
    gaps.push({ gate: 'code-review', detail: `code-review: skipped (${review.skipReason ?? 'no reason recorded'})` });
  } else if (review.status === 'ran') {
    if (review.provider === undefined) {
      gaps.push({ gate: 'code-review', detail: 'code-review: ran with no provider recorded' });
    } else if (review.provider === 'mock') {
      gaps.push({ gate: 'code-review', detail: 'code-review: ran on provider mock' });
    } else if (review.providerSelection === 'fallback' || review.providerSelection === 'empty-diff') {
      gaps.push({
        gate: 'code-review',
        detail: `code-review: ran on provider ${review.provider} with providerSelection ${review.providerSelection}`,
      });
    }
  }

  const verify = gates.find((g) => g.gate === 'deep-verify');
  if (verify === undefined) {
    gaps.push({ gate: 'deep-verify', detail: 'deep-verify: no gate record' });
  } else if (verify.status === 'skipped') {
    gaps.push({ gate: 'deep-verify', detail: `deep-verify: skipped (${verify.skipReason ?? 'no reason recorded'})` });
  } else if (verify.status === 'ran') {
    if (opts.deepVerifyFailed === true) {
      gaps.push({ gate: 'deep-verify', detail: 'deep-verify: verifier failed, bypassed via --allow-verifier-failure' });
    } else if (verify.observedProvider === undefined) {
      gaps.push({ gate: 'deep-verify', detail: 'deep-verify: ran with no observed provider recorded' });
    } else if (verify.observedProvider === 'mock') {
      gaps.push({ gate: 'deep-verify', detail: 'deep-verify: ran on provider mock' });
    }
  }

  return gaps;
}
