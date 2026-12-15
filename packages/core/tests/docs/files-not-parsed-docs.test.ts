import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readChangesetOrConsumed } from '../support/changeset-evidence.js';

// packages/core/tests/docs → repo root is four levels up.
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

function read(rel: string): string {
  return readFileSync(join(REPO_ROOT, rel), 'utf8');
}

/**
 * Slice `text` from the first occurrence of `start` up to (not including) the
 * first occurrence of `end` after it. Fails loudly when either anchor is
 * missing so a renamed heading cannot silently turn the assertions vacuous.
 */
function section(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  expect(from, `start anchor not found: ${start}`).toBeGreaterThanOrEqual(0);
  const to = text.indexOf(end, from + start.length);
  expect(to, `end anchor not found after ${start}: ${end}`).toBeGreaterThan(from);
  return text.slice(from, to);
}

describe('phase 375 — FILES_NOT_PARSED reference docs and changeset', () => {
  it('375-01/AC-10: commands.md draft check section documents FILES_NOT_PARSED and both fixes', () => {
    const draftCheck = section(
      read('docs/reference/commands.md'),
      '#### draft check',
      '#### draft approve',
    );
    expect(draftCheck).toContain('FILES_NOT_PARSED');
    expect(draftCheck).toContain('write paths in backticks');
    expect(draftCheck).toContain('(none)');
  });

  it('375-01/AC-10: the 375 changeset bumps cadence-core and cadence-types by minor', () => {
    // Release-proof: reads the changeset, or its consumed CHANGELOG entries.
    const view = readChangesetOrConsumed(
      REPO_ROOT,
      '.changeset/375-draft-bare-files.md',
      'Phase 375; rec-20261214-001',
    );
    expect([...view.frontmatter].sort()).toStrictEqual([
      '"@thomas-powers-jr/cadence-core": minor',
      '"@thomas-powers-jr/cadence-types": minor',
    ]);
  });
});
