import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS } from '../../src/mcp/tools.js';
import { readChangesetOrConsumed } from '../support/changeset-evidence.js';

// Phase 361 (361-01, T2): statements the code contradicted, corrected.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');

/** CLAUDE.md's named failure-mode bullet, from its `- **Name.**` line to the next bullet. */
function failureMode(text: string, name: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`- **${name}.**`));
  if (start < 0) return '';
  let end = start + 1;
  while (end < lines.length && !/^(- \*\*|#)/.test(lines[end] ?? '')) end++;
  return lines.slice(start, end).join('\n');
}

/** Each fenced block with the nearest non-blank line above its opening fence. */
function fencedBlocks(text: string): { intro: string; body: string }[] {
  const lines = text.split('\n');
  const out: { intro: string; body: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!(lines[i] ?? '').startsWith('```')) continue;
    let j = i + 1;
    while (j < lines.length && !(lines[j] ?? '').startsWith('```')) j++;
    let k = i - 1;
    while (k >= 0 && (lines[k] ?? '').trim() === '') k--;
    out.push({ intro: k >= 0 ? (lines[k] ?? '') : '', body: lines.slice(i + 1, j).join('\n') });
    i = j;
  }
  return out;
}

describe('phase 361: false statements', () => {
  it('361-01/AC-3: the MCP tool count in three guides matches TOOLS', () => {
    const n = TOOLS.length;
    expect(read('docs/quickstart.md')).toContain(`${n} tools`);
    expect(read('docs/cli.md')).toContain(`${n} tools`);
    expect(read('docs/concepts.md')).toContain(`${n} MCP tools`);
    for (const f of ['docs/quickstart.md', 'docs/cli.md', 'docs/concepts.md']) {
      const text = read(f);
      for (const stale of ['has 10 tools', 'advertises 10 tools', 'the 18 MCP tools']) {
        expect({ f, stale, found: text.includes(stale) }).toStrictEqual({ f, stale, found: false });
      }
    }
  });

  it('361-01/AC-4: DEMO.md shows the .skip dodge being caught, in a dated transcript', () => {
    const demo = read('docs/DEMO.md');
    const headings = demo.split('\n').filter((l) => /^#+\s/.test(l));
    expect(headings.filter((h) => h.includes('NOT caught'))).toStrictEqual([]);
    const caught = fencedBlocks(demo).filter((b) => b.body.includes("'s only linked test is skipped"));
    expect(caught).toHaveLength(1);
    expect(caught[0]?.intro).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(caught[0]?.intro).toMatch(/cadence(-core)? v?\d+\.\d+\.\d+/);
  });

  it('361-01/AC-5: AGENTS.md points at real decision records', () => {
    const agents = read('AGENTS.md');
    expect(agents).not.toContain('docs/adr/');
    expect(agents).toContain('DESIGN.md');
    expect(agents).toContain('CLAUDE.md');
  });

  it('361-01/AC-6: the two pending changesets no longer describe closed gaps', () => {
    // Release-proof (v1.77.0): reads the changeset, or its consumed CHANGELOG entries.
    const diffBase = readChangesetOrConsumed(REPO_ROOT, '.changeset/boundary-scan-diff-base.md', 'phase 351; rec-20261125-001');
    const bounded = readChangesetOrConsumed(REPO_ROOT, '.changeset/bounded-ac-then.md', 'phase 350; rec-20261121-005');
    expect(diffBase.frontmatter).not.toStrictEqual([]);
    expect(bounded.frontmatter).not.toStrictEqual([]);
    expect(diffBase.body).not.toContain('still not recorded');
    expect(bounded.body).not.toContain('still unanchored');
  });

  it('361-01/AC-7: the Release re-run rule says verify first, then re-run', () => {
    const entry = failureMode(read('CLAUDE.md'), 'The Release Re-Run');
    expect(entry).not.toBe('');
    expect(entry).not.toContain('fails on already-published versions');
    expect(entry).toContain('partial publish');
    expect(entry).toContain('five minutes');
    const release = read('docs/release.md');
    expect(release).toContain('partial publish');
    expect(release).toContain('five minutes');
    expect(read('.claude/skills/release-cut/SKILL.md')).not.toContain('fails on already-published versions');
  });
});
