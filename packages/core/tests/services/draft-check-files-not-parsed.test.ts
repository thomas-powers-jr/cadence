import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { draftCheckService } from '../../src/services/draft-check.js';
import type { CommandIO } from '../../src/services/io.js';

function captureIO(): { io: CommandIO; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (s) => out.push(s), err: (s) => err.push(s) }, out, err };
}

function draftMd(filesLine: string): string {
  return `---
phase: 01-foundation
id: 01-01
tier: standard
status: PENDING
---

# 01-01 — Demo

## Objective

Make the gate glow.

## Acceptance Criteria

### AC-1: Glows
Given the gate exists
When the user enables glow
Then the gate emits photons

## Tasks

### T1: Add flag
- files: ${filesLine}
- action: add prop
- verify: tests pass
- done: AC-1
- stop: halt once the test is green

## Boundaries
`;
}

async function writeDraft(root: string, md: string): Promise<string> {
  const dir = join(root, '.cadence/phases/01-foundation');
  await mkdir(dir, { recursive: true });
  const path = join(dir, '01-01-DRAFT.md');
  await writeFile(path, md);
  return path;
}

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('draft check FILES_NOT_PARSED (phase 375)', () => {
  it('375-01/AC-7: a files: line of bare text prints FILES_NOT_PARSED on stderr, no "coherence: OK", exit 0', async () => {
    active = await tempRepo({ initialized: true });
    const draftPath = await writeDraft(active.root, draftMd('plus tests'));

    const { io, out, err } = captureIO();
    const res = await draftCheckService(active.root, { path: draftPath }, io);

    expect(res.exitCode).toBe(0);
    const stderr = err.join('');
    expect(stderr).toContain('FILES_NOT_PARSED:');
    expect(stderr).toContain('plus tests');
    expect(out.join('')).not.toContain('coherence: OK');
  });

  it('control for 375-01/AC-7: the same draft with a backticked path prints "coherence: OK"', async () => {
    active = await tempRepo({ initialized: true });
    const draftPath = await writeDraft(active.root, draftMd('`src/a.ts`'));

    const { io, out, err } = captureIO();
    const res = await draftCheckService(active.root, { path: draftPath }, io);

    expect(res.exitCode).toBe(0);
    expect(err.join('')).not.toContain('FILES_NOT_PARSED');
    expect(out.join('')).toContain('coherence: OK');
  });
});
