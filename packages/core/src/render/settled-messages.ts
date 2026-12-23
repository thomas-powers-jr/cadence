import { NO_TEST_COMMAND_NOTICE } from '@thomas-powers-jr/cadence-types';
import type { DeepVerdict, GateBypass, GateProvenance } from '@thomas-powers-jr/cadence-types';
import type { AcResult } from '../gates/types.js';
import type { InteractiveVerdict } from '../verify/interactive.js';
import { acLabel, acNumber, WEAK_PROOF, type OutcomeMessages } from './refusal-messages.js';

/**
 * Phase 394 (394-01): what a finished settle knows, reduced to the facts the
 * plain wording needs.
 */
export interface SettledFacts {
  readonly draftId: string;
  /** The plan's criteria. These are counted, not the verdicts. */
  readonly criteria: readonly { readonly id: string; readonly name: string }[];
  /** Settle's verdicts, with the evidence the tests alone give: a reviewer's
   *  word is read from `deepVerify`. */
  readonly verdicts: readonly AcResult[];
  /** Tasks of the plan that are not recorded as done. */
  readonly openTasks: readonly string[];
  /** Tasks recorded as done with concerns. */
  readonly concernTasks: readonly string[];
  readonly deepVerify?: Readonly<Record<string, DeepVerdict>>;
  /** The deep-verify call itself failed, so its verdicts say nothing. */
  readonly deepVerifyFailed: boolean;
  /** Whether there were changes to give a reviewer. */
  readonly reviewDiffProvided: boolean;
  /** Verdicts a person gave in the interactive walk. */
  readonly personVerdicts?: Readonly<Record<string, InteractiveVerdict>>;
  /** The interactive walk was due, and was skipped because nobody could answer. */
  readonly personSkipped: boolean;
  readonly gates: readonly GateProvenance[];
  readonly bypasses: readonly GateBypass[];
  /** Warnings that no recorded bypass stands for. */
  readonly otherWarnings: number;
}

type TestRun = 'passed' | 'accepted-failure' | 'not-run';

function testRun(facts: SettledFacts): TestRun {
  const entry = facts.gates.find((g) => g.gate === 'build-test-must-pass');
  if (entry?.status === 'ran') return 'passed';
  return entry?.skipReason?.startsWith('bypassed via') === true ? 'accepted-failure' : 'not-run';
}

interface Judgement {
  readonly proven: boolean;
  /** Why, as the rest of the sentence after `#1 "name": `. */
  readonly because: string;
}

/**
 * *Proven* means the settle verdict is pass and either a real deep-verify that
 * was given the changes passed it, or a qualifying test exists and the test
 * command passed in this settle. A real rejection, and a person's "fail", win.
 */
function judge(id: string, facts: SettledFacts, tests: TestRun): Judgement {
  const no = (because: string): Judgement => ({ proven: false, because });
  const review = facts.deepVerifyFailed ? undefined : facts.deepVerify?.[id];
  if (review?.unobservable === true) return no('a review of the changes cannot judge it');
  const realReview = review !== undefined && review.provider !== 'mock' ? review : undefined;
  if (realReview?.pass === false) return no('the reviewer did not accept it');
  if (facts.personVerdicts?.[id]?.verdict === 'fail') return no('a person said it is not done');

  const rows = facts.verdicts.filter((v) => v.id === id);
  const verdict = rows[0];
  if (verdict === undefined) return no('it was not marked as done');
  // An id judged twice with different answers is not a pass.
  if (rows.some((v) => !v.pass)) return no('it is not done');

  if (realReview !== undefined && facts.reviewDiffProvided) {
    return { proven: true, because: 'an independent reviewer accepted it' };
  }
  const evidence = verdict.evidence ?? 'unverified';
  if (evidence === 'executed' && tests === 'passed') {
    return { proven: true, because: 'a test checks it, and the tests passed' };
  }
  if (realReview !== undefined) return no('a reviewer accepted it without being shown the changes');
  if (facts.personVerdicts?.[id] !== undefined) {
    return no('a person confirmed it, but no test run or reviewer did');
  }
  if (evidence === 'executed') {
    return no(tests === 'accepted-failure' ? 'a test checks it, but the tests failed' : WEAK_PROOF.assertion);
  }
  return no(evidence === 'ai-verified' ? WEAK_PROOF.unverified : WEAK_PROOF[evidence]);
}

const REVIEW_GATES: ReadonlySet<string> = new Set(['deep-verify', 'code-review', 'security-audit']);

/** A review gate that ran with a provider other than the placeholder. */
export function hasRealReviewer(gate: GateProvenance): boolean {
  const provider = gate.provider ?? gate.observedProvider;
  return REVIEW_GATES.has(gate.gate) && gate.status === 'ran' && provider !== undefined && provider !== 'mock';
}

/** …that also answered and had changes to read. */
function isRealReview(gate: GateProvenance, facts: SettledFacts): boolean {
  if (!hasRealReviewer(gate) || !facts.reviewDiffProvided || gate.providerSelection === 'empty-diff') return false;
  return gate.gate !== 'deep-verify' || !facts.deepVerifyFailed;
}

/** A review call that failed and was waved through is recorded only as the
 *  gate entry's skip reason. */
const isWavedThroughReview = (gate: GateProvenance): boolean =>
  REVIEW_GATES.has(gate.gate) && gate.skipReason?.startsWith('bypassed via') === true;

const byPlaceholder = (gate: string, facts: SettledFacts): boolean =>
  facts.gates.find((g) => g.gate === gate)?.provider === 'mock';

const FLOOR_PREFIX = 'evidence-floor:';

