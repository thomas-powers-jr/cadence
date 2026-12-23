import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import type * as FactoryModule from '../../src/verify/factory.js';
import type * as CodeReviewFactoryModule from '../../src/verify/code-review-factory.js';
import type * as RegistryModule from '../../src/gates/registry.js';
import type * as GuardModule from '../../src/phases/guard.js';
import { settleService, type SettleArgs } from '../../src/services/settle.js';
import { bufferIO, type CommandRefusal } from '../../src/services/io.js';
import type { OutcomeMessages } from '../../src/render/refusal-messages.js';
import { DRAFT_ID, PHASE, plainWordsRepo, type PlainWordsRepoOptions } from './__fixtures__/plain-words-repo.js';

/** Reviewer, crash and collision seams: off unless a test arms them. */
const seam = vi.hoisted(() => ({
  /** Criterion ids a stubbed `host-cli` deep-verify rejects. */
  deepRejects: undefined as string[] | undefined,
  /** A stubbed `host-cli` code review that reports one high finding. */
  highFinding: false,
  deepThrows: false,
  gateThrows: false,
  collision: false,
}));

vi.mock('../../src/verify/factory.js', async (importOriginal) => {
  const actual = await importOriginal<typeof FactoryModule>();
  return {
    ...actual,
    selectVerifier: (...args: Parameters<typeof actual.selectVerifier>) => {
      const rejects = seam.deepRejects;
      if (!rejects) return actual.selectVerifier(...args);
      return {
        name: 'host-cli',
        verify: async (input: { acs: { id: string }[] }) => {
          if (seam.deepThrows) throw new Error('reviewer crashed');
          return {
            provider: 'host-cli',
            verdicts: Object.fromEntries(
              input.acs.map((a) => [a.id, { pass: !rejects.includes(a.id), reason: 'the page is blank' }]),
            ),
          };
        },
      };
    },
  };
});
vi.mock('../../src/verify/code-review-factory.js', async (importOriginal) => {
  const actual = await importOriginal<typeof CodeReviewFactoryModule>();
  return {
    ...actual,
    selectCodeReviewVerifier: (...args: Parameters<typeof actual.selectCodeReviewVerifier>) =>
      seam.highFinding
        ? {
            name: 'host-cli',
            verify: async () => ({
              provider: 'host-cli',
              findings: { 'src/login.js': [{ severity: 'high' as const, message: 'wrong value' }] },
            }),
          }
        : actual.selectCodeReviewVerifier(...args),
  };
});
vi.mock('../../src/gates/registry.js', async (importOriginal) => {
  const actual = await importOriginal<typeof RegistryModule>();
  return {
    ...actual,
    runSettleGates: (...args: Parameters<typeof actual.runSettleGates>) =>
      seam.gateThrows
        ? actual.runSettleGates(args[0], {
            registry: {
              ...actual.GATE_REGISTRY,
              'draft-read': {
                impl: async () => {
                  throw new Error('kaboom');
                },
              },
            },
          })
        : actual.runSettleGates(...args),
  };
});
vi.mock('../../src/phases/guard.js', async (importOriginal) => {
  const actual = await importOriginal<typeof GuardModule>();
  return {
    ...actual,
    assertNoPhaseCollision: async (...args: Parameters<typeof actual.assertNoPhaseCollision>) =>
      seam.collision ? { ok: false as const, message: 'phase 1 is taken' } : actual.assertNoPhaseCollision(...args),
  };
});

const fixtures: Fixture[] = [];
afterEach(async () => {
  Object.assign(seam, { deepRejects: undefined, deepThrows: false, highFinding: false, gateThrows: false, collision: false });
  for (const fx of fixtures.splice(0)) await fx.cleanup();
});

interface Outcome {
  exitCode: number;
  refusal: CommandRefusal | undefined;
  messages: OutcomeMessages;
  data: Record<string, unknown>;
  root: string;
  err: string;
}
const lines = (text: string): string[] => text.split('\n');

