import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveMergeBase, collectUnscopedTouchedFiles } from '../../src/git/boundary-diff.js';
import { collectPhaseDiff, resolveMergeBaseSync } from '../../src/git/diff.js';

/**
 * Phase 373 (rec-20261203-006): a local branch literally named `origin/main`
 * must not stand in for the remote-tracking ref. Git resolves the short name
 * `origin/main` through `refs/heads/` before `refs/remotes/`, so the old
 * argument picked the local branch, and a branch at HEAD made the merge-base
 * HEAD itself.
 */

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

let parent: string;
let root: string;
let shaA: string;

beforeAll(async () => {
  parent = await realpath(await mkdtemp(join(tmpdir(), 'cadence-373-')));
  const bare = join(parent, 'origin.git');
  await mkdir(bare);
  git(bare, ['init', '--bare', '-b', 'main']);

  root = join(parent, 'work');
  await mkdir(root);
  git(root, ['init', '-b', 'main']);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test']);
  git(root, ['config', 'commit.gpgsign', 'false']);
  await writeFile(join(root, 'README.md'), 'base\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-q', '-m', 'A']);
  shaA = git(root, ['rev-parse', 'HEAD']);
  git(root, ['remote', 'add', 'origin', bare]);
  git(root, ['push', '-q', '-u', 'origin', 'main']);

  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src', 'x.ts'), 'export const x = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-q', '-m', 'B']);
  // The trap: a local branch whose name shadows the remote-tracking ref.
  git(root, ['branch', 'origin/main', 'HEAD']);
});

afterAll(async () => {
  await rm(parent, { recursive: true, force: true });
});

describe('a local branch named origin/main does not shadow the remote ref (373-01)', () => {
  it('373-01/AC-1: resolveMergeBase returns the real merge-base with the remote', async () => {
    expect(await resolveMergeBase(root, 'main')).toStrictEqual({ base: shaA, source: 'upstream' });
  });

  it('373-01/AC-2: collectUnscopedTouchedFiles still lists the committed src/x.ts', async () => {
    const res = await collectUnscopedTouchedFiles(root, 'main');
    expect(res.files).toContain('src/x.ts');
    expect(res.baseSource).toBe('upstream');
    expect(res.baseSha).toBe(shaA);
  });

  it('373-01/AC-3: resolveMergeBaseSync returns the real merge-base, and collectPhaseDiff diffs against it', () => {
    expect(resolveMergeBaseSync(root, 'main')).toBe(shaA);
    expect(collectPhaseDiff(root, ['src/x.ts'], 'main').basis).toBe('merge-base');
  });
});