/** One sentence per bypass name settle records. The two that nobody asks for
 *  (`checkpoint-stop`, `gate-change-review`) do not say "on request". */
const BYPASS_SENTENCES = new Map<string, (facts: SettledFacts) => string>([
  ['test-coverage', () => 'The check for missing tests was passed over on request.'],
  ['settle', () => 'Finishing was forced on request, past work that was not accepted.'],
  ['deep-verify', () => 'The independent review could not run, and that was accepted on request.'],
  ['soft-cap', () => 'This work is too big to finish without a person involved, and that was accepted on request.'],
  ['build-test-must-pass', () => 'The tests failed, and that was accepted on request.'],
  ['boundary-scan', () => 'The check for changes outside the plan did not pass, and that was accepted on request.'],
  ['checkpoint-stop', () => 'A session ended without checked notes for the next one.'],
  ['gate-change-review', () => 'This work changes how finished work is checked, and it did not get a full independent review.'],
  ['draft-read', () => 'The plan changed after it was agreed, and that was accepted on request.'],
  ['structural-verifier', () => 'Unfinished tasks were accepted on request.'],
  ['pack-resolution', () => 'An add-on could not be loaded, and that was accepted on request.'],
  ['skill-audit', () => 'A required skill was not used, and that was accepted on request.'],
  [
    'code-review',
    (facts) =>
      `Problems found by ${byPlaceholder('code-review', facts) ? 'the placeholder check' : 'the code review'} were accepted on request.`,
  ],
  [
    'security-audit',
    (facts) =>
      `Critical security problems found by ${byPlaceholder('security-audit', facts) ? 'the placeholder check' : 'the security review'} were accepted on request.`,
  ],
  [
    'evidence-floor',
    (facts) =>
      `Accepted on request without enough proof: ${[
        ...new Set(
          facts.bypasses
            .filter((b) => b.gate.startsWith(FLOOR_PREFIX))
            .map((b) => acNumber(b.gate.slice(FLOOR_PREFIX.length))),
        ),
      ].join(', ')}.`,
  ],
]);

export const BYPASS_NAMES: readonly string[] = [...BYPASS_SENTENCES.keys()];

function notices(facts: SettledFacts): string[] {
  const lines: string[] = [];
  if (facts.openTasks.length > 0) {
    lines.push(`${facts.openTasks.length === 1 ? 'Task' : 'Tasks'} not marked done: ${facts.openTasks.join(', ')}.`);
  }
  if (facts.concernTasks.length > 0) lines.push(`Finished with concerns noted: ${facts.concernTasks.join(', ')}.`);
  if (facts.gates.some((g) => g.gate === 'build-test-must-pass' && g.skipReason === NO_TEST_COMMAND_NOTICE.message)) {
    lines.push('No tests were run: no test command is set up.');
  }
  for (const { gate } of facts.bypasses) {
    const sentence = BYPASS_SENTENCES.get(gate.startsWith(FLOOR_PREFIX) ? 'evidence-floor' : gate);
    lines.push(sentence ? sentence(facts) : `One more check was passed over (${gate}).`);
  }
  for (const g of facts.gates.filter(isWavedThroughReview)) {
    if (g.gate === 'code-review') lines.push('The code review could not run, and that was accepted on request.');
    if (g.gate === 'security-audit') lines.push('The security review could not run, and that was accepted on request.');
  }
  if (facts.otherWarnings > 0) {
    lines.push(facts.otherWarnings === 1 ? '1 warning was raised.' : `${facts.otherWarnings} warnings were raised.`);
  }
  if (facts.personSkipped) lines.push('A person was meant to check this, but could not be asked.');
  return [...new Set(lines), ...reviewerNotice(facts)];
}

function reviewerNotice(facts: SettledFacts): string[] {
  if (facts.gates.some((g) => isRealReview(g, facts))) return [];
  const judged = facts.criteria.filter((c) => facts.personVerdicts?.[c.id] !== undefined);
  if (judged.length === 0) return ['No independent reviewer looked at this work.'];
  const what = judged.length === facts.criteria.length ? 'the criteria' : judged.map((c) => acNumber(c.id)).join(', ');
  return [`A person checked ${what}. No independent reviewer looked at the code.`];
}

function headline(total: number, unproven: readonly string[], exceptions: boolean): string {
  if (total === 0) return 'Closed, but nothing was proven: the plan lists nothing to prove.';
  const count = `${total - unproven.length} of ${total} proven.`;
  if (unproven.length > 0) {
    const grade = unproven.length === total ? 'not proven' : 'not fully proven';
    return `Closed, but ${grade}: ${count} Not proven: ${unproven.map(acNumber).join(', ')}.`;
  }
  return exceptions ? `Closed with exceptions: ${count}` : `Finished: ${count}`;
}

/** Render a settle that closed the loop. "Finished" is kept for work where
 *  each criterion is proven, each task is done, and no bypass or waved-through
 *  review failure is recorded. */
export function renderSettledMessages(facts: SettledFacts): OutcomeMessages {
  const tests = testRun(facts);
  const judged = facts.criteria.map((c) => ({ ...c, ...judge(c.id, facts, tests) }));
  const head = headline(
    judged.length,
    judged.filter((c) => !c.proven).map((c) => c.id),
    facts.openTasks.length > 0 || facts.bypasses.length > 0 || facts.gates.some(isWavedThroughReview),
  );
  const tail = notices(facts);
  return {
    minimal: [head, ...tail].join('\n'),
    some: [head, ...judged.map((c) => `${acLabel(c.id, { [c.id]: c.name })}: ${c.because}.`), ...tail].join('\n'),
    full: `Settled ${facts.draftId}`,
  };
}
