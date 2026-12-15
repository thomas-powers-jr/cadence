import { describe, it, expect } from 'vitest';
import { emptyState } from '@thomas-powers-jr/cadence-types';
import type { Draft, Task } from '@thomas-powers-jr/cadence-types';
import { coherenceCheck } from '../../src/coherence/check.js';

function draftWithTasks(tasks: Task[]): Draft {
  return {
    schemaVersion: 1 as const,
    id: '375-01',
    phase: '375-draft-bare-files',
    tier: 'standard' as const,
    title: 'demo',
    objective: 'do thing',
    acceptanceCriteria: [],
    tasks,
    boundaries: [],
    status: 'PENDING' as const,
  };
}

function task(id: string, extra: Partial<Task> = {}): Task {
  return { id, name: id, files: [], action: 'a', verify: 'v', done: [], ...extra } as Task;
}

describe('coherenceCheck FILES_NOT_PARSED (phase 375)', () => {
  it('375-01/AC-6: one warn issue for T2 with filesDropped ["plus tests"], naming T2 and quoting the text', () => {
    const draft = draftWithTasks([task('T1'), task('T2', { filesDropped: ['plus tests'] })]);
    const result = coherenceCheck(draft, emptyState(), '');
    const hits = result.issues.filter((i) => i.code === 'FILES_NOT_PARSED');
    expect(hits).toHaveLength(1);
    const [hit] = hits;
    expect(hit?.severity).toBe('warn');
    expect(hit?.message).toContain('T2');
    expect(hit?.message).toContain('"plus tests"');
    expect(hit?.message).toContain('backticks');
    expect(hit?.message).toContain('(none)');
    expect(hit?.message).toBe(
      'Task T2\'s files: line has text that is not a path: "plus tests"; write paths in backticks, or write (none) if the task edits no files.',
    );
  });

  it('375-01/AC-6: quotes several dropped tokens comma-separated', () => {
    const draft = draftWithTasks([task('T3', { filesDropped: ['plus tests', 'and docs'] })]);
    const hits = coherenceCheck(draft, emptyState(), '').issues.filter((i) => i.code === 'FILES_NOT_PARSED');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.message).toContain('"plus tests", "and docs"');
  });

  it('375-01/AC-6: a draft with no filesDropped yields no FILES_NOT_PARSED issue', () => {
    const draft = draftWithTasks([task('T1'), task('T2', { files: ['src/a.ts'], stop: 'halt' })]);
    const hits = coherenceCheck(draft, emptyState(), '').issues.filter((i) => i.code === 'FILES_NOT_PARSED');
    expect(hits).toHaveLength(0);
  });

  it('375-01/AC-6: an empty filesDropped array yields no FILES_NOT_PARSED issue', () => {
    const draft = draftWithTasks([task('T1', { filesDropped: [] })]);
    const hits = coherenceCheck(draft, emptyState(), '').issues.filter((i) => i.code === 'FILES_NOT_PARSED');
    expect(hits).toHaveLength(0);
  });
});