async function settle(
  opts: SettleArgs = { auto: true },
  repo: Omit<PlainWordsRepoOptions, 'track'> = {},
): Promise<Outcome> {
  const root = await plainWordsRepo({ ...repo, track: (fx) => fixtures.push(fx) });
  return settleAt(root, opts);
}
async function settleAt(root: string, opts: SettleArgs): Promise<Outcome> {
  const io = bufferIO();
  const res = await settleService(root, opts, io);
  const data = (res.data ?? {}) as Record<string, unknown>;
  return {
    exitCode: res.exitCode,
    refusal: data['refusal'] as CommandRefusal | undefined,
    messages: data['messages'] as OutcomeMessages,
    data,
    root,
    err: io.stderr(),
  };
}

const PASS = 'node pass.cjs';
const EXCEPTIONS = 'Closed with exceptions: 2 of 2 proven.';
const NOBODY = 'No independent reviewer looked at this work.';

describe('a refused settle in plain words (394-01)', { timeout: process.platform === 'win32' ? 120_000 : 60_000 }, () => {
  it('394-01/AC-1: a missing test names the criterion', async () => {
    const r = await settle({ auto: true }, { tested: ['AC-1'] });
    expect(r.exitCode).toBe(1);
    expect(r.refusal?.at).toBe('test-coverage');
    expect(r.refusal?.causes).toEqual([{ kind: 'test-missing', acs: ['AC-2'] }]);
    expect(r.messages).toEqual({
      minimal: 'Not finished yet: nothing proves #2.',
      some:
        'Not finished yet: #2 "You see a login page" has no test linked to it.\n' +
        'Next: add a test that checks it, then check again.',
      full: r.refusal?.reason,
    });
  });

  it('394-01/AC-3: a failing test run gives neither the arguments nor the output', async () => {
    const r = await settle({ auto: true }, { testCommand: 'node fail.cjs --token=hunter2' });
    expect(r.exitCode).toBe(1);
    expect(r.refusal?.causes).toEqual([{ kind: 'tests-failed', command: 'node [arguments not shown]', exitCode: 3 }]);
    expect(r.messages.minimal).toBe('Not finished yet: the tests failed.');
    expect(lines(r.messages.some)[0]).toBe('Not finished yet: the tests failed (exit code 3).');
    expect(JSON.stringify(r.data)).not.toMatch(/hunter2|boom/);
  });

  it('394-01/AC-4: an open task and a blocked task are named', async () => {
    const open = await settle({ auto: true }, { criteria: ['Greets by name'], tasks: { T1: 'IN_PROGRESS' } });
    expect(open.refusal?.causes).toEqual([{ kind: 'tasks-open', tasks: [{ id: 'T1', status: 'IN_PROGRESS' }] }]);
    expect(open.messages.minimal).toBe('Not finished yet: T1 is still open.');

    const blocked = await settle({ auto: true }, { criteria: ['Greets by name'], tasks: { T1: 'BLOCKED' } });
    expect(blocked.refusal?.at).toBe('ac-derivation');
    expect(blocked.refusal?.causes).toEqual([
      { kind: 'work-incomplete', acs: [{ id: 'AC-1', verdict: 'blocked', tasks: [{ id: 'T1', status: 'BLOCKED' }] }] },
    ]);
    expect(blocked.messages.minimal).toBe('Not finished yet: #1 is not done.');
    expect(lines(blocked.messages.some)[0]).toBe(
      'Not finished yet: #1 "Greets by name" is not done, because T1 is blocked.',
    );
  });

  const SITES: [string, string, () => Promise<Outcome>][] = [
    [
      'loop-position',
      'nothing-to-finish',
      async () => {
        const fx = await tempRepo({ initialized: true, projectName: 'plain-words' });
        fixtures.push(fx);
        return settleAt(fx.root, { auto: true });
      },
    ],
    [
      'phase-collision',
      'number-taken',
      () => {
        seam.collision = true;
        return settle();
      },
    ],
    [
      'auto-complex-soft-cap',
      'needs-person',
      () => settle({ auto: true }, { tier: 'complex', config: (c) => ({ ...c, profile: 'auto' }) }),
    ],
    [
      'pack-resolution',
      'add-on-missing',
      () => settle({ auto: true }, { config: (c) => ({ ...c, packs: { ...c.packs, enabled: ['team-rules'] } }) }),
    ],
    [
      'skill-audit',
      'skill-not-used',
      () => settle({ auto: true }, { config: (c) => ({ ...c, skillAudit: { required: ['review'] } }) }),
    ],
    [
      'evidence-floor',
      'proof-too-weak',
      () =>
        settle(
          { auto: true },
          {
            config: (c) => ({
              ...c,
              gates: { ...c.gates, evidenceFloor: 'assertion' },
              verification: { ...c.verification, coverageMode: 'mention' },
            }),
          },
        ),
    ],
  ];
  it.each(SITES)('394-01/AC-6: a refusal at %s has the cause %s', async (at, kind, run) => {
    const r = await run();
    expect(r.exitCode).toBe(1);
    expect(r.refusal?.at).toBe(at);
    expect(r.refusal?.causes?.map((c) => c.kind)).toEqual([kind]);
    expect(r.messages.minimal).not.toBe('');
    expect(r.messages.some).not.toBe('');
    expect(r.messages.full).toBe(r.refusal?.reason);
    if (at === 'loop-position') expect(r.messages.minimal).toBe('There is no started work to finish.');
  });

  it('394-01/AC-7: a crash and an unreadable plan get a generic message without the error text', async () => {
    seam.gateThrows = true;
    const crash = await settle();
    expect(crash.refusal?.reason).toContain('kaboom');
    expect(crash.refusal?.causes).toEqual([{ kind: 'check-crashed', gate: 'draft-read' }]);
    expect(crash.messages.minimal).toBe('Not finished yet: one of the checks stopped with an error.');
    seam.gateThrows = false;

    const root = await plainWordsRepo({ track: (fx) => fixtures.push(fx) });
    await rm(join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-DRAFT.md`));
    const error = await settleAt(root, { auto: true });
    expect(error.refusal?.at).toBe('error');
    expect(error.refusal?.causes).toEqual([{ kind: 'error' }]);
    expect(error.messages.minimal).toBe('Something went wrong, so it is not confirmed that the work is finished.');
  });
});

describe('a finished settle in plain words (394-01)', { timeout: process.platform === 'win32' ? 120_000 : 60_000 }, () => {
  it('394-01/AC-8: proven work says so, and the existing fields stay', async () => {
    const r = await settle({ auto: true }, { testCommand: PASS });
    expect(r.err).not.toContain('refused');
    expect(r.exitCode).toBe(0);
    expect(lines(r.messages.minimal)).toEqual([
      'Finished: 2 of 2 proven.',
      'No independent reviewer looked at this work.',
    ]);
    expect(lines(r.messages.some)).toEqual([
      'Finished: 2 of 2 proven.',
      '#1 "You stay logged in": a test checks it, and the tests passed.',
      '#2 "You see a login page": a test checks it, and the tests passed.',
      'No independent reviewer looked at this work.',
    ]);
    expect(r.messages.full).toBe('Settled 01-01');
    expect(r.data['settled']).toBe('01-01');
    expect(r.data['acResults']).toMatchObject([
      { id: 'AC-1', pass: true, evidence: 'executed' },
      { id: 'AC-2', pass: true, evidence: 'executed' },
    ]);
  });

  const NONE = 'Closed, but not proven: 0 of 2 proven. Not proven: #1, #2.';
  const HALF = 'Closed, but not fully proven: 1 of 2 proven. Not proven: #2.';
  const WEAKER: [string, string, () => Promise<Outcome>][] = [
    ['failing tests accepted', NONE, () => settle({ auto: true, allowFailingBuild: true }, { testCommand: 'node fail.cjs' })],
    ['no test command', NONE, () => settle()],
    ['a blocked task forced', HALF, () => settle({ auto: true, force: true }, { testCommand: PASS, tasks: { T2: 'BLOCKED' } })],
    [
      'a reviewer rejection forced',
      HALF,
      () => {
        seam.deepRejects = ['AC-2'];
        return settle({ auto: true, deep: true, force: true }, { testCommand: PASS, git: true });
      },
    ],
    [
      'a plan with zero criteria',
      'Closed, but nothing was proven: the plan lists nothing to prove.',
      () => settle({ auto: true }, { testCommand: PASS, criteria: [] }),
    ],
    ['no verdicts', NONE, () => settle({}, { testCommand: PASS })],
    [
      'a serious review finding forced',
      EXCEPTIONS,
      () => {
        seam.deepRejects = [];
        seam.highFinding = true;
        return settle({ auto: true, force: true }, { testCommand: PASS, tier: 'complex', git: true });
      },
    ],
  ];
  it.each(WEAKER)('394-01/AC-9: %s is not reported as finished', async (_name, headline, run) => {
    const r = await run();
    expect(r.err).not.toContain('refused');
    expect(r.exitCode).toBe(0);
    expect(lines(r.messages.minimal)[0]).toBe(headline);
    expect(lines(r.messages.some)[0]).toBe(headline);
  });

  it('394-01/AC-10: a settle without a test command says that no tests were run', async () => {
    const r = await settle();
    expect(r.exitCode).toBe(0);
    expect(lines(r.messages.minimal)).toContain('No tests were run: no test command is set up.');
  });

  it('394-01/AC-10: facts from a real settle reach the notices, and a bypass is not also counted as a warning', async () => {
    seam.deepRejects = [];
    seam.highFinding = true;
    const reviewed = await settle({ auto: true, force: true }, { testCommand: PASS, tier: 'complex', git: true });
    expect(lines(reviewed.messages.minimal)).toEqual([
      EXCEPTIONS,
      'Problems found by the code review were accepted on request.',
    ]);
    seam.deepRejects = undefined;
    seam.highFinding = false;

    const blocked = await settle({ auto: true, force: true }, { testCommand: PASS, tasks: { T2: 'BLOCKED' } });
    expect(lines(blocked.messages.minimal)).toContain('1 warning was raised.');
    const failing = await settle({ auto: true, allowFailingBuild: true }, { testCommand: 'node fail.cjs' });
    expect(lines(failing.messages.minimal)).toContain('The tests failed, and that was accepted on request.');
    expect(failing.messages.minimal).not.toContain('warning');

    const concerns = await settle({ auto: true }, { testCommand: PASS, tasks: { T2: 'DONE_WITH_CONCERNS' } });
    expect(lines(concerns.messages.minimal)).toEqual(['Finished: 2 of 2 proven.', 'Finished with concerns noted: T2.', NOBODY]);
  });

  it('394-01/AC-9: proven criteria with a task that was never done are not called finished', async () => {
    const root = await plainWordsRepo({ testCommand: PASS, track: (fx) => fixtures.push(fx) });
    const draft = join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-DRAFT.md`);
    const extra = '### T3: write the help page\n- files: `src/login.js`\n- action: do it\n- verify: it reads well\n- done: help page written\n\n';
    await writeFile(draft, (await readFile(draft, 'utf8')).replace('## Boundaries', `${extra}## Boundaries`), 'utf8');
    const r = await settleAt(root, { auto: true });
    expect(r.exitCode).toBe(0);
    expect(lines(r.messages.minimal)).toEqual([EXCEPTIONS, 'Task not marked done: T3.', NOBODY]);
  });

  it('394-01/AC-10: a reviewer counts only when it answered and was given the changes', async () => {
    seam.deepRejects = [];
    const deep = { auto: true, deep: true, allowVerifierFailure: true };
    const reviewed = await settle(deep, { testCommand: PASS, git: true });
    expect(reviewed.messages.minimal).toBe('Finished: 2 of 2 proven.');
    expect(reviewed.messages.some).toContain('an independent reviewer accepted it.');

    // No git repo, so no changes to show: the tests carry the proof.
    const blind = await settle(deep, { testCommand: PASS });
    expect(lines(blind.messages.minimal)).toEqual(['Finished: 2 of 2 proven.', NOBODY]);
    expect(blind.messages.some).toContain('a test checks it, and the tests passed.');
    const blindUntested = await settle(deep, {});
    expect(lines(blindUntested.messages.minimal)[0]).toBe(NONE);

    seam.deepThrows = true;
    const crashed = await settle(deep, { testCommand: PASS, git: true });
    expect(lines(crashed.messages.minimal)).toEqual([
      EXCEPTIONS,
      'The independent review could not run, and that was accepted on request.',
      NOBODY,
    ]);
    expect(crashed.messages.some).not.toContain('did not accept');
  });

  it("394-01/AC-10: a person's answers reach the message, and a no wins over a pass given beside it", async () => {
    vi.stubEnv('CADENCE_PROMPTER_SCRIPT', 'pass\n\nfail\n\n');
    try {
      const r = await settle({ interactive: true, ac: ['AC-2=pass'] }, { testCommand: PASS });
      expect(r.exitCode).toBe(0);
      expect(lines(r.messages.minimal)).toEqual([
        HALF,
        'A person checked the criteria. No independent reviewer looked at the code.',
      ]);
      expect(r.messages.some).toContain('#2 "You see a login page": a person said it is not done.');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('394-01/AC-6: a criterion judged twice is named once', async () => {
    const r = await settle(
      { ac: ['AC-1=pass', 'AC-1=pass'] },
      {
        config: (c) => ({
          ...c,
          gates: { ...c.gates, evidenceFloor: 'assertion' },
          verification: { ...c.verification, coverageMode: 'mention' },
        }),
      },
    );
    expect(r.refusal?.causes).toEqual([
      { kind: 'proof-too-weak', acs: [{ id: 'AC-1', actual: 'mention', required: 'assertion' }] },
    ]);
  });

  it('394-01/AC-10: a file outside the plan is still a warning when only the comparison was passed over', async () => {
    // Committed on `main` without an `origin`, so there is no base to compare with.
    const root = await plainWordsRepo({
      testCommand: PASS,
      git: true,
      config: (c) => ({ ...c, boundaryEnforcement: 'block' }),
      track: (fx) => fixtures.push(fx),
    });
    const progress = join(root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-PROGRESS.json`);
    const recorded = JSON.parse(await readFile(progress, 'utf8')) as { tasks: Record<string, object> };
    recorded.tasks['T1'] = { status: 'DONE', touchedFiles: ['src/other.js'] };
    await writeFile(progress, JSON.stringify(recorded), 'utf8');
    const r = await settleAt(root, { auto: true, allowBoundaryScanFailure: true });
    expect(r.err).toContain('merge-base');
    expect(r.exitCode).toBe(0);
    expect(lines(r.messages.minimal)).toContain('1 warning was raised.');
  });

  it('394-01/AC-12: the SUMMARY of a refused and of a finished settle has neither causes nor messages', async () => {
    for (const testCommand of ['node fail.cjs', PASS]) {
      const r = await settle({ auto: true }, { testCommand });
      const raw = await readFile(join(r.root, '.cadence', 'phases', PHASE, `${DRAFT_ID}-SUMMARY.json`), 'utf8');
      const summary = JSON.parse(raw) as { gates: Record<string, unknown>[]; messages?: unknown };
      expect(summary.gates.length).toBeGreaterThan(0);
      for (const g of summary.gates) expect(g).not.toHaveProperty('causes');
      expect(summary).not.toHaveProperty('messages');
      expect(raw).not.toMatch(/Not finished yet|Finished:/);
    }
  });
});
