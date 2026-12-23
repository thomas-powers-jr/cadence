import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { NO_TEST_COMMAND_NOTICE } from '@thomas-powers-jr/cadence-types';
import type { DeepVerdict, GateBypass, GateProvenance } from '@thomas-powers-jr/cadence-types';
import { BYPASS_NAMES, renderSettledMessages, type SettledFacts } from '../../src/render/settled-messages.js';

const TESTS_RAN: GateProvenance = { gate: 'build-test-must-pass', status: 'ran' };
const NO_TESTS: GateProvenance = {
  gate: 'build-test-must-pass',
  status: 'skipped',
  skipReason: NO_TEST_COMMAND_NOTICE.message,
};
const TESTS_WAVED: GateProvenance = {
  gate: 'build-test-must-pass',
  status: 'skipped',
  skipReason: 'bypassed via --allow-failing-build',
};
const REVIEWED: GateProvenance = { gate: 'code-review', status: 'ran', provider: 'host-cli', providerSelection: 'configured' };
const MOCK_REVIEW: GateProvenance = { gate: 'code-review', status: 'skipped', provider: 'mock', skipReason: 'abstained' };
const REVIEW_FAILED: GateProvenance = {
  gate: 'code-review',
  status: 'skipped',
  provider: 'host-cli',
  skipReason: 'bypassed via --allow-code-review-failure — verifier failure bypassed (timed out), configured provider: host-cli',
};
const DEEP: GateProvenance = { gate: 'deep-verify', status: 'ran', observedProvider: 'host-cli' };
const NOBODY = 'No independent reviewer looked at this work.';

const deep = (pass: boolean, provider = 'host-cli'): DeepVerdict => ({ pass, reason: 'r', provider });
const bypass = (gate: string, severity: 'warn' | 'error' = 'error'): GateBypass => ({ gate, flag: '--x', reason: 'r', severity });

/** Two proven criteria, no reviewer: the AC-8 settle. */
function facts(over: Partial<SettledFacts> = {}): SettledFacts {
  return {
    draftId: '01-01',
    criteria: [
      { id: 'AC-1', name: 'You stay logged in' },
      { id: 'AC-2', name: 'You see a login page' },
    ],
    verdicts: [
      { id: 'AC-1', pass: true, evidence: 'executed' },
      { id: 'AC-2', pass: true, evidence: 'executed' },
    ],
    gates: [TESTS_RAN],
    bypasses: [],
    openTasks: [],
    concernTasks: [],
    reviewDiffProvided: true,
    personSkipped: false,
    deepVerifyFailed: false,
    otherWarnings: 0,
    ...over,
  };
}
const minimal = (over: Partial<SettledFacts> = {}): string => renderSettledMessages(facts(over)).minimal;
const some = (over: Partial<SettledFacts> = {}): string => renderSettledMessages(facts(over)).some;
const headline = (over: Partial<SettledFacts>): string => minimal(over).split('\n')[0] ?? '';
const NONE = 'Closed, but not proven: 0 of 2 proven. Not proven: #1, #2.';
const HALF = 'Closed, but not fully proven: 1 of 2 proven. Not proven: #2.';

