import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Finding } from '@thomas-powers-jr/cadence-types';
import type { SettleContext } from '../../src/gates/types.js';
import type { VerifyTestRef } from '../../src/verify/verifier.js';
import { runBoundaryScanGate } from '../../src/gates/boundary-scan.js';
import { runBuildTestGate } from '../../src/gates/build-test-must-pass.js';
import { runCodeReviewGate } from '../../src/gates/code-review.js';
import { runCoverageGate } from '../../src/gates/coverage.js';
import { runDeepVerifyGate } from '../../src/gates/deep-verify.js';
import { runDraftReadGate } from '../../src/gates/draft-read.js';
import { runInteractiveGate } from '../../src/gates/interactive.js';
import { runSecurityAuditGate } from '../../src/gates/security-audit.js';
import { runStructuralVerifierGate } from '../../src/gates/structural-verifier.js';
import { runTaskVerifyRequiredGate } from '../../src/gates/task-verify-required.js';
import { ScriptedPrompter } from '../../src/verify/prompter.js';

/** Phase 394 (394-01): each refusing gate returns the facts behind its refusal
 *  as `causes`, beside a `reason` that keeps its text. */

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 5 });
});
async function tempDir(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'cad-causes-'));
  dirs.push(d);
  return d;
}

const ac = (id: string): { id: string; name: string; given: string; when: string; then: string } => ({
  id,
  name: '',
  given: 'a precondition',
  when: 'an action happens',
  then: 'the function returns 2',
});

function ctx(over: Record<string, unknown>): SettleContext {
  return {
    cwd: '/x',
    state: { draftReadAt: null, activePhase: '01-x', activeDraft: '01-01' },
    draft: { acceptanceCriteria: [ac('AC-1')], tasks: [], boundaries: [] },
    progress: { draftId: '01-01', tasks: {} },
    config: null,
    gateSet: { gates: [], softCap: false },
    opts: {},
    explicitIds: new Set<string>(),
    touchedFiles: ['src/x.ts'],
    coverage: async () => new Map(),
    draftMtimeMs: async () => null,
    diff: () => 'DIFF',
    emit: {
      anomalies: async () => {},
      codeReviewHigh: async () => {},
      codeReviewUnconverged: async () => {},
    },
    io: { err: () => {} },
    ...over,
  } as unknown as SettleContext;
}

const ref = (over: Partial<VerifyTestRef>): VerifyTestRef => ({ file: 'a.test.ts', line: 1, snippet: 's', ...over });
const required = (...ids: string[]): Record<string, unknown> => ({
  draft: { acceptanceCriteria: ids.map(ac), tasks: [], boundaries: [] },
});
const assertionMode = { verification: { coverageMode: 'assertion', testGlobs: ['**/*.test.ts'] } };

describe('test-coverage causes', () => {
  it('394-01/AC-1: a criterion with no test in a repo that has tests is test-missing', async () => {
    const cwd = await tempDir();
    await writeFile(join(cwd, 'a.test.ts'), "it('AC-1', () => { expect(1).toBe(1); });\n");
    const res = await runCoverageGate(
      ctx({
        ...required('AC-1', 'AC-2'),
        cwd,
        config: assertionMode,
        coverage: async () => new Map([['AC-1', [ref({ qualifying: true })]]]),
      }),
    );
    expect(res.outcome).toBe('refuse');
    expect(res.causes).toEqual([{ kind: 'test-missing', acs: ['AC-2'] }]);
  });

  it('394-01/AC-2: no matching test file, a mention, a skipped test and an unusable draft id each have a cause', async () => {
    const noFiles = await runCoverageGate(ctx({ ...required('AC-2'), cwd: await tempDir(), config: assertionMode }));
    const mention = await runCoverageGate(
      ctx({
        ...required('AC-2'),
        config: assertionMode,
        coverage: async () => new Map([['AC-2', [ref({ qualifying: false })]]]),
      }),
    );
    const skipped = await runCoverageGate(
      ctx({
        ...required('AC-2'),
        config: assertionMode,
        coverage: async () => new Map([['AC-2', [ref({ qualifying: false, skipped: true } as never)]]]),
      }),
    );
    const badId = await runCoverageGate(
      ctx({
        ...required('AC-2'),
        state: { activeDraft: 'not a draft id' },
        config: { verification: { coverageScheme: 'phase-qualified' } },
      }),
    );
    expect([noFiles.causes, mention.causes, skipped.causes, badId.causes]).toEqual([
      [{ kind: 'test-files-not-found', acs: ['AC-2'] }],
      [{ kind: 'test-not-checking', acs: ['AC-2'] }],
      [{ kind: 'test-switched-off', acs: ['AC-2'] }],
      [{ kind: 'plan-id-unusable' }],
    ]);
  });

  it('394-01/AC-2: two different gaps in one refusal give two causes; mention mode reports test-missing', async () => {
    const cwd = await tempDir();
    await writeFile(join(cwd, 'a.test.ts'), "it.skip('AC-3', () => { expect(1).toBe(1); });\n");
    const two = await runCoverageGate(
      ctx({
        ...required('AC-2', 'AC-3'),
        cwd,
        config: assertionMode,
        coverage: async () => new Map([['AC-3', [ref({ qualifying: false, skipped: true } as never)]]]),
      }),
    );
    expect(two.causes).toEqual([
      { kind: 'test-missing', acs: ['AC-2'] },
      { kind: 'test-switched-off', acs: ['AC-3'] },
    ]);
    const mentionMode = await runCoverageGate(ctx(required('AC-2')));
    expect(mentionMode.causes).toEqual([{ kind: 'test-missing', acs: ['AC-2'] }]);
  });
});

