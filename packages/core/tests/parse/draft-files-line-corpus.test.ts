import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import type { Draft } from '@thomas-powers-jr/cadence-types';
import { parseDraftMd } from '../../src/parse/draft-parser.js';

// Phase 375 (rec-20261214-001): a task's `- files:` line may list bare,
// comma-separated paths. These checks run the committed DRAFT corpus through
// the parser. Repo-root resolution and the walk mirror
// packages/core/tests/parse/draft-parser-corpus.test.ts.
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const PHASES_DIR = join(REPO_ROOT, '.cadence', 'phases');

/** Recursively collect every `*-DRAFT.md` under `dir`. Read-only. */
function walkDraftFiles(dir: string): string[] {
  const out: string[] = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkDraftFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('-DRAFT.md')) {
      out.push(full);
    }
  }
  return out.sort();
}

describe('DRAFT files: line — committed corpus (phase 375)', () => {
  it('375-01/AC-8: phase 374-01 DRAFT declares hook.ts and project-root.ts with nothing dropped', () => {
    const file = join(
      PHASES_DIR,
      '374-hooks-resolve-the-project-root-from-a-subdirectory',
      '374-01-DRAFT.md',
    );
    const draft = parseDraftMd(readFileSync(file, 'utf8'));
    const allFiles = draft.tasks.flatMap((t) => t.files);

    expect(draft.tasks).toHaveLength(3);
    expect(allFiles).toContain('packages/core/src/cli/commands/hook.ts');
    expect(allFiles).toContain('packages/core/src/hooks/project-root.ts');
    for (const task of draft.tasks) {
      expect(Object.keys(task)).not.toContain('filesDropped');
    }
  });

  it('375-01/AC-9: no committed DRAFT task carries filesDropped', () => {
    const files = walkDraftFiles(PHASES_DIR);
    let parsed = 0;
    const withDropped: string[] = [];
    for (const file of files) {
      let draft: Draft;
      try {
        draft = parseDraftMd(readFileSync(file, 'utf8'));
      } catch {
        // DRAFTs that already fail to parse are tracked by
        // draft-parser-corpus.test.ts, not here.
        continue;
      }
      parsed++;
      for (const task of draft.tasks) {
        if ('filesDropped' in task) {
          withDropped.push(`${relative(PHASES_DIR, file).replace(/\\/g, '/')}#${task.id}`);
        }
      }
    }

    expect(parsed).toBeGreaterThanOrEqual(300);
    expect(withDropped).toEqual([]);
  });
});