describe('renderSettledMessages', () => {
  it('394-01/AC-8: a proven finish in three wordings', () => {
    expect(renderSettledMessages(facts())).toEqual({
      minimal: `Finished: 2 of 2 proven.\n${NOBODY}`,
      some: [
        'Finished: 2 of 2 proven.',
        '#1 "You stay logged in": a test checks it, and the tests passed.',
        '#2 "You see a login page": a test checks it, and the tests passed.',
        NOBODY,
      ].join('\n'),
      full: 'Settled 01-01',
    });
  });

  it('394-01/AC-9: failing, absent or undecided results are not called proven', () => {
    expect(headline({ gates: [TESTS_WAVED], bypasses: [bypass('build-test-must-pass')] })).toBe(NONE);
    expect(
      headline({
        gates: [NO_TESTS],
        verdicts: [
          { id: 'AC-1', pass: true, evidence: 'assertion' },
          { id: 'AC-2', pass: true, evidence: 'assertion' },
        ],
      }),
    ).toBe(NONE);
    expect(headline({ verdicts: [] })).toBe(NONE);
    expect(headline({ verdicts: [{ id: 'AC-1', pass: true, evidence: 'executed' }] })).toBe(HALF);
    expect(
      headline({
        verdicts: [
          { id: 'AC-1', pass: true, evidence: 'executed' },
          { id: 'AC-2', pass: false, evidence: 'executed' },
        ],
      }),
    ).toBe(HALF);
  });

  it('394-01/AC-9: a plan with nothing to prove, and proven work with an exception, are not called finished', () => {
    expect(headline({ criteria: [], verdicts: [] })).toBe(
      'Closed, but nothing was proven: the plan lists nothing to prove.',
    );
    const EXCEPTIONS = 'Closed with exceptions: 2 of 2 proven.';
    expect(headline({ bypasses: [bypass('code-review')] })).toBe(EXCEPTIONS);
    expect(headline({ bypasses: [bypass('draft-read', 'warn')] })).toBe(EXCEPTIONS);
    expect(headline({ gates: [TESTS_RAN, REVIEW_FAILED] })).toBe(EXCEPTIONS);
    expect(headline({ openTasks: ['T3'] })).toBe(EXCEPTIONS);
    expect(minimal({ openTasks: ['T3'] })).toContain('Task not marked done: T3.');
    expect(minimal({ openTasks: ['T2', 'T3'] })).toContain('Tasks not marked done: T2, T3.');
  });

  it("394-01/AC-9: a real reviewer's word counts, a placeholder's and a failed call's do not", () => {
    const reviewed = { gates: [TESTS_RAN, DEEP] };
    const rejected = { ...reviewed, deepVerify: { 'AC-1': deep(true), 'AC-2': deep(false) } };
    expect(headline(rejected)).toBe(HALF);
    expect(some(rejected)).toContain('#2 "You see a login page": the reviewer did not accept it.');
    expect(some(rejected)).toContain('#1 "You stay logged in": an independent reviewer accepted it.');
    expect(headline({ deepVerify: { 'AC-1': deep(true, 'mock'), 'AC-2': deep(false, 'mock') } })).toBe(
      'Finished: 2 of 2 proven.',
    );
    expect(
      headline({
        ...reviewed,
        deepVerifyFailed: true,
        deepVerify: { 'AC-1': deep(false), 'AC-2': deep(false) },
        bypasses: [bypass('deep-verify')],
      }),
    ).toBe('Closed with exceptions: 2 of 2 proven.');
    const unseen = { ...reviewed, deepVerify: { 'AC-1': deep(true), 'AC-2': { ...deep(false), unobservable: true } } };
    expect(headline(unseen)).toBe(HALF);
    expect(some(unseen)).toContain('#2 "You see a login page": a review of the changes cannot judge it.');
  });

  it('394-01/AC-9: a reviewer pass proves a criterion that no test run did', () => {
    const over = {
      gates: [NO_TESTS, DEEP],
      deepVerify: { 'AC-1': deep(true), 'AC-2': deep(true) },
      verdicts: [
        { id: 'AC-1', pass: true, evidence: 'unverified' as const },
        { id: 'AC-2', pass: true, evidence: 'assertion' as const },
      ],
    };
    expect(headline(over)).toBe('Finished: 2 of 2 proven.');
    expect(minimal(over)).not.toContain(NOBODY);
    // Verdicts given without a diff: no reviewer looked at the work itself.
    const blind = { ...over, reviewDiffProvided: false };
    expect(headline(blind)).toBe(NONE);
    expect(headline({ ...blind, gates: [TESTS_RAN, DEEP], verdicts: facts().verdicts })).toBe('Finished: 2 of 2 proven.');
    expect(minimal(blind)).toContain(NOBODY);
    expect(some(blind)).toContain('#1 "You stay logged in": a reviewer accepted it without being shown the changes.');
  });

  it('394-01/AC-9: a verdict of not done, and a person who says no, win over a passing reviewer and test', () => {
    const over = {
      gates: [TESTS_RAN, DEEP],
      deepVerify: { 'AC-1': deep(true), 'AC-2': deep(true) },
      verdicts: [
        { id: 'AC-1', pass: true, evidence: 'executed' as const },
        { id: 'AC-2', pass: false, evidence: 'executed' as const },
      ],
    };
    expect(headline(over)).toBe(HALF);
    const person = { personVerdicts: { 'AC-1': { verdict: 'pass' as const }, 'AC-2': { verdict: 'fail' as const } } };
    expect(headline(person)).toBe(HALF);
    expect(some(person)).toContain('#2 "You see a login page": a person said it is not done.');
  });

  it('394-01/AC-9: weaker proof is described as what it is', () => {
    const line = (evidence: 'assertion' | 'mention' | 'unverified'): string =>
      some({ verdicts: [{ id: 'AC-1', pass: true, evidence }] }).split('\n')[1] ?? '';
    expect(line('assertion')).toBe('#1 "You stay logged in": a test checks it, but the tests were not run.');
    expect(line('mention')).toBe('#1 "You stay logged in": a test mentions it, but was not seen checking it.');
    expect(line('unverified')).toBe('#1 "You stay logged in": nothing proves it.');
    expect(some({ verdicts: [] })).toContain('#1 "You stay logged in": it was not marked as done.');
    expect(some({ verdicts: [{ id: 'AC-1', pass: false }] })).toContain('#1 "You stay logged in": it is not done.');
    expect(some({ gates: [TESTS_WAVED] })).toContain('#1 "You stay logged in": a test checks it, but the tests failed.');
  });

  const NOTICES: [string, Partial<SettledFacts>, string[], string[]][] = [
    ['a: no test command', { gates: [NO_TESTS] }, ['No tests were run: no test command is set up.'], []],
    [
      'b: accepted failures',
      { gates: [TESTS_WAVED], bypasses: [bypass('build-test-must-pass'), bypass('evidence-floor:AC-2', 'warn')] },
      ['The tests failed, and that was accepted on request.', 'Accepted on request without enough proof: #2.'],
      [],
    ],
    ['c: one other warning', { otherWarnings: 1 }, ['1 warning was raised.'], []],
    ['d: placeholder review', { gates: [TESTS_RAN, MOCK_REVIEW] }, [NOBODY], []],
    [
      'd: placeholder deep review',
      { gates: [TESTS_RAN, { ...DEEP, observedProvider: 'mock' }], deepVerify: { 'AC-1': deep(true, 'mock') } },
      [NOBODY],
      [],
    ],
    ['e: real review', { gates: [TESTS_RAN, REVIEWED] }, [], [NOBODY, 'No independent reviewer looked at the code.']],
    [
      'f: review call waved through',
      { gates: [TESTS_RAN, REVIEW_FAILED] },
      [NOBODY, 'The code review could not run, and that was accepted on request.'],
      [],
    ],
    [
      'g: per-task review only',
      { gates: [{ gate: 'per-task-verify', status: 'ran', observedProvider: 'host-cli', taskId: 'T1' }, TESTS_RAN] },
      [NOBODY],
      [],
    ],
    [
      'h: a person judged',
      { personVerdicts: { 'AC-1': { verdict: 'pass' }, 'AC-2': { verdict: 'pass' } } },
      ['A person checked the criteria. No independent reviewer looked at the code.'],
      [NOBODY],
    ],
    ['j: a task with concerns', { concernTasks: ['T2'] }, ['Finished with concerns noted: T2.'], []],
    [
      'i: a person could not be asked',
      { personSkipped: true },
      ['A person was meant to check this, but could not be asked.', NOBODY],
      [],
    ],
  ];
  it.each(NOTICES)('394-01/AC-10: notices, %s', (_name, over, present, absent) => {
    for (const text of [minimal(over), some(over)]) {
      const lines = text.split('\n');
      for (const sentence of present) expect(lines).toContain(sentence);
      for (const sentence of absent) expect(text).not.toContain(sentence);
    }
  });

  it('394-01/AC-10: a person who judged only some criteria is not credited with the rest', () => {
    expect(minimal({ personVerdicts: { 'AC-1': { verdict: 'pass' } } })).toContain('A person checked #1. ');
    expect(minimal({ otherWarnings: 2 })).toContain('2 warnings were raised.');
  });

  it('394-01/AC-10: a review that had no changes to read is no review', () => {
    expect(minimal({ gates: [TESTS_RAN, { ...REVIEWED, providerSelection: 'empty-diff' }] })).toContain(NOBODY);
    expect(minimal({ gates: [TESTS_RAN, REVIEWED], reviewDiffProvided: false })).toContain(NOBODY);
  });

  it('394-01/AC-10: the bypass names settle records have their own sentence, and an unknown one is named', () => {
    const names = [
      'test-coverage',
      'settle',
      'deep-verify',
      'soft-cap',
      'build-test-must-pass',
      'boundary-scan',
      'checkpoint-stop',
      'gate-change-review',
      'draft-read',
      'structural-verifier',
      'pack-resolution',
      'skill-audit',
      'code-review',
      'security-audit',
      'evidence-floor',
    ];
    expect([...BYPASS_NAMES].sort()).toEqual([...names].sort());
    const sentence = (gate: string): string => minimal({ bypasses: [bypass(gate)] }).split('\n')[1] ?? '';
    const all = names.map((n) => sentence(n === 'evidence-floor' ? 'evidence-floor:AC-1' : n));
    expect(new Set(all).size).toBe(15);
    for (const s of all) expect(s).not.toContain('One more check');
    expect(sentence('checkpoint-stop')).not.toContain('on request');
    expect(sentence('gate-change-review')).not.toContain('on request');
    const twice = minimal({ bypasses: [bypass('evidence-floor:AC-1'), bypass('evidence-floor:AC-1')] });
    expect(twice).toContain('Accepted on request without enough proof: #1.');
    expect(sentence('x')).toBe('One more check was passed over (x).');
    expect(sentence('toString')).toBe('One more check was passed over (toString).');
  });

  it('394-01/AC-10: the renderer knows the bypass names written in settle', async () => {
    const source = await readFile(new URL('../../src/services/settle.ts', import.meta.url), 'utf8');
    // `per-task-verify` is a gate entry, not a bypass.
    const written = [...source.matchAll(/^\s*gate: (?:'([a-z-]+)'|`([a-z-]+):)/gm)].map((m) => m[1] ?? m[2] ?? '').filter((n) => n !== 'per-task-verify');
    // The two review gates' findings bypasses take their name from the gate.
    const names = new Set([...written, 'code-review', 'security-audit']);
    expect([...names].sort()).toEqual([...BYPASS_NAMES].sort());
  });

  it('394-01/AC-11: minimal and some wording of the examples has no CADENCE terms', () => {
    const JARGON =
      /--|AC-|\b(?:DRAFT|SUMMARY|settle|gate|tier|profile|slice|mock|provider|bypass|coverage|deep-verify|evidence|assertion)\b/i;
    const examples: Partial<SettledFacts>[] = [
      {},
      { verdicts: [] },
      { verdicts: [{ id: 'AC-1', pass: true, evidence: 'executed' }, { id: 'AC-2', pass: false }] },
      { criteria: [], verdicts: [] },
      { openTasks: ['T1'], personVerdicts: { 'AC-1': { verdict: 'fail' } } },
      { gates: [DEEP], deepVerify: { 'AC-1': deep(true) }, reviewDiffProvided: false },
      { deepVerify: { 'AC-1': { ...deep(false), unobservable: true } } },
      { bypasses: [bypass('evidence-floor:AC-1'), ...BYPASS_NAMES.map((n) => bypass(n))] },
      { gates: [MOCK_REVIEW], bypasses: [bypass('code-review'), bypass('security-audit')] },
      { gates: [{ ...REVIEW_FAILED, gate: 'security-audit' }] },
      { gates: [DEEP], deepVerify: { 'AC-1': deep(true), 'AC-2': deep(false) } },
      { verdicts: [{ id: 'AC-1', pass: true, evidence: 'mention' }], personVerdicts: { 'AC-1': { verdict: 'pass' } } },
      ...NOTICES.map(([, over]) => over),
    ];
    for (const over of examples) {
      const text = `${minimal(over)}\n${some(over)}`;
      expect(text).not.toMatch(JARGON);
      expect(text).not.toMatch(/undefined|\.\./);
    }
  });
});