describe('build and task causes', () => {
  it('394-01/AC-3: a failing run carries the program and exit code, not the arguments or the output', async () => {
    const res = await runBuildTestGate(
      ctx({
        runner: {
          test: async () => ({
            ran: true,
            ok: false,
            command: 'node fail.cjs --token=hunter2',
            exitCode: 3,
            outputTail: 'boom\n',
          }),
        },
      }),
    );
    expect(res.causes).toEqual([{ kind: 'tests-failed', command: 'node [arguments not shown]', exitCode: 3 }]);
    expect(JSON.stringify(res)).not.toMatch(/hunter2|boom/);
  });

  it('394-01/AC-4: open tasks are listed with their status', async () => {
    const res = await runStructuralVerifierGate(
      ctx({ progress: { draftId: '01-01', tasks: { T1: { status: 'IN_PROGRESS' }, T2: { status: 'DONE' } } } }),
    );
    expect(res.causes).toEqual([{ kind: 'tasks-open', tasks: [{ id: 'T1', status: 'IN_PROGRESS' }] }]);
  });

  it('394-01/AC-6: an edited draft and a done task without a check have causes', async () => {
    const edited = await runDraftReadGate(
      ctx({
        state: { draftReadAt: '2026-12-01T00:00:00.000Z' },
        draftMtimeMs: async () => Date.parse('2026-12-02T00:00:00.000Z'),
      }),
    );
    expect(edited.causes).toEqual([{ kind: 'plan-changed' }]);
    const unchecked = await runTaskVerifyRequiredGate(
      ctx({
        gateSet: { gates: ['task-verify-required'], softCap: false },
        draft: { acceptanceCriteria: [], tasks: [{ id: 'T1', status: 'DONE', verify: ' ' }] },
      }),
    );
    expect(unchecked.causes).toEqual([{ kind: 'task-check-missing', tasks: ['T1'] }]);
  });
});

