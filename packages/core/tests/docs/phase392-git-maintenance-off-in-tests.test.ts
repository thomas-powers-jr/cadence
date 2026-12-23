import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tempRepo } from '@thomas-powers-jr/cadence-testkit';

// 392-01 (phase 392) — `git commit` starts `git maintenance run --auto
// --detach`, whose background child can still hold
// `.git/objects/maintenance.lock` after the commit has returned. A test that
// lists the repo and then reads it raced that child on macOS (CI run
// 50938389846). vitest.shared.ts turns maintenance off through GIT_CONFIG_*
// for the processes tests start.
const PACKAGES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const CONFIGURED_PACKAGES = [
  'checkpoint',
  'core',
  'host-claude-code',
  'host-codex',
  'host-toolkit',
  'testkit',
  'types',
];

// Git sets these for hooks (a pre-push run, say); inherited, they would send
// the commits below to the repository that is being pushed.
const REPO_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR'];

function envWithout(names: string[]): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !names.includes(name)));
}

describe('git maintenance is off in tests (392-01)', () => {
  it('392-01/AC-1: a commit with the inherited environment starts no maintenance, and one without the setting does', async () => {
    const fixture = await tempRepo();
    try {
      const repo = join(fixture.root, 'repo');
      const globalConfig = join(fixture.root, 'empty-gitconfig');
      writeFileSync(globalConfig, '');
      // The machine's own git config must not decide the outcome.
      const isolated = { GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1', GIT_TRACE: '1' };
      const inherited = { ...envWithout(REPO_VARS), ...isolated };
      const withoutSetting = { ...envWithout([...REPO_VARS, 'GIT_CONFIG_COUNT']), ...isolated };

      const init = spawnSync('git', ['init', '-q', repo], { env: inherited, encoding: 'utf8' });
      expect(init.status, init.stderr).toBe(0);

      const commit = (env: NodeJS.ProcessEnv, config: string[]) =>
        spawnSync(
          'git',
          [
            '-c',
            'user.name=Cadence Test',
            '-c',
            'user.email=test@example.com',
            ...config,
            'commit',
            '-q',
            '--allow-empty',
            '-m',
            'x',
          ],
          { cwd: repo, env, encoding: 'utf8' },
        );

      const quiet = commit(inherited, []);
      expect(quiet.status, quiet.stderr).toBe(0);
      // The trace itself must be on, or the absence below would prove nothing.
      expect(quiet.stderr).toContain('trace: built-in: git commit');
      expect(quiet.stderr).not.toContain('maintenance run');

      // The control: without the setting the same check sees maintenance start.
      // autoDetach=false keeps that run in the foreground, so it has finished
      // before the directory is removed.
      const control = commit(withoutSetting, ['-c', 'maintenance.autoDetach=false']);
      expect(control.status, control.stderr).toBe(0);
      expect(control.stderr).toContain('maintenance run');
    } finally {
      await fixture.cleanup();
    }
  });

  it('392-01/AC-2: the seven package vitest configs carry the setting', async () => {
    const onDisk = readdirSync(PACKAGES)
      .filter((name) => existsSync(join(PACKAGES, name, 'vitest.config.ts')))
      .sort();
    expect(onDisk).toEqual(CONFIGURED_PACKAGES);

    for (const name of CONFIGURED_PACKAGES) {
      const url = pathToFileURL(join(PACKAGES, name, 'vitest.config.ts')).href;
      const { default: config } = (await import(url)) as {
        default: { test?: { env?: Record<string, string> } };
      };
      expect(config.test?.env, name).toMatchObject({
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'maintenance.auto',
        GIT_CONFIG_VALUE_0: 'false',
      });
    }
  });
});
