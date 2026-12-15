// packages/core/tests/handoff/git-facts-branch.test.ts
// Phase 376 (rec-20261009-001): the branch name read from the
// `git status --short --branch` header keeps its dots.
import { afterEach, describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { parseStatusBranch, readGitFacts } from '../../src/handoff/git-facts.js';

let active: Fixture | null = null;
afterEach(async () => {
  if (active) { await active.cleanup(); active = null; }
});

describe('parseStatusBranch (phase 376)', () => {
  it('376-01/AC-1: keeps a dotted branch name, with and without an upstream suffix', () => {
    expect(parseStatusBranch('## release/v1.69.1...origin/release/v1.69.1 [ahead 1]')).toBe('release/v1.69.1');
    expect(parseStatusBranch('## docs/session-handoff-v1.81.0')).toBe('docs/session-handoff-v1.81.0');
    expect(parseStatusBranch('## main...origin/main')).toBe('main');
    expect(parseStatusBranch('## No commits yet on feat/v2.0')).toBe('feat/v2.0');
  });

  it('376-01/AC-2: falls back to HEAD for a detached HEAD, an empty header and a line without `## `', () => {
    expect(parseStatusBranch('## HEAD (no branch)')).toBe('HEAD');
    expect(parseStatusBranch('')).toBe('HEAD');
    expect(parseStatusBranch('foo')).toBe('HEAD');
    // A longer non-header line: catches a missing `## ` guard that `foo`
    // (three characters) cannot.
    expect(parseStatusBranch('fatal: not a git repository')).toBe('HEAD');
  });
});

describe(
  'readGitFacts on a dotted branch (phase 376)',
  // Real git init + commit; Windows CI needs headroom (see git-facts.test.ts).
  { timeout: process.platform === 'win32' ? 120_000 : 20_000 },
  () => {
    it('376-01/AC-3: reports release/v1.69.1 whole in a real repository', async () => {
      active = await tempRepo({ initialized: true });
      const run = (cmd: string): void => { execSync(cmd, { cwd: active!.root, stdio: 'ignore' }); };
      run('git init -q');
      run('git config user.email "test@cadence.local"');
      run('git config user.name "Cadence Test"');
      run('git config commit.gpgsign false');
      run('git add -A');
      run('git commit -q -m init');
      run('git checkout -q -b release/v1.69.1');

      const facts = await readGitFacts(active.root);
      expect(facts.available).toBe(true);
      expect(facts.available && facts.branch).toBe('release/v1.69.1');
    });
  },
);
