import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defaultConfig, emptyState, type CadenceConfig } from '@thomas-powers-jr/cadence-types';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

/** Phase 394 (394-01): a BUILD-position repo for the plain-words settle tests. */
export interface PlainWordsRepoOptions {
  /** Criterion names in order; `AC-1` is linked to `T1`, and so on. */
  criteria?: string[];
  /** Criterion ids with a qualifying test. Default: each of them. */
  tested?: string[];
  /** Recorded task statuses; a task left out is DONE. */
  tasks?: Record<string, string>;
  /** `verification.testCommand`; none when left out. */
  testCommand?: string;
  tier?: 'quick' | 'standard' | 'complex';
  config?: (c: CadenceConfig) => CadenceConfig;
  /** Commit the repo and leave one change, so reviewers get a diff. */
  git?: boolean;
  /** Track the fixture for cleanup. */
  track: (fx: Fixture) => void;
}

export const PHASE = '01-login';
export const DRAFT_ID = '01-01';

export async function plainWordsRepo(opts: PlainWordsRepoOptions): Promise<string> {
  const fx = await tempRepo({ initialized: true, projectName: 'plain-words' });
  opts.track(fx);
  const root = fx.root;
  const names = opts.criteria ?? ['You stay logged in', 'You see a login page'];
  const ids = names.map((_, i) => `AC-${i + 1}`);
  const phaseDir = join(root, '.cadence', 'phases', PHASE);
  await mkdir(phaseDir, { recursive: true });
  await mkdir(join(root, 'src'), { recursive: true });
  await mkdir(join(root, 'tests'), { recursive: true });
  await writeFile(join(root, 'src', 'login.js'), 'export const x = 0;\n', 'utf8');
  await writeFile(join(root, 'pass.cjs'), 'process.exit(0);\n', 'utf8');
  await writeFile(join(root, 'fail.cjs'), "console.log('boom'); process.exit(3);\n", 'utf8');

  const base: CadenceConfig = {
    ...defaultConfig,
    profile: 'standard',
    notify: { transport: 'file', file: join(root, '.cadence', 'anomalies.log') },
    phaseGuard: { ...defaultConfig.phaseGuard, enabled: false },
    retro: { ...defaultConfig.retro, enabled: false, offerGithubIssue: false },
    verification: {
      ...defaultConfig.verification,
      coverageMode: 'assertion',
      testGlobs: ['tests/**/*.test.js'],
      ...(opts.testCommand !== undefined ? { testCommand: opts.testCommand } : {}),
    },
  };
  await writeFile(join(root, '.cadence', 'config.json'), JSON.stringify(opts.config?.(base) ?? base, null, 2));
  const state = {
    ...emptyState('plain-words'),
    loopPosition: 'BUILD' as const,
    activePhase: PHASE,
    activeDraft: DRAFT_ID,
    openDrafts: [{ id: DRAFT_ID, since: new Date().toISOString() }],
  };
  await writeFile(join(root, '.cadence', 'state.json'), JSON.stringify(state, null, 2));

  const criteria = names.map((name, i) => `### AC-${i + 1}: ${name}\nGiven a person\nWhen they act\nThen it works\n`);
  const tasks = (names.length > 0 ? names : ['Tidy up']).map(
    (_, i) =>
      `### T${i + 1}: do part ${i + 1}\n- files: \`src/login.js\`\n- action: do it\n- verify: it works\n` +
      `- done: ${names.length > 0 ? `AC-${i + 1}` : 'nothing to prove'}\n`,
  );
  await writeFile(
    join(phaseDir, `${DRAFT_ID}-DRAFT.md`),
    `---\nphase: ${PHASE}\nid: ${DRAFT_ID}\ntier: ${opts.tier ?? 'standard'}\nstatus: APPROVED\n---\n\n` +
      `# ${DRAFT_ID} — login\n\n## Objective\n\nLet people log in.\n\n## Acceptance Criteria\n\n${criteria.join('\n')}\n` +
      `## Tasks\n\n${tasks.join('\n')}\n## Boundaries\n\n- none\n`,
    'utf8',
  );
  const progress = Object.fromEntries(tasks.map((_, i) => [`T${i + 1}`, { status: 'DONE' }]));
  for (const [id, status] of Object.entries(opts.tasks ?? {})) progress[id] = { status };
  await writeFile(
    join(phaseDir, `${DRAFT_ID}-PROGRESS.json`),
    JSON.stringify({ draftId: DRAFT_ID, tasks: progress }, null, 2),
  );
  await writeFile(
    join(root, 'tests', 'login.test.js'),
    (opts.tested ?? ids).map((id) => `it('${id} works', () => { expect(1).toBe(1); });\n`).join('') || '\n',
    'utf8',
  );
  if (opts.git === true) {
    const git = (...args: string[]): void => {
      execFileSync('git', args, { cwd: root, stdio: 'ignore' });
    };
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('-c', 'user.email=t@example.com', '-c', 'user.name=T', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'base');
    await writeFile(join(root, 'src', 'login.js'), 'export const x = 1;\n', 'utf8');
  }
  return root;
}
