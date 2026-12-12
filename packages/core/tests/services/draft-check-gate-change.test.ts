import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import { draftCheckService } from '../../src/services/draft-check.js';
import { loadConfig } from '../../src/config/loader.js';
import type { CommandIO } from '../../src/services/io.js';

function captureIO(): { io: CommandIO; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (s) => out.push(s), err: (s) => err.push(s) }, out, err };
}

function draftMd(tier: string, file: string): string {
  return `---
phase: 01-foundation
id: 01-01
tier: ${tier}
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
- files: \`${file}\`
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

describe('draft check GATE_CHANGE_TIER from config (phase 371)', () => {
  it('371-01/AC-4: reads gateChangingPaths from config.json and prints the GATE_CHANGE_TIER warning with exit 0', async () => {
    active = await tempRepo({ initialized: true });
    const cfgPath = join(active.root, '.cadence/config.json');
    const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
    cfg.verification = { ...cfg.verification, gateChangingPaths: ['src/gates/**'] };
    await writeFile(cfgPath, JSON.stringify(cfg, null, 2));
    const draftPath = await writeDraft(active.root, draftMd('standard', 'src/gates/x.ts'));

    const { io, err } = captureIO();
    const res = await draftCheckService(active.root, { path: draftPath }, io);

    expect(res.exitCode).toBe(0);
    const stderr = err.join('');
    expect(stderr).toContain('GATE_CHANGE_TIER');
    expect(stderr).toContain('src/gates/x.ts');
  });

  it('the same standard draft prints no GATE_CHANGE_TIER when config.json sets no gateChangingPaths (control for 371-01/AC-4)', async () => {
    active = await tempRepo({ initialized: true });
    const draftPath = await writeDraft(active.root, draftMd('standard', 'src/gates/x.ts'));

    const { io, out, err } = captureIO();
    const res = await draftCheckService(active.root, { path: draftPath }, io);

    expect(res.exitCode).toBe(0);
    expect(err.join('')).not.toContain('GATE_CHANGE_TIER');
    expect(out.join('')).toContain('coherence: OK');
  });

  it('371-01/AC-5: a clean complex draft still prints "coherence: OK" with exit 0 when config.json does not parse', async () => {
    active = await tempRepo({ initialized: true });
    await writeFile(join(active.root, '.cadence/config.json'), '{ not json');
    const draftPath = await writeDraft(active.root, draftMd('complex', 'src/gates/x.ts'));

    const { io, out, err } = captureIO();
    const res = await draftCheckService(active.root, { path: draftPath }, io);

    expect(res.exitCode).toBe(0);
    expect(out.join('')).toContain('coherence: OK');
    expect(err.join('')).toBe('');
  });

  it('371-01/AC-6: loadConfig gives verification.gateChangingPaths [] when the verification object lacks the key', async () => {
    active = await tempRepo({ initialized: true });
    const cfgPath = join(active.root, '.cadence/config.json');
    await writeFile(
      cfgPath,
      JSON.stringify({ verification: { coverageMode: 'assertion' } }, null, 2),
    );
    const raw = JSON.parse(await readFile(cfgPath, 'utf8'));
    expect(raw.verification).toBeDefined();
    expect('gateChangingPaths' in raw.verification).toBe(false);

    const cfg = await loadConfig(active.root);
    expect(cfg.verification.gateChangingPaths).toStrictEqual([]);
  });
});
