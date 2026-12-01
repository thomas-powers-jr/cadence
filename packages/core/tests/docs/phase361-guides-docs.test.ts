import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 361 (361-01, T4): the guides catch up with phases 349-360.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8');

/** The text from `heading` to the next heading of the same or higher level. */
function section(text: string, heading: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trimEnd() === heading);
  if (start < 0) return '';
  const level = /^#+/.exec(heading)?.[0].length ?? 0;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = /^(#+)\s/.exec(lines[i] ?? '');
    if (m && (m[1]?.length ?? 99) <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

describe('phase 361: guides', () => {
  it('361-01/AC-13: cli.md uses --preset', () => {
    const init = section(read('docs/cli.md'), '## init — set up a project');
    expect(init).toContain('--preset team');
    const profileLines = init.split('\n').filter((l) => l.includes('--profile'));
    expect(profileLines).toHaveLength(1);
    expect(profileLines[0]).toContain('deprecated');
  });

  it('361-01/AC-14: claude-code.md explains silent hooks', () => {
    const doc = read('docs/claude-code.md').replace(/\s+/g, ' ');
    expect(doc).toContain('host-hooks-liveness');
    expect(doc).toContain('repository root');
  });

  it('361-01/AC-15: CONTRIBUTING.md states the contributor essentials', () => {
    const doc = read('CONTRIBUTING.md');
    for (const s of [
      '22',
      'git config core.hooksPath .githooks',
      '.changeset',
      'ci-success',
      'security-success',
      'codeql-success',
      'tsconfig.test.json',
    ]) {
      expect({ s, found: doc.includes(s) }).toStrictEqual({ s, found: true });
    }
  });
});