describe('boundary-scan cause', () => {
  it('394-01/AC-6: files outside the plan are listed', async () => {
    const root = await tempDir();
    const git = (...args: string[]): void => void execFileSync('git', args, { cwd: root, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    await writeFile(join(root, 'a.txt'), 'a\n');
    git('add', '.');
    git('commit', '-m', 'init');
    await writeFile(join(root, 'stray.ts'), 'export {};\n');
    const res = await runBoundaryScanGate(
      ctx({
        cwd: root,
        draft: { boundaryEnforcement: 'block', acceptanceCriteria: [], tasks: [{ id: 'T1', files: ['a.txt'] }] },
      }),
    );
    expect(res.outcome).toBe('refuse');
    expect(res.causes).toEqual([{ kind: 'files-outside-plan', files: ['stray.ts'] }]);
  });
});

describe('interactive-verdict causes', () => {
  it('394-01/AC-6: a person saying fail and a prompt that cannot open have different causes', async () => {
    const no = await runInteractiveGate(
      ctx({ opts: { interactive: true }, prompter: { create: () => new ScriptedPrompter(['fail', '']) } }),
    );
    expect(no.causes).toEqual([{ kind: 'person-said-no', acs: ['AC-1'] }]);
    const closed = await runInteractiveGate(
      ctx({
        opts: { interactive: true },
        prompter: {
          create: () => {
            throw new Error('no TTY');
          },
        },
      }),
    );
    expect(closed.causes).toEqual([{ kind: 'person-not-asked' }]);
  });
});

describe('review causes', () => {
  const deep = (verify: () => Promise<unknown>): SettleContext =>
    ctx({ opts: { deep: true }, verifiers: { deep: { verify } } });
  const rejects = (provider: string) => async (): Promise<unknown> => ({
    verdicts: { 'AC-1': { pass: false, reason: 'returns 3' } },
    provider,
  });
  const throws = async (): Promise<never> => {
    throw new Error('transport down');
  };

  it('394-01/AC-5: deep-verify tells a real rejection, a mock rejection and a failed call apart', async () => {
    const real = await runDeepVerifyGate(deep(rejects('host-cli')));
    const mock = await runDeepVerifyGate(deep(rejects('mock')));
    const failed = await runDeepVerifyGate(deep(throws));
    expect([real.causes, mock.causes, failed.causes]).toEqual([
      [{ kind: 'review-rejected', provider: 'host-cli', acs: [{ id: 'AC-1', reason: 'returns 3' }] }],
      [{ kind: 'review-rejected', provider: 'mock', acs: [{ id: 'AC-1', reason: 'returns 3' }] }],
      [{ kind: 'review-could-not-run', gate: 'deep-verify' }],
    ]);
  });

  const high: Record<string, Finding[]> = { 'src/x.ts': [{ severity: 'high', message: 'bad', line: 1 }] };
  const review = (verify: () => Promise<unknown>, attemptsSoFar: number): SettleContext =>
    ctx({
      config: { convergence: { maxAttempts: 3 } },
      verifiers: { codeReview: { verify } },
      codeReviewSidecar: { read: async () => ({ attemptsSoFar, history: [] }), write: async () => {} },
    });

  it('394-01/AC-5: a code-review refusal carries the count and the attempts, and says when a person must decide', async () => {
    const last = await runCodeReviewGate(review(async () => ({ findings: high, provider: 'host-cli' }), 2));
    expect(last.causes).toEqual([
      { kind: 'review-findings', provider: 'host-cli', count: 1, attempt: 3, maxAttempts: 3, needsPerson: true },
    ]);
    const first = await runCodeReviewGate(review(async () => ({ findings: high, provider: 'mock' }), 0));
    expect(first.causes).toEqual([
      { kind: 'review-findings', provider: 'mock', count: 1, attempt: 1, maxAttempts: 3, needsPerson: false },
    ]);
    const failed = await runCodeReviewGate(review(throws, 0));
    expect(failed.causes).toEqual([{ kind: 'review-could-not-run', gate: 'code-review' }]);
  });

  it('394-01/AC-5: security-audit counts critical findings only and names a failed call', async () => {
    const findings: Finding[] = [
      { severity: 'critical', message: 'sqli', line: 7 },
      { severity: 'low', message: 'nit' },
    ];
    const found = await runSecurityAuditGate(
      ctx({ verifiers: { securityAudit: { verify: async () => ({ findings, provider: 'mock' }) } } }),
    );
    expect(found.causes).toEqual([{ kind: 'security-findings', provider: 'mock', count: 1 }]);
    const failed = await runSecurityAuditGate(ctx({ verifiers: { securityAudit: { verify: throws } } }));
    expect(failed.causes).toEqual([{ kind: 'review-could-not-run', gate: 'security-audit' }]);
  });
});

describe('passing gates', () => {
  it('394-01/AC-6: a bypassed or passing gate returns no causes', async () => {
    const forced = await runCoverageGate(ctx({ ...required('AC-2'), opts: { force: true } }));
    const open = await runStructuralVerifierGate(
      ctx({ opts: { allowOpenTasks: true }, progress: { draftId: '01-01', tasks: { T1: { status: 'PENDING' } } } }),
    );
    expect([forced.outcome, open.outcome]).toEqual(['pass', 'pass']);
    expect([forced.causes, open.causes]).toEqual([undefined, undefined]);
  });
});
