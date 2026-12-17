import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUnguardedChangesetReads } from '../support/changeset-read-guard.js';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

/** Every `.ts` file under `dir`, recursively, skipping `node_modules`. */
function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

// Every `.ts` file under each package's `tests/` directory.
function testTreeFiles(): string[] {
  const packagesDir = join(REPO_ROOT, 'packages');
  const files: string[] = [];
  for (const pkg of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue;
    const testsDir = join(packagesDir, pkg.name, 'tests');
    if (existsSync(testsDir)) files.push(...tsFiles(testsDir));
  }
  return files;
}

// 383-01 (phase 383) — `changeset version` deletes every consumable
// changeset file at release, so a test that reads one without an existsSync
// fallback goes red on the next release branch (phases 300, 301 and 324 all
// did). The scanner flags such raw reads. Every fixture below is built at
// runtime from CS so that this file never holds a quoted changeset directory
// literal next to a quoted markdown file name, and the live-tree scan does
// not flag its own fixtures.
const CS = '.change' + 'set';

describe('findUnguardedChangesetReads (383-01)', () => {
  it('383-01/AC-1: an unguarded read of a bound changeset path is flagged', () => {
    const source = `const P = join(ROOT, '${CS}', 'x.md');\nconst t = readFileSync(P, 'utf8');`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 1, unguarded: ['P'] });
  });

  it('383-01/AC-2: the same read behind an existsSync check on the same path is not flagged', () => {
    const source =
      `const P = join(ROOT, '${CS}', 'x.md');\n` +
      `if (existsSync(P)) {\n` +
      `const t = readFileSync(P, 'utf8');\n` +
      `}`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 1, unguarded: [] });
  });

  it('383-01/AC-3: helper reads and fixture writes are not flagged', () => {
    const source =
      `const v = readChangesetOrConsumed(REPO_ROOT, '${CS}/x.md', 'd');\n` +
      `writeFileSync(join(root, '${CS}', 'foo.md'), '');\n` +
      `join('${CS}', 'x.md');\n` +
      `writeFileSync('${CS}/foo.md', '');\n` +
      `readChangesetOrConsumed('${CS}/x.md');\n` +
      `expect('${CS}/x.md');`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 0, unguarded: [] });
  });

  it('383-01/AC-4: a wrapper call given the changeset segments directly is flagged', () => {
    const source = `const t = read('${CS}', 'x.md');`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({
      reads: 0,
      unguarded: [`read('${CS}', 'x.md'`],
    });
  });

  it('383-01/AC-5: the phase 324 test as first committed (d6f5c5f6) is flagged', () => {
    // Lines 14, 113 and 115 of phase324-audit-advisories.test.ts at d6f5c5f6,
    // byte-for-byte, with the changeset directory segment rebuilt from CS.
    const line14 = `const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');`;
    const line113 = `  const CHANGESET = join(ROOT, '${CS}', 'audit-advisories-bump.md');`;
    const line115 = `    const lines = readFileSync(CHANGESET, 'utf8').split(/\\r?\\n/);`;
    const source = [line14, line113, line115].join('\n');
    expect(findUnguardedChangesetReads(source)).toStrictEqual({
      reads: 1,
      unguarded: ['CHANGESET'],
    });
  });

  it('383-01/AC-7: a guarded read of a literal changeset path is counted once and not flagged', () => {
    const source = `if (existsSync('${CS}/x.md')) { readFileSync('${CS}/x.md', 'utf8'); }`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 1, unguarded: [] });
  });
});

describe('findUnguardedChangesetReads review fixes (383-01)', () => {
  it('383-01/AC-8: a read through a typed or var declaration is flagged', () => {
    const source =
      `const P: string = join(ROOT, '${CS}', 'x.md');\n` +
      `var Q = join(ROOT, '${CS}', 'y.md');\n` +
      `readFileSync(P, 'utf8');\nreadFileSync(Q, 'utf8');`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 2, unguarded: ['P', 'Q'] });
  });

  it('383-01/AC-9: an existsSync on a different path, in a comment or in a string is not a guard', () => {
    const source =
      `const P = join(ROOT, '${CS}', 'x.md');\n` +
      `if (existsSync(Q)) {}\n` +
      `// existsSync(P)\n` +
      `const note = 'existsSync(P)';\n` +
      `readFileSync(P, 'utf8');`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 1, unguarded: ['P'] });
  });

  it('383-01/AC-10: assertion and path helpers, the changeset README and reads in comments are not flagged', () => {
    const source =
      `expect(p).toBe('${CS}/x.md');\n` +
      `expect(p).toEqual('${CS}/x.md');\n` +
      `expect(p).toStrictEqual('${CS}/x.md');\n` +
      `files.includes('${CS}/x.md');\n` +
      `basename('${CS}/x.md');\n` +
      `relative('${CS}/x.md', b);\n` +
      `readFileSync(join(REPO_ROOT, '${CS}', 'README.md'), 'utf8');\n` +
      `// readFileSync('${CS}/x.md')\n` +
      `/* read('${CS}', 'x.md') */`;
    expect(findUnguardedChangesetReads(source)).toStrictEqual({ reads: 0, unguarded: [] });
  });
});

describe('the test tree reads no consumable changeset raw (383-01)', () => {
  it('383-01/AC-6: no unguarded changeset read under packages/*/tests — read through readChangesetOrConsumed or changesetEvidencePresent, or guard the read with existsSync on the same path', () => {
    let reads = 0;
    const offenders: { file: string; unguarded: string[] }[] = [];
    for (const file of testTreeFiles()) {
      const scan = findUnguardedChangesetReads(readFileSync(file, 'utf8'));
      reads += scan.reads;
      if (scan.unguarded.length > 0) {
        offenders.push({ file: relative(REPO_ROOT, file).replace(/\\/g, '/'), unguarded: scan.unguarded });
      }
    }
    expect(
      offenders,
      'changeset version deletes consumed changesets at release: use readChangesetOrConsumed or changesetEvidencePresent (tests/support/changeset-evidence.ts), or guard the read with existsSync',
    ).toStrictEqual([]);
    expect(reads).toBeGreaterThanOrEqual(7);
  });
});
