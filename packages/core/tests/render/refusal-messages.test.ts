import { describe, it, expect } from 'vitest';
import type { RefusalCause, RefusalCauseKind } from '../../src/gates/refusal-cause.js';
import { REFUSAL_CAUSE_KINDS, renderRefusalMessages } from '../../src/render/refusal-messages.js';

const names = {
  'AC-1': 'You stay logged in',
  'AC-2': 'You see a login page',
  'AC-3': 'You can log out',
};
const render = (...causes: RefusalCause[]): { minimal: string; some: string; full: string } =>
  renderRefusalMessages({ at: 'test-coverage', causes, acNames: names, reason: 'the technical reason' });

/** One plain-word example per kind; the type makes a missing kind a compile error. */
const EXAMPLES: { [K in RefusalCauseKind]: Extract<RefusalCause, { kind: K }>[] } = {
  'test-missing': [{ kind: 'test-missing', acs: ['AC-2'] }, { kind: 'test-missing', acs: ['AC-1', 'AC-2'] }],
  'test-files-not-found': [{ kind: 'test-files-not-found', acs: ['AC-2'] }],
  'test-not-checking': [{ kind: 'test-not-checking', acs: ['AC-2'] }],
  'test-switched-off': [{ kind: 'test-switched-off', acs: ['AC-2'] }],
  'plan-id-unusable': [{ kind: 'plan-id-unusable' }],
  'tests-failed': [{ kind: 'tests-failed', command: 'node [arguments not shown]', exitCode: 3 }, { kind: 'tests-failed' }],
  'tasks-open': [
    { kind: 'tasks-open', tasks: [{ id: 'T1', status: 'IN_PROGRESS' }] },
    { kind: 'tasks-open', tasks: [{ id: 'T1', status: 'IN_PROGRESS' }, { id: 'T2', status: 'PENDING' }] },
  ],
  'work-incomplete': [
    { kind: 'work-incomplete', acs: [{ id: 'AC-1', verdict: 'blocked', tasks: [{ id: 'T1', status: 'BLOCKED' }] }] },
    { kind: 'work-incomplete', acs: [{ id: 'AC-1', verdict: 'pending', tasks: [] }] },
  ],
  'task-check-missing': [{ kind: 'task-check-missing', tasks: ['T1'] }],
  'plan-changed': [{ kind: 'plan-changed' }],
  'files-outside-plan': [
    { kind: 'files-outside-plan', files: ['a.js'] },
    { kind: 'files-outside-plan', files: ['1', '2', '3', '4', '5', '6', '7'] },
  ],
  'comparison-failed': [
    { kind: 'comparison-failed', shallowClone: false },
    { kind: 'comparison-failed', shallowClone: true },
  ],
  'person-said-no': [{ kind: 'person-said-no', acs: ['AC-1'] }],
  'person-not-asked': [{ kind: 'person-not-asked' }],
  'review-rejected': [
    { kind: 'review-rejected', provider: 'host-cli', acs: [{ id: 'AC-1', reason: 'it logs you out after a minute' }] },
    { kind: 'review-rejected', provider: 'mock', acs: [{ id: 'AC-1', reason: 'no test' }] },
  ],
  'review-findings': [
    { kind: 'review-findings', provider: 'host-cli', count: 2, attempt: 1, maxAttempts: 3, needsPerson: false },
    { kind: 'review-findings', provider: 'host-cli', count: 1, attempt: 3, maxAttempts: 3, needsPerson: true },
    { kind: 'review-findings', provider: 'mock', count: 1, attempt: 1, maxAttempts: 3, needsPerson: false },
  ],
  'security-findings': [
    { kind: 'security-findings', provider: 'host-cli', count: 1 },
    { kind: 'security-findings', provider: 'mock', count: 2 },
  ],
  'review-could-not-run': [
    { kind: 'review-could-not-run', gate: 'deep-verify' },
    { kind: 'review-could-not-run', gate: 'code-review' },
    { kind: 'review-could-not-run', gate: 'security-audit' },
  ],
  'nothing-to-finish': [{ kind: 'nothing-to-finish' }],
  'number-taken': [{ kind: 'number-taken' }],
  'needs-person': [{ kind: 'needs-person' }],
  'add-on-missing': [{ kind: 'add-on-missing', addOns: ['team/rules'] }, { kind: 'add-on-missing', addOns: ['a', 'b'] }],
  'skill-not-used': [{ kind: 'skill-not-used', skills: ['review'] }, { kind: 'skill-not-used', skills: ['a', 'b'] }],
  'proof-too-weak': [
    { kind: 'proof-too-weak', acs: [{ id: 'AC-1', actual: 'unverified', required: 'executed' }] },
    { kind: 'proof-too-weak', acs: [{ id: 'AC-1', actual: 'mention', required: 'assertion' }] },
    { kind: 'proof-too-weak', acs: [{ id: 'AC-1', actual: 'assertion', required: 'executed' }] },
    { kind: 'proof-too-weak', acs: [{ id: 'AC-1', actual: 'executed', required: 'ai-verified' }] },
  ],
  'check-crashed': [{ kind: 'check-crashed', gate: 'code-review' }],
  error: [{ kind: 'error' }],
};

