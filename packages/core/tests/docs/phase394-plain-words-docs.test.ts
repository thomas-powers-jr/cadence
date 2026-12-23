import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFUSAL_CAUSE_KINDS } from '../../src/render/refusal-messages.js';

// 394-01 (phase 394) — the settle result's `refusal.causes` and `messages`.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function settleFieldsSection(): string {
  const doc = read('docs/reference/commands.md');
  const start = doc.indexOf('##### The settle outcome in plain words');
  expect(start).toBeGreaterThan(-1);
  const end = doc.indexOf('\n#### ', start);
  expect(end).toBeGreaterThan(start);
  return doc.slice(start, end);
}

describe('docs: the settle outcome in plain words (394-01)', () => {
  it('394-01/AC-13: commands.md lists the cause kinds the renderer has words for', () => {
    const rows = [...settleFieldsSection().matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]);
    expect([...rows].sort()).toEqual([...REFUSAL_CAUSE_KINDS].sort());
    expect(rows).toHaveLength(26);
  });

  it('394-01/AC-13: commands.md names the fields, defines proven and excludes the dry run', () => {
    const text = flat(settleFieldsSection());
    for (const field of ['`data.refusal.causes`', '`data.messages`', '`minimal`', '`some`', '`full`']) {
      expect(text).toContain(field);
    }
    expect(text).toContain(
      'A criterion is *proven* when its settle verdict is pass and either a deep-verify verdict from a provider other than `mock`, given the changes to read, passed it, or a qualifying test is linked to it and the configured test command passed in this settle.',
    );
    expect(text).toContain(
      'A criterion that such a provider rejected, that a person answered fail for, that is marked `unobservable` or that has no verdict is not proven',
    );
    expect(text).toContain(
      '`Finished: 2 of 2 proven.` only when each criterion is proven, each task of the plan is done, and no bypass or waved-through review failure is recorded',
    );
    expect(text).toContain('A dry run carries neither field.');
  });

  it('394-01/AC-13: mcp.md says cadence_settle returns them as structured content', () => {
    const text = flat(read('docs/mcp.md'));
    expect(text).toContain('`cadence_settle` returns `refusal.causes` and `messages` in its structured content');
  });

  it('394-01/AC-13: CONTEXT.md defines the cause of a refusal', () => {
    const entry = /\*\*Cause\*\* \(of a refusal\):\n([\s\S]*?)\n\n/.exec(read('CONTEXT.md'))?.[1] ?? '';
    expect(flat(entry)).toContain('`data.refusal.causes`');
  });
});
