import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 361 (361-01, T1): the README family states what the code does.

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

function linkTargets(text: string): string[] {
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1] ?? '');
}

describe('phase 361: README family', () => {
  it("361-01/AC-1: README's CI section names the three OSes and the three required checks", () => {
    const ci = section(read('README.md'), '## Continuous integration');
    for (const s of ['Ubuntu', 'macOS', 'Windows', 'ci-success', 'security-success', 'codeql-success']) {
      expect(ci).toContain(s);
    }
    expect(ci).not.toContain('across Node 22 on Ubuntu.');
  });

  it('361-01/AC-2: the init --demo example no longer claims zero prompts', () => {
    const demoLines = ['README.md', 'packages/core/README.md'].flatMap((f) =>
      read(f)
        .split('\n')
        .filter((l) => l.includes('cadence init --demo'))
        .map((l) => [f, l]),
    );
    expect(demoLines.length).toBeGreaterThanOrEqual(2);
    expect(demoLines.filter(([, l]) => l?.includes('zero prompts'))).toStrictEqual([]);
  });

  it('361-01/AC-16: the docs indexes link the existing guides', () => {
    const docsIndex = linkTargets(read('docs/README.md'));
    for (const t of ['team-rollout.md', 'migration-npm-scope.md', 'DEMO.md', 'reference/exit-codes.md']) {
      expect(docsIndex).toContain(t);
    }
    const readme = read('README.md');
    const readmeTargets = linkTargets(readme);
    for (const t of ['./docs/reference/exit-codes.md', './docs/team-rollout.md', './CONTRIBUTING.md']) {
      expect(readmeTargets).toContain(t);
    }
    const cliEntry = readme.split('\n').filter((l) => l.includes('](./docs/cli.md)'));
    expect(cliEntry).toHaveLength(1);
    expect(cliEntry[0]).not.toContain('all subcommands and flags');
    // The site's link rewriter refuses a published page's link to an unrouted doc.
    const routes = read('website/scripts/routes.mjs');
    for (const src of ['docs/reference/exit-codes.md', 'docs/team-rollout.md', 'docs/DEMO.md']) {
      expect(routes).toContain(`src: '${src}'`);
    }
  });
});