/** 394-01/AC-11's list. Word entries match as whole words, in either case. */
const JARGON =
  /--|AC-|\b(?:DRAFT|SUMMARY|settle|gate|tier|profile|slice|mock|provider|bypass|coverage|deep-verify|evidence|assertion)\b/i;

describe('renderRefusalMessages', () => {
  it('394-01/AC-1: a missing test in three wordings', () => {
    expect(render({ kind: 'test-missing', acs: ['AC-2'] })).toEqual({
      minimal: 'Not finished yet: nothing proves #2.',
      some:
        'Not finished yet: #2 "You see a login page" has no test linked to it.\n' +
        'Next: add a test that checks it, then check again.',
      full: 'the technical reason',
    });
  });

  it('394-01/AC-1: a criterion with no name is shown by number alone', () => {
    const some = renderRefusalMessages({
      at: 'test-coverage',
      causes: [{ kind: 'test-missing', acs: ['AC-2'] }],
      acNames: { 'AC-2': '' },
      reason: 'r',
    }).some;
    expect(some).toContain('Not finished yet: #2 has no test linked to it.');
  });

  it('394-01/AC-2: gaps of different kinds share one minimal sentence and keep their own some line', () => {
    expect(render({ kind: 'test-missing', acs: ['AC-2'] }, { kind: 'test-switched-off', acs: ['AC-3'] }).minimal).toBe(
      'Not finished yet: nothing proves #2, #3.',
    );
    const out = render({ kind: 'test-missing', acs: ['AC-3'] }, { kind: 'test-switched-off', acs: ['AC-2'] });
    expect(out.minimal).toBe('Not finished yet: nothing proves #2, #3.');
    expect(out.some.split('\n').slice(0, 2)).toEqual([
      'Not finished yet: #3 "You can log out" has no test linked to it.',
      'Also: the only test linked to #2 "You see a login page" is switched off.',
    ]);
  });

  it('394-01/AC-3: failed tests give the exit code and not the command', () => {
    const out = render({ kind: 'tests-failed', command: 'node [arguments not shown]', exitCode: 3 });
    expect(out.minimal).toBe('Not finished yet: the tests failed.');
    expect(out.some.split('\n')[0]).toBe('Not finished yet: the tests failed (exit code 3).');
    expect(render({ kind: 'tests-failed' }).some.split('\n')[0]).toBe('Not finished yet: the tests failed.');
  });

  it('394-01/AC-4: unfinished work says what holds the criterion up', () => {
    expect(render({ kind: 'tasks-open', tasks: [{ id: 'T1', status: 'IN_PROGRESS' }] }).minimal).toBe(
      'Not finished yet: T1 is still open.',
    );
    const blocked = render({
      kind: 'work-incomplete',
      acs: [{ id: 'AC-1', verdict: 'blocked', tasks: [{ id: 'T1', status: 'BLOCKED' }] }],
    });
    expect(blocked.minimal).toBe('Not finished yet: #1 is not done.');
    expect(blocked.some.split('\n')[0]).toBe(
      'Not finished yet: #1 "You stay logged in" is not done, because T1 is blocked.',
    );
    const mixed = render({
      kind: 'work-incomplete',
      acs: [
        {
          id: 'AC-1',
          verdict: 'blocked',
          tasks: [
            { id: 'T1', status: 'BLOCKED' },
            { id: 'T2', status: 'NEEDS_CONTEXT' },
          ],
        },
        { id: 'AC-2', verdict: 'pending', tasks: [] },
      ],
    });
    expect(mixed.minimal).toBe('Not finished yet: #1, #2 are not done.');
    expect(mixed.some.split('\n')[0]).toMatch(/because T1 is blocked and T2 needs an answer\.$/);
    const uncovered = render({ kind: 'work-incomplete', acs: [{ id: 'AC-2', verdict: 'pending', tasks: [] }] });
    expect(uncovered.some.split('\n')[0]).toMatch(/because no task in the plan covers it\.$/);
    expect(mixed.some).toMatch(/because no task in the plan covers it\.$/m);
  });

  it('394-01/AC-5: a real reviewer, the placeholder and a failed review read differently', () => {
    const rejected = (provider: string): RefusalCause => ({
      kind: 'review-rejected',
      provider,
      acs: [{ id: 'AC-1', reason: `line one\nline two ${'x'.repeat(300)}` }],
    });
    expect(render(rejected('host-cli')).minimal).toBe('Not finished yet: the reviewer did not accept #1.');
    expect(render(rejected('mock')).minimal).toBe(
      'Not finished yet: the placeholder check did not accept #1. No real reviewer looked at it.',
    );
    expect(render({ kind: 'review-could-not-run', gate: 'deep-verify' }).minimal).toBe(
      'Not finished yet: the independent review could not run.',
    );
    const first = render(rejected('host-cli')).some.split('\n')[0] ?? '';
    const quote = /: "(.*)"\.?$/.exec(first)?.[1] ?? '';
    expect(quote.startsWith('line one line two xxx')).toBe(true);
    expect(quote).toHaveLength(200);
  });

  it('394-01/AC-5: a review that could not run says nothing about the other reviews or the cause', () => {
    expect(render({ kind: 'review-could-not-run', gate: 'security-audit' }).some).toBe(
      'Not finished yet: the security review could not run.\nNext: read the full message for the cause, then check again.',
    );
  });

  it('394-01/AC-6: weak proof gives a next step only where one is sure to help', () => {
    const next = (actual: 'mention' | 'assertion' | 'executed', required: 'assertion' | 'executed' | 'ai-verified'): string =>
      render({ kind: 'proof-too-weak', acs: [{ id: 'AC-1', actual, required }] }).some.split('\n').at(-1) ?? '';
    expect(next('assertion', 'executed')).toBe('Next: set up a test command, so the tests are run, then check again.');
    for (const line of [next('mention', 'executed'), next('executed', 'ai-verified'), next('assertion', 'ai-verified')]) {
      expect(line).toBe('Next: read the full message for what counts as proof here, then check again.');
    }
  });

  it('394-01/AC-5: findings say when a person must decide and when only the placeholder looked', () => {
    const last = render({
      kind: 'review-findings',
      provider: 'host-cli',
      count: 1,
      attempt: 3,
      maxAttempts: 3,
      needsPerson: true,
    });
    expect(last.minimal).toContain('a person needs to decide');
    for (const cause of [EXAMPLES['review-findings'][2]!, EXAMPLES['security-findings'][1]!]) {
      const { minimal } = render(cause);
      expect(minimal).toContain('the placeholder check');
      expect(minimal).toContain('No real reviewer looked at it.');
    }
  });

  it('394-01/AC-6: a settle with nothing in progress is not called unfinished work', () => {
    expect(render({ kind: 'nothing-to-finish' }).minimal).toBe('There is no started work to finish.');
  });

  it('394-01/AC-6: a long file list is cut and says how many are left', () => {
    expect(render(EXAMPLES['files-outside-plan'][1]!).some).toContain('1, 2, 3, 4, 5 and 2 more');
  });

  it('394-01/AC-7: a crash, an error and a refusal without causes are generic and do not repeat the error', () => {
    const generic = (causes: RefusalCause[]): string =>
      renderRefusalMessages({ at: 'code-review', causes, acNames: {}, reason: 'code-review: threw — kaboom' }).minimal;
    const all = [generic([{ kind: 'check-crashed', gate: 'code-review' }]), generic([{ kind: 'error' }]), generic([])];
    expect(all).toEqual([
      'Not finished yet: one of the checks stopped with an error.',
      'Something went wrong, so it is not confirmed that the work is finished.',
      'Not finished yet: one of the checks said no.',
    ]);
    expect(all.join()).not.toContain('kaboom');
  });

  it('394-01/AC-1: full is the existing reason, or names the check when there is none', () => {
    const full = (reason: string): string =>
      renderRefusalMessages({ at: 'draft-read', causes: [], acNames: {}, reason }).full;
    expect(full('settle run refused: x')).toBe('settle run refused: x');
    expect(full('')).toBe('settle run refused at draft-read.');
  });

  it('394-01/AC-11: the examples cover the renderer table, and their minimal and some wording has no CADENCE terms', () => {
    expect(Object.keys(EXAMPLES).sort()).toEqual([...REFUSAL_CAUSE_KINDS].sort());
    expect(REFUSAL_CAUSE_KINDS).toHaveLength(26);
    for (const cause of [...Object.values(EXAMPLES).flat(), undefined]) {
      const { minimal, some } = render(...(cause ? [cause] : []));
      const kind = cause?.kind ?? 'no cause';
      expect(minimal.trim(), kind).not.toBe('');
      expect(some.trim(), kind).not.toBe('');
      expect(`${minimal}\n${some}`, kind).not.toMatch(JARGON);
      expect(`${minimal}\n${some}`, kind).not.toMatch(/undefined|\.\.|\s\n/);
    }
  });
});
