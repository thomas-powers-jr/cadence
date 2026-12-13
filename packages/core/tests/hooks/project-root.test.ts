import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveHookProjectRoot, hasProjectMarker, isRepoTop } from '../../src/hooks/project-root.js';

// Phase 374 (T1): `cadence hook` resolves the project root by walking up from
// its working directory to the nearest `.cadence/config.json` or
// `.cadence/state.json`, stopping at the first `.git` entry.

const only =
  (...dirs: string[]) =>
  (dir: string): boolean =>
    dirs.includes(dir);

describe('resolveHookProjectRoot', () => {
  it('374-01/AC-1: walks up to the nearest marker, and returns the start dir when it holds the marker', () => {
    const hasMarker = only('/p');
    const repoTop = only('/p');
    expect(resolveHookProjectRoot('/p/packages/core/tests', hasMarker, repoTop)).toBe('/p');
    expect(resolveHookProjectRoot('/p', hasMarker, repoTop)).toBe('/p');
  });

  it('374-01/AC-2: a worktree root wins over the checkout that contains it', () => {
    const dirs = ['/p', '/p/.claude/worktrees/w'];
    expect(resolveHookProjectRoot('/p/.claude/worktrees/w/packages/core', only(...dirs), only(...dirs))).toBe(
      '/p/.claude/worktrees/w',
    );
  });

  it('374-01/AC-3: the walk stops at the first repo top', () => {
    expect(resolveHookProjectRoot('/p/vendor/other/src', only('/p'), only('/p/vendor/other', '/p'))).toBeNull();
  });

  it('374-01/AC-4: no marker anywhere returns null', () => {
    expect(
      resolveHookProjectRoot(
        '/home/u/projects/x',
        () => false,
        () => false,
      ),
    ).toBeNull();
  });
});

describe('hasProjectMarker / isRepoTop', () => {
  let base: string | null = null;
  afterEach(async () => {
    if (base !== null) {
      await rm(base, { recursive: true, force: true });
      base = null;
    }
  });

  it('374-01/AC-5: the filesystem predicates recognise marker files and .git entries', async () => {
    base = await mkdtemp(join(tmpdir(), 'cadence-project-root-'));
    const a = join(base, 'a');
    const b = join(base, 'b');
    const c = join(base, 'c');
    const d = join(base, 'd');
    const e = join(base, 'e');
    for (const dir of [a, b, c]) await mkdir(join(dir, '.cadence'), { recursive: true });
    await writeFile(join(a, '.cadence', 'config.json'), '{}\n');
    await writeFile(join(b, '.cadence', 'state.json'), '{}\n');
    await writeFile(join(c, '.cadence', 'onboarding.json'), '{}\n');
    await mkdir(join(d, '.git'), { recursive: true });
    await mkdir(e, { recursive: true });
    await writeFile(join(e, '.git'), 'gitdir: /somewhere/else\n');

    expect([hasProjectMarker(a), hasProjectMarker(b), hasProjectMarker(c)]).toEqual([true, true, false]);
    expect([isRepoTop(d), isRepoTop(e), isRepoTop(c)]).toEqual([true, true, false]);
  });
});
