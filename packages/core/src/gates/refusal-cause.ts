import type { AcEvidence } from '@thomas-powers-jr/cadence-types';

/**
 * Phase 394 (394-01): why a settle refused, as facts. A refusing gate or check
 * returns these beside its existing `reason`; `render/refusal-messages.ts`
 * owns the words. `kind` names the cause, not the refusal site, because one
 * site can refuse for several causes (`test-coverage` has five).
 *
 * Causes travel in the settle result (`data.refusal.causes`) only. They are
 * never written into a `gates[]` entry, the SUMMARY or another artifact, and
 * they never carry a test command's arguments or its output.
 */
export type RefusalCause =
  // test-coverage
  | { readonly kind: 'test-missing'; readonly acs: readonly string[] }
  | { readonly kind: 'test-files-not-found'; readonly acs: readonly string[] }
  | { readonly kind: 'test-not-checking'; readonly acs: readonly string[] }
  | { readonly kind: 'test-switched-off'; readonly acs: readonly string[] }
  | { readonly kind: 'plan-id-unusable' }
  // build-test-must-pass
  | {
      readonly kind: 'tests-failed';
      /** `displayCommand` output: the program only, never its arguments. */
      readonly command?: string;
      readonly exitCode?: number;
    }
  // structural-verifier, ac-derivation, task-verify-required
  | { readonly kind: 'tasks-open'; readonly tasks: readonly CauseTask[] }
  | { readonly kind: 'work-incomplete'; readonly acs: readonly IncompleteAc[] }
  | { readonly kind: 'task-check-missing'; readonly tasks: readonly string[] }
  // draft-read
  | { readonly kind: 'plan-changed' }
  // boundary-scan
  | { readonly kind: 'files-outside-plan'; readonly files: readonly string[] }
  | { readonly kind: 'comparison-failed'; readonly shallowClone: boolean }
  // interactive-verdict
  | { readonly kind: 'person-said-no'; readonly acs: readonly string[] }
  | { readonly kind: 'person-not-asked' }
  // deep-verify, code-review, security-audit
  | {
      readonly kind: 'review-rejected';
      readonly provider: string;
      readonly acs: readonly { readonly id: string; readonly reason: string }[];
    }
  | {
      readonly kind: 'review-findings';
      readonly provider: string;
      readonly count: number;
      readonly attempt: number;
      readonly maxAttempts: number;
      /** The attempts are used up, so a person has to decide. */
      readonly needsPerson: boolean;
    }
  | { readonly kind: 'security-findings'; readonly provider: string; readonly count: number }
  | { readonly kind: 'review-could-not-run'; readonly gate: ReviewGate }
  // checks settle runs outside the gate registry
  | { readonly kind: 'nothing-to-finish' }
  | { readonly kind: 'number-taken' }
  | { readonly kind: 'needs-person' }
  | { readonly kind: 'add-on-missing'; readonly addOns: readonly string[] }
  | { readonly kind: 'skill-not-used'; readonly skills: readonly string[] }
  | {
      readonly kind: 'proof-too-weak';
      readonly acs: readonly { readonly id: string; readonly actual: AcEvidence; readonly required: AcEvidence }[];
    }
  // no facts beyond where it stopped
  | { readonly kind: 'check-crashed'; readonly gate: string }
  | { readonly kind: 'error' };

export type RefusalCauseKind = RefusalCause['kind'];

export type ReviewGate = 'deep-verify' | 'code-review' | 'security-audit';

export interface CauseTask {
  readonly id: string;
  readonly status: string;
}

export interface IncompleteAc {
  readonly id: string;
  readonly verdict: 'blocked' | 'needs-context' | 'pending';
  /** The tasks holding the criterion up; empty when no task is linked to it. */
  readonly tasks: readonly CauseTask[];
}
