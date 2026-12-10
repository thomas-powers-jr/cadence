// packages/core/tests/handoff/session-pointer.test.ts
//
// Phase 366 (T1): the freshest SESSION handoff pointer the SessionStart banner
// prints. It must name the same doc `cadence resume` serves (AC-2) and read
// `label` / `generated_at` from the front-matter block only (AC-3).
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  findSessionHandoffPointer,
  renderSessionHandoffPointerLine,
} from '../../src/handoff/session-pointer.js';
import { locateFreshestHandoff } from '../../src/handoff/locate.js';

const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0)) await rm(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => undefined);
});

async function makeRoot(): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'cadence-366-pointer-')));
  roots.push(root);
  await mkdir(join(root, '.cadence', 'handoff'), { recursive: true });
  return root;
}

function doc(frontMatter: string[], body: string[] = ['## Next action', 'keep going.']): string {
  return ['---', ...frontMatter, '---', '', ...body, ''].join('\n');
}

describe('findSessionHandoffPointer (phase 366)', () => {
  it('AC-2: on a generated_at tie it names the lastHandoff doc, the one resume serves', async () => {
    const root = await makeRoot();
    const at = 'generated_at: 2026-11-01T10:00:00.000Z';
    await writeFile(join(root, '.cadence', 'handoff', 'SESSION-2026-11-01-a.md'), doc(['cadence_handoff: 2', at, 'label: a']));
    await writeFile(join(root, '.cadence', 'handoff', 'SESSION-2026-11-01-b.md'), doc(['cadence_handoff: 2', at, 'label: b']));

    const pointer = await findSessionHandoffPointer(root, 'SESSION-2026-11-01-a.md');
    expect(pointer).toStrictEqual({
      path: '.cadence/handoff/SESSION-2026-11-01-a.md',
      label: 'a',
      generatedAt: '2026-11-01T10:00:00.000Z',
    });
    const served = await locateFreshestHandoff(root, 'SESSION-2026-11-01-a.md');
    expect(basename(served?.path ?? '')).toBe('SESSION-2026-11-01-a.md');
    expect(renderSessionHandoffPointerLine(pointer!)).toBe(
      'Session handoff: .cadence/handoff/SESSION-2026-11-01-a.md (label: a, generated_at: 2026-11-01T10:00:00.000Z) — cadence resume replays it',
    );
  });

  it('AC-3: label comes from the front matter only, never a body line', async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, '.cadence', 'handoff', 'SESSION-2026-11-02-nolabel.md'),
      doc(['cadence_handoff: 2', 'generated_at: 2026-11-02T08:00:00.000Z'], ['## Notes', 'label: decoy']),
    );
    const pointer = await findSessionHandoffPointer(root, null);
    expect(pointer).toStrictEqual({
      path: '.cadence/handoff/SESSION-2026-11-02-nolabel.md',
      label: null,
      generatedAt: '2026-11-02T08:00:00.000Z',
    });
    expect(renderSessionHandoffPointerLine(pointer!)).toBe(
      'Session handoff: .cadence/handoff/SESSION-2026-11-02-nolabel.md (generated_at: 2026-11-02T08:00:00.000Z) — cadence resume replays it',
    );
  });

  it('reads CRLF front matter', async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, '.cadence', 'handoff', 'SESSION-2026-11-03-crlf.md'),
      doc(['cadence_handoff: 2', 'generated_at: 2026-11-03T08:00:00.000Z', 'label: crlf']).replace(/\n/g, '\r\n'),
    );
    expect(await findSessionHandoffPointer(root, null)).toStrictEqual({
      path: '.cadence/handoff/SESSION-2026-11-03-crlf.md',
      label: 'crlf',
      generatedAt: '2026-11-03T08:00:00.000Z',
    });
  });

  it('reads front matter after a UTF-8 BOM', async () => {
    const root = await makeRoot();
    await writeFile(
      join(root, '.cadence', 'handoff', 'SESSION-2026-11-04-bom.md'),
      `﻿${doc(['cadence_handoff: 2', 'generated_at: 2026-11-04T08:00:00.000Z', 'label: bom'])}`,
    );
    expect(await findSessionHandoffPointer(root, null)).toStrictEqual({
      path: '.cadence/handoff/SESSION-2026-11-04-bom.md',
      label: 'bom',
      generatedAt: '2026-11-04T08:00:00.000Z',
    });
  });

  it('returns null when there is no SESSION doc', async () => {
    const root = await makeRoot();
    expect(await findSessionHandoffPointer(root, null)).toBeNull();
  });
});

describe('renderSessionHandoffPointerLine (phase 366)', () => {
  it('leaves the parenthetical out when label and generated_at are both absent', () => {
    expect(renderSessionHandoffPointerLine({ path: '.cadence/handoff/SESSION-x.md', label: null, generatedAt: null })).toBe(
      'Session handoff: .cadence/handoff/SESSION-x.md — cadence resume replays it',
    );
  });

  it('collapses whitespace so the line stays one line', () => {
    expect(
      renderSessionHandoffPointerLine({ path: '.cadence/handoff/SESSION-x.md', label: 'two\n  words', generatedAt: null }),
    ).toBe('Session handoff: .cadence/handoff/SESSION-x.md (label: two words) — cadence resume replays it');
  });
});
