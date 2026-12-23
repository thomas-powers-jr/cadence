import type { AcEvidence } from '@thomas-powers-jr/cadence-types';
import type { CauseTask, RefusalCause, RefusalCauseKind, ReviewGate } from '../gates/refusal-cause.js';

/**
 * Phase 394 (394-01): a settle outcome in three wordings. `minimal` and `some`
 * are plain words for a person who does not know CADENCE's terms and never name
 * a bypass flag; `full` is the text settle already had. The engine writes them
 * so that a host AI can pass them on as they are.
 */
export interface OutcomeMessages {
  readonly minimal: string;
  readonly some: string;
  readonly full: string;
}

export type AcNames = Readonly<Record<string, string>>;

export interface RefusalMessageInput {
  /** The refusal site (`data.refusal.at`). */
  readonly at: string;
  readonly causes: readonly RefusalCause[];
  /** Criterion names by id; a missing or empty name is shown by number alone. */
  readonly acNames: AcNames;
  /** The existing refusal reason. */
  readonly reason: string;
}

const HEADLINE = 'Not finished yet: ';
const QUOTE_LIMIT = 200;
const LIST_LIMIT = 5;

/** `AC-2` as a person sees it: `#2`. */
export function acNumber(id: string): string {
  return id.replace(/^AC-/, '#');
}

/** `#2 "You see a login page"`, or `#2` when the criterion has no name. */
export function acLabel(id: string, names: AcNames): string {
  const name = oneLine(names[id] ?? '');
  return name === '' ? acNumber(id) : `${acNumber(id)} "${name}"`;
}

