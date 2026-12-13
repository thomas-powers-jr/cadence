import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Project-root resolution for `cadence hook` (phase 374).
 *
 * A host shim runs `cadence hook <event>` with its working directory set to
 * the hook payload's `cwd`, which can be a subdirectory of the project. These
 * helpers walk up from there to the nearest directory holding a project
 * marker file, stopping at the first git top level so a nested repo or a
 * worktree never inherits the project above it.
 *
 * deja:new — a deliberate small copy of checkpoint's `resolveProjectDir`
 * (packages/checkpoint/src/sensor.ts): core cannot import checkpoint, and
 * this walker adds the repo-top stop that checkpoint's does not have.
 */

/**
 * Walk from `startDir` upward. At each directory: return it when
 * `hasMarker(dir)`; otherwise return `null` when `isRepoTop(dir)`; otherwise
 * step to `dirname(dir)`. Returns `null` at the filesystem root. `startDir`
 * is used as given — never resolved or normalized.
 */
export function resolveHookProjectRoot(
  startDir: string,
  hasMarker: (dir: string) => boolean,
  isRepoTop: (dir: string) => boolean,
): string | null {
  let dir = startDir;
  for (;;) {
    if (hasMarker(dir)) return dir;
    if (isRepoTop(dir)) return null;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * True when `dir/.cadence/config.json` or `dir/.cadence/state.json` exists as
 * a file. The bare `.cadence/` directory is not enough: the user-level store
 * `~/.cadence/` holds only `onboarding.json` and is never a project.
 */
export function hasProjectMarker(dir: string): boolean {
  return isFile(join(dir, '.cadence', 'config.json')) || isFile(join(dir, '.cadence', 'state.json'));
}

/**
 * True when `dir/.git` exists — a directory in a primary checkout, a file in
 * a worktree. Any fs error is `false`.
 */
export function isRepoTop(dir: string): boolean {
  try {
    statSync(join(dir, '.git'));
    return true;
  } catch {
    return false;
  }
}
