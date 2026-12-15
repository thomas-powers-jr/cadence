// packages/core/src/handoff/git-facts.ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitFacts } from '@thomas-powers-jr/cadence-types';

const pexec = promisify(execFile);
const EXEC_OPTS = { timeout: 5000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 } as const;

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await pexec('git', args, { cwd: root, ...EXEC_OPTS });
  return stdout;
}

export interface GitFactsOptions {
  /** Run a best-effort `git fetch --quiet` first so ahead/behind are current.
   *  Soft: offline / no remote leaves fetched=false and facts still valid. */
  fetch?: boolean;
}

/**
 * Pure: the branch name in a `git status --short --branch` header line
 * (phase 376, rec-20261009-001). Strips `## ` and a `No commits yet on `
 * prefix, then cuts at the first `...` (the upstream suffix: git refuses `..`
 * inside a branch name, so `...` can only start it) and at the first
 * whitespace. A name holding a single dot, such as `release/v1.69.1`, stays
 * whole. A detached `## HEAD (no branch)` header, an empty line and a line
 * that does not start with `## ` give `HEAD`.
 */
export function parseStatusBranch(header: string): string {
  if (!header.startsWith('## ')) return 'HEAD';
  const rest = header.slice(3).replace(/^No commits yet on /, '');
  const upstreamAt = rest.indexOf('...');
  const name = (upstreamAt === -1 ? rest : rest.slice(0, upstreamAt)).split(/\s/)[0] ?? '';
  return name.length > 0 ? name : 'HEAD';
}

/** Best-effort, read-only. Never throws: non-repo / missing git → unavailable. */
export async function readGitFacts(root: string, opts: GitFactsOptions = {}): Promise<GitFacts> {
  try {
    await git(root, ['rev-parse', '--is-inside-work-tree']);
  } catch {
    return { available: false };
  }
  let fetched = false;
  if (opts.fetch === true) {
    try {
      // fetch touches remote-tracking refs only — never the working tree.
      await pexec('git', ['fetch', '--quiet'], { cwd: root, timeout: 15000, windowsHide: true });
      fetched = true;
    } catch {
      /* offline / no remote — soft */
    }
  }
  try {
    const status = await git(root, ['status', '--short', '--branch']);
    const lines = status.split('\n');
    const header = lines[0] ?? '';
    const branch = parseStatusBranch(header);
    const ahead = Number(header.match(/ahead (\d+)/)?.[1] ?? '0');
    const behind = Number(header.match(/behind (\d+)/)?.[1] ?? '0');
    const dirty = lines.slice(1).some((l) => l.trim().length > 0);

    const safe = async (args: string[]): Promise<string> => {
      try { return (await git(root, args)).trim(); } catch { return ''; }
    };
    const head = await safe(['rev-parse', '--short', 'HEAD']);
    const recentCommits = await safe(['log', '--oneline', '-8']);
    const diffStat = await safe(['diff', '--stat']);

    return { available: true, branch, dirty, ahead, behind, head, recentCommits, diffStat, fetched };
  } catch {
    return { available: false };
  }
}
