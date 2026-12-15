import { describe, it, expect } from 'vitest';
import { parseDraftMd } from '../../src/parse/draft-parser.js';
import type { Task } from '@thomas-powers-jr/cadence-types';

/**
 * Phase 375 (rec-20261214-001): the `- files:` line keeps bare
 * comma-separated paths, treats a "no files" note as no paths, records
 * bare text it could not read as a path on `filesDropped`, and no longer
 * captures the following line when the files: line is empty.
 */

/** Build a DRAFT whose Tasks section holds the given task bodies (lines after the heading). */
function draftWithTasks(taskBodies: string[][]): string {
  const tasks = taskBodies
    .map((lines, i) => [`### T${i + 1}: task ${i + 1}`, ...lines].join('\n'))
    .join('\n\n');
  return [
    '---',
    'phase: 375-draft-bare-files',
    'id: 375-01',
    'tier: standard',
    'status: PENDING',
    '---',
    '',
    '# 375-01 — Files line fixture',
    '',
    '## Objective',
    '',
    'Fixture.',
    '',
    '## Acceptance Criteria',
    '',
    '### AC-1: fixture',
    'Given a fixture',
    'When it is parsed',
    'Then it parses',
    '',
    '## Tasks',
    '',
    tasks,
    '',
    '## Boundaries',
    '',
    '- none',
    '',
  ].join('\n');
}

function tail(): string[] {
  return ['- action: do it', '- verify: vitest passes', '- done: AC-1'];
}

function parseTasksOf(filesLines: string[]): Task[] {
  return parseDraftMd(draftWithTasks(filesLines.map((f) => [f, ...tail()]))).tasks;
}

describe('parseDraftMd — files: line (phase 375)', () => {
  it('375-01/AC-1: a bare comma-separated files: line parses to its paths', () => {
    const [t1, t2, t3, t4] = parseTasksOf([
      '- files: packages/core/src/a.ts, packages/core/tests/a.test.ts',
      '- files: a.ts,',
      '- files: nonexistent.ts',
      '- files: none_helpers.ts, none-fixture.ts',
    ]);
    expect(t1!.files).toEqual(['packages/core/src/a.ts', 'packages/core/tests/a.test.ts']);
    expect(t2!.files).toEqual(['a.ts']);
    expect(t3!.files).toEqual(['nonexistent.ts']);
    expect(t4!.files).toEqual(['none_helpers.ts', 'none-fixture.ts']);
    const [t5] = parseTasksOf(['- files: n/a.ts']);
    expect(t5!.files).toEqual(['n/a.ts']);
    expect('filesDropped' in t4!).toBe(false);
    expect('filesDropped' in t1!).toBe(false);
    expect('filesDropped' in t2!).toBe(false);
    expect('filesDropped' in t3!).toBe(false);
  });

  it('375-01/AC-2: a line containing a backtick keeps the backtick-only parse', () => {
    const [t1, t2, t3] = parseTasksOf([
      '- files: `README.md`, memory `project_keel.md`',
      '- files: `packages/core/src/status.ts` (renderStatus), tests',
      '- files: memory `x.md`, prose',
    ]);
    expect(t1!.files).toEqual(['README.md', 'project_keel.md']);
    expect(t2!.files).toEqual(['packages/core/src/status.ts']);
    expect(t3!.files).toEqual(['x.md']);
    expect('filesDropped' in t3!).toBe(false);
    expect('filesDropped' in t1!).toBe(false);
    expect('filesDropped' in t2!).toBe(false);
  });

  it('375-01/AC-3: a "no files" note parses to no paths and records nothing dropped', () => {
    const tasks = parseTasksOf([
      '- files: (none — verification only)',
      '- files: N/A',
      '- files: —',
      '- files: _(no file diff — git op only)_',
      '- files: none written outside a report',
      '- files: n/a',
      '- files: NONE',
      '- files: none.',
      '- files: -',
      '- files: –',
    ]);
    expect(tasks).toHaveLength(10);
    for (const t of tasks) {
      expect(t.files).toEqual([]);
      expect('filesDropped' in t).toBe(false);
    }
  });

  it('375-01/AC-4: an empty files: line does not capture the following line', () => {
    const tasks = parseDraftMd(
      draftWithTasks([
        ['- files:', '- action: edit `a.ts`, `b.ts`', '- verify: v', '- done: AC-1'],
        ['- files: ', '- action: edit a.ts, b.ts', '- verify: v', '- done: AC-1'],
      ]),
    ).tasks;
    const [t1, t2] = tasks;
    expect(t1!.files).toEqual([]);
    expect(t2!.files).toEqual([]);
    expect('filesDropped' in t1!).toBe(false);
    expect('filesDropped' in t2!).toBe(false);
    expect(t1!.action).toBe('edit `a.ts`, `b.ts`');
  });

  it('375-01/AC-5: bare text that is not a path is recorded on filesDropped', () => {
    const [t1, t2] = parseTasksOf([
      '- files: packages/core/src/a.ts, plus tests',
      '- files: the hook dispatch code',
    ]);
    expect(t1!.files).toEqual(['packages/core/src/a.ts']);
    expect(t1!.filesDropped).toEqual(['plus tests']);
    expect(t2!.files).toEqual([]);
    expect(t2!.filesDropped).toEqual(['the hook dispatch code']);
  });

  it('375-01/AC-5: a bare brace glob or a quoted token is recorded on filesDropped, not kept as a path', () => {
    const [t1, t2, t3] = parseTasksOf([
      '- files: packages/{a,b}.ts',
      '- files: "a.ts", b.ts',
      '- files: src/{a,b,c}.ts, d.ts',
    ]);
    expect(t1!.files).toEqual([]);
    expect(t1!.filesDropped).toEqual(['packages/{a,b}.ts']);
    // A comma inside braces does not split: the middle `b` of a three-way
    // glob is not declared as a file (settle code-review finding).
    expect(t3!.files).toEqual(['d.ts']);
    expect(t3!.filesDropped).toEqual(['src/{a,b,c}.ts']);
    expect(t2!.files).toEqual(['b.ts']);
    expect(t2!.filesDropped).toEqual(['"a.ts"']);
  });

  it('375-01/AC-1: the files: line is read from a line start, not from `files:` inside another field', () => {
    const [t1] = parseDraftMd(
      draftWithTasks([
        ['- action: rename the pre-files: helper', '- files: a.ts, b.ts', '- verify: v', '- done: AC-1'],
      ]),
    ).tasks;
    expect(t1!.files).toEqual(['a.ts', 'b.ts']);
    expect('filesDropped' in t1!).toBe(false);
  });
});