export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** `1 problem`, `2 problems`. */
export function counted(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function quote(text: string): string {
  const line = oneLine(text);
  return line.length > QUOTE_LIMIT ? `${line.slice(0, QUOTE_LIMIT - 1)}…` : line;
}

function shortList(items: readonly string[]): string {
  const shown = items.slice(0, LIST_LIMIT).join(', ');
  return items.length > LIST_LIMIT ? `${shown} and ${items.length - LIST_LIMIT} more` : shown;
}

const numbers = (ids: readonly string[]): string => ids.map(acNumber).join(', ');
const labels = (ids: readonly string[], names: AcNames): string => ids.map((id) => acLabel(id, names)).join(', ');
const be = (list: readonly unknown[]): string => (list.length === 1 ? 'is' : 'are');
const it = (list: readonly unknown[]): string => (list.length === 1 ? 'it' : 'them');

function taskState(task: CauseTask): string {
  if (task.status === 'BLOCKED') return `${task.id} is blocked`;
  if (task.status === 'NEEDS_CONTEXT') return `${task.id} needs an answer`;
  return `${task.id} is not done yet`;
}

/** Only the placeholder looked: say so, at every setting. */
const NO_REAL_REVIEWER = 'No real reviewer looked at it.';

const REVIEW_NAME: Readonly<Record<ReviewGate, string>> = {
  'deep-verify': 'the independent review',
  'code-review': 'the code review',
  'security-audit': 'the security review',
};

export const WEAK_PROOF: Readonly<Record<AcEvidence, string>> = {
  unverified: 'nothing proves it',
  mention: 'a test mentions it, but was not seen checking it',
  assertion: 'a test checks it, but the tests were not run',
  // Not "the tests passed": a failing run that was waved through ranks here too.
  executed: 'a test checks it, but no real reviewer confirmed it',
  'ai-verified': 'a reviewer confirmed it',
};

function strongerProof(actual: AcEvidence, required: AcEvidence): string {
  if (actual === 'assertion' && required === 'executed') return 'set up a test command, so the tests are run';
  // What helps here depends on the project's configuration, which the full
  // message names.
  return 'read the full message for what counts as proof here';
}

/** One cause in words. Sentences are complete but start in lower case where
 *  they follow a headline. */
interface CauseWording {
  readonly minimal: string;
  readonly some: readonly string[];
  /** What to do about it, without "Next:" and without a full stop. */
  readonly next?: string;
  /** The sentences stand alone instead of following "Not finished yet:". */
  readonly standalone?: true;
}

type WordingTable = {
  readonly [K in RefusalCauseKind]: (cause: Extract<RefusalCause, { kind: K }>, names: AcNames) => CauseWording;
};

/** Total over the kinds: a cause without words is a compile error. */
const WORDING: WordingTable = {
  'test-missing': ({ acs }, names) => ({
    minimal: `nothing proves ${numbers(acs)}.`,
    some: [`${labels(acs, names)} ${acs.length === 1 ? 'has' : 'have'} no test linked to ${it(acs)}.`],
    next: `add a test that checks ${it(acs)}, then check again`,
  }),
  'test-files-not-found': ({ acs }, names) => ({
    minimal: `nothing proves ${numbers(acs)}.`,
    some: [`no test files were found, so nothing proves ${labels(acs, names)}.`],
    next: 'add a test, or correct where this project looks for tests, then check again',
  }),
  'test-not-checking': ({ acs }, names) => ({
    minimal: `nothing proves ${numbers(acs)}.`,
    some: [`a test mentions ${labels(acs, names)}, but no test was seen checking ${it(acs)}.`],
    next: `make a test check ${it(acs)}, then check again`,
  }),
  'test-switched-off': ({ acs }, names) => ({
    minimal: `nothing proves ${numbers(acs)}.`,
    some: [`the only test linked to ${labels(acs, names)} is switched off.`],
    next: 'switch the test back on, then check again',
  }),
  'plan-id-unusable': () => ({
    minimal: 'the tests could not be matched to this work.',
    some: ["the tests could not be matched to this work, because the plan's number is missing or damaged."],
    next: "repair the plan's number, then check again",
  }),
  'tests-failed': ({ exitCode }) => ({
    minimal: 'the tests failed.',
    some: [`the tests failed${exitCode === undefined ? '' : ` (exit code ${exitCode})`}.`],
    next: 'see what the test command printed, fix it, then check again',
  }),
  'tasks-open': ({ tasks }) => {
    const sentence = `${tasks.map((t) => t.id).join(', ')} ${be(tasks)} still open.`;
    return { minimal: sentence, some: [sentence], next: `finish ${it(tasks)}, then check again` };
  },
  'work-incomplete': ({ acs }, names) => ({
    minimal: `${numbers(acs.map((a) => a.id))} ${be(acs)} not done.`,
    some: acs.map(({ id, tasks }) => {
      const because = tasks.length === 0 ? 'no task in the plan covers it' : tasks.map(taskState).join(' and ');
      return `${acLabel(id, names)} is not done, because ${because}.`;
    }),
    next: 'finish that work, then check again',
  }),
  'task-check-missing': ({ tasks }) => ({
    minimal: `the plan does not say how to check ${tasks.join(', ')}.`,
    some: [`${tasks.join(', ')} ${be(tasks)} marked done, but the plan does not say how to check ${it(tasks)}.`],
    next: 'add to the plan how to check that work, then check again',
  }),
  'plan-changed': () => ({
    minimal: 'the plan changed after it was agreed.',
    some: ['the plan changed after it was agreed.'],
    next: 'read the plan again and agree it again',
  }),
  'files-outside-plan': ({ files }) => {
    const what = `${counted(files.length, 'file')} changed that ${be(files)} not in the plan`;
    return {
      minimal: `${what}.`,
      some: [`${what}: ${shortList(files)}.`],
      next: `undo ${it(files)} or add ${it(files)} to the plan, then check again`,
    };
  },
  'comparison-failed': ({ shallowClone }) => ({
    minimal: 'the changes could not be compared with the main version of the project.',
    some: [
      'the changes could not be compared with the main version of the project.' +
        (shallowClone ? ' This copy has only part of the project history.' : ''),
    ],
    next: shallowClone ? 'download the full project history, then check again' : 'check again',
  }),
  'person-said-no': ({ acs }, names) => ({
    minimal: `a person said ${numbers(acs)} ${be(acs)} not done.`,
    some: [`a person said ${labels(acs, names)} ${be(acs)} not done.`],
    next: `finish ${it(acs)}, then check again`,
  }),
  'person-not-asked': () => ({
    minimal: 'a person has to confirm this work, and nobody could be asked.',
    some: ['a person has to confirm this work, and nobody could be asked.'],
    next: 'run the check where a person can answer',
  }),
  'review-rejected': ({ provider, acs }, names) => {
    const placeholder = provider === 'mock';
    const who = placeholder ? 'the placeholder check' : 'the reviewer';
    const tail = placeholder ? ` ${NO_REAL_REVIEWER}` : '';
    return {
      minimal: `${who} did not accept ${numbers(acs.map((a) => a.id))}.${tail}`,
      some: acs.map(({ id, reason }, i) => {
        const why = quote(reason);
        const said = `${who} did not accept ${acLabel(id, names)}${why === '' ? '.' : `: "${why}"`}`;
        return i === acs.length - 1 && placeholder ? `${said}\n${NO_REAL_REVIEWER}` : said;
      }),
      next: 'fix what is missing, then check again',
    };
  },
  'review-findings': ({ provider, count, attempt, maxAttempts, needsPerson }) => {
    const found =
      provider === 'mock'
        ? `the placeholder check found ${counted(count, 'serious problem')} in the code. ${NO_REAL_REVIEWER}`
        : `the code review found ${counted(count, 'serious problem')}.`;
    const decide = ' The allowed tries are used up, so a person needs to decide.';
    return {
      minimal: `${found}${needsPerson ? decide : ''}`,
      some: [`${found}${needsPerson ? decide : ` This was try ${attempt} of ${maxAttempts}.`}`],
      next: needsPerson
        ? 'ask a person whether to fix this or accept it'
        : `fix ${count === 1 ? 'it' : 'them'}, then check again`,
    };
  },
  'security-findings': ({ provider, count }) => {
    const found =
      provider === 'mock'
        ? `the placeholder check found ${counted(count, 'critical security problem')}. ${NO_REAL_REVIEWER}`
        : `the security review found ${counted(count, 'critical problem')}.`;
    return { minimal: found, some: [found], next: `fix ${count === 1 ? 'it' : 'them'}, then check again` };
  },
  'review-could-not-run': ({ gate }) => ({
    minimal: `${REVIEW_NAME[gate]} could not run.`,
    some: [`${REVIEW_NAME[gate]} could not run.`],
    next: 'read the full message for the cause, then check again',
  }),
  'nothing-to-finish': () => ({
    minimal: 'There is no started work to finish.',
    some: ['There is no started work to finish.'],
    next: 'agree a plan first, or see where the project stands',
    standalone: true,
  }),
  'number-taken': () => ({
    minimal: "this work's number is already used somewhere else.",
    some: ["this work's number is already used in another copy of the project."],
    next: 'give this work a new number, then check again',
  }),
  'needs-person': () => ({
    minimal: 'this work is too big to finish without a person involved.',
    some: ['this work is too big to finish without a person involved.'],
    next: 'ask a person how to go on',
  }),
  'add-on-missing': ({ addOns }) => ({
    minimal: `${counted(addOns.length, 'add-on')} could not be loaded.`,
    some: [`${counted(addOns.length, 'add-on')} this project uses could not be loaded: ${shortList(addOns)}.`],
    next: `repair ${it(addOns)} or stop using ${it(addOns)}, then check again`,
  }),
  'skill-not-used': ({ skills }) => {
    const sentence =
      skills.length === 1
        ? `a required skill was not used: ${skills[0]}.`
        : `required skills were not used: ${skills.join(', ')}.`;
    return { minimal: sentence, some: [sentence], next: `use ${it(skills)}, then check again` };
  },
  'proof-too-weak': ({ acs }, names) => ({
    minimal: `the proof for ${numbers(acs.map((a) => a.id))} is too weak.`,
    some: acs.map((a) => `the proof for ${acLabel(a.id, names)} is too weak: ${WEAK_PROOF[a.actual]}.`),
    next: `${[...new Set(acs.map((a) => strongerProof(a.actual, a.required)))].join('; ')}, then check again`,
  }),
  'check-crashed': () => ({
    minimal: 'one of the checks stopped with an error.',
    some: ['one of the checks stopped with an error, so the work is not confirmed.'],
    next: 'check again, and if it happens again, read the full message',
  }),
  error: () => ({
    minimal: 'Something went wrong, so it is not confirmed that the work is finished.',
    some: ['Something went wrong, so it is not confirmed that the work is finished.'],
    next: 'read the full message, then check again',
    standalone: true,
  }),
};

export const REFUSAL_CAUSE_KINDS = Object.keys(WORDING) as readonly RefusalCauseKind[];

const NO_CAUSE: CauseWording = {
  minimal: 'one of the checks said no.',
  some: ['one of the checks said no.'],
  next: 'read the full message, then check again',
};

const UNPROVEN: ReadonlySet<RefusalCauseKind> = new Set([
  'test-missing',
  'test-files-not-found',
  'test-not-checking',
  'test-switched-off',
]);

function wordingFor(cause: RefusalCause, names: AcNames): CauseWording {
  // The table is keyed by the cause's own kind, which TypeScript cannot follow
  // through an index by a union.
  const word = WORDING[cause.kind] as (c: RefusalCause, n: AcNames) => CauseWording;
  return word(cause, names);
}

/** Several unproven-criterion causes read as one minimal sentence. */
function minimalSentences(causes: readonly RefusalCause[], wordings: readonly CauseWording[]): string {
  if (causes.length > 1 && causes.every((c) => UNPROVEN.has(c.kind))) {
    const ids = causes.flatMap((c) => ('acs' in c ? (c.acs as readonly string[]) : []));
    const sorted = [...new Set(ids)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    return `nothing proves ${numbers(sorted)}.`;
  }
  return wordings.map((w) => w.minimal).join(' ');
}

/**
 * Render a refused settle. Only what the causes say is stated: settle stops at
 * the first refusing check, so the text never claims that later checks passed.
 */
export function renderRefusalMessages(input: RefusalMessageInput): OutcomeMessages {
  const { causes, acNames } = input;
  const wordings = causes.length === 0 ? [NO_CAUSE] : causes.map((c) => wordingFor(c, acNames));
  const headline = wordings[0]?.standalone === true ? '' : HEADLINE;
  const [first = '', ...rest] = wordings.flatMap((w) => w.some);
  const next = [...new Set(wordings.flatMap((w) => (w.next === undefined ? [] : [w.next])))];
  return {
    minimal: `${headline}${minimalSentences(causes, wordings)}`,
    some: [`${headline}${first}`, ...rest.map((s) => `Also: ${s}`), ...next.map((n) => `Next: ${n}.`)].join('\n'),
    full: input.reason.trim() === '' ? `settle run refused at ${input.at}.` : input.reason,
  };
}
