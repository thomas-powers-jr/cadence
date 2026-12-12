/**
 * Phase 372 (372-01, T4): `--json` on the mutating loop commands, end to end
 * through the built CLI against ephemeral repos.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';
import type { JsonEnvelope } from '../../src/cli/json-output.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CADENCE_CLI = join(__dirname, '../../dist/cli/index.js');

interface RunResult {
  stdout: string;
  stderr: string;
  code: number;
}

function run(args: string[], cwd: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], { cwd });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d.toString()));
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('exit', (code) => resolve({ stdout, stderr, code: code ?? 0 }));
  });
}

/** Assert stdout is exactly one JSON line and parse it as an envelope. */
function envelope(r: RunResult): JsonEnvelope {
  expect(r.stdout.endsWith('\n')).toBe(true);
  expect(r.stdout.trimEnd().split('\n')).toHaveLength(1);
  return JSON.parse(r.stdout) as JsonEnvelope;
}

function dataField(env: JsonEnvelope, key: string): unknown {
  expect(env.data).not.toBeNull();
  return env.data === null ? undefined : env.data[key];
}

const FORBIDDEN_DRAFT = `---
phase: 09-demo
id: 09-01
tier: standard
status: PENDING
---

# 09-01 — Demo

## Objective

Make widget glow.

## Acceptance Criteria

### AC-1: Glows
Given widget exists
When user enables glow
Then widget emits photons

## Tasks

### T1: Add flag
- files: \`src/widget.ts\`
- action: add prop
- verify: tests pass
- done: AC-1
- stop: halt if the flag changes widget's public API

## Boundaries
`;

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('--json on the mutating commands (phase 372)', () => {
  it('372-01/AC-14: draft new, draft add-ac and draft approve print one success envelope apiece', async () => {
    active = await tempRepo({ initialized: true });
    const root = active.root;

    const created = await run(['draft', 'new', '09-demo', '01', '--json'], root);
    const e1 = envelope(created);
    expect(created.code).toBe(0);
    expect(e1.ok).toBe(true);
    expect(e1.command).toBe('draft new');
    expect(String(dataField(e1, 'path'))).toMatch(/09-01-DRAFT\.md$/);

    const added = await run(
      ['draft', 'add-ac', '09-demo', '01', '--given', 'g', '--when', 'w', '--then', 't', '--json'],
      root,
    );
    const e2 = envelope(added);
    expect(added.code).toBe(0);
    expect(e2.ok).toBe(true);
    expect(e2.command).toBe('draft add-ac');
    expect(String(dataField(e2, 'path'))).toMatch(/09-01-DRAFT\.md$/);

    const approved = await run(['draft', 'approve', '09-demo', '01', '--no-approve', '--json'], root);
    const e3 = envelope(approved);
    expect(approved.code).toBe(0);
    expect(e3.ok).toBe(true);
    expect(e3.command).toBe('draft approve');
    expect(dataField(e3, 'id')).toBe('09-01');
    expect(dataField(e3, 'loopPosition')).toBe('BUILD');
  });

  it('372-01/AC-15: draft approve --json reports a coherence refusal whose reason is read from stderr', async () => {
    active = await tempRepo({ initialized: true });
    const root = active.root;
    // Scaffold through the CLI so the loop sits at DRAFT, then replace the
    // DRAFT with one that touches a PROJECT.md-forbidden file.
    const created = await run(['draft', 'new', '09-demo', '01'], root);
    expect(created.code).toBe(0);
    await mkdir(join(root, '.cadence/phases/09-demo'), { recursive: true });
    await writeFile(join(root, '.cadence/phases/09-demo/09-01-DRAFT.md'), FORBIDDEN_DRAFT);
    await writeFile(join(root, '.cadence/PROJECT.md'), '# proj\n\nDO NOT edit src/widget.ts.\n');

    const r = await run(['draft', 'approve', '09-demo', '01', '--no-approve', '--json'], root);
    const env = envelope(r);
    expect(r.code).toBe(2);
    expect(env.ok).toBe(false);
    expect(env.exitCode).toBe(2);
    expect(env.refusal?.at).toBe('coherence');
    expect(env.refusal?.reason).toContain('PROJECT_FORBIDDEN');
    // The coherence site returns `at` only, so the reason is the stderr text.
    expect(r.stderr).toContain(env.refusal?.reason ?? '<none>');
  });

  it('372-01/AC-16: build task usage errors print an envelope with --json and the old text without it', async () => {
    active = await tempRepo({ initialized: true });
    const root = active.root;

    const withJson = await run(['build', 'task', 'T1', '--execution', 'sideways', '--json'], root);
    const env = envelope(withJson);
    expect(withJson.code).toBe(2);
    expect(env.ok).toBe(false);
    expect(env.command).toBe('build task');
    expect(env.refusal?.at).toBe('usage');
    expect(env.refusal?.reason).toContain('sideways');

    const plain = await run(['build', 'task', 'T1', '--execution', 'sideways'], root);
    expect(plain.code).toBe(2);
    expect(plain.stdout).toBe('');
    expect(plain.stderr).toBe('build task: invalid --execution "sideways". Allowed: inline | dispatch\n');
  });

  it('372-01/AC-17: settle run --dry-run --interactive --json is a usage envelope', async () => {
    active = await tempRepo({ initialized: true });
    const r = await run(['settle', 'run', '--dry-run', '--interactive', '--json'], active.root);
    const env = envelope(r);
    expect(r.code).toBe(2);
    expect(env.ok).toBe(false);
    expect(env.command).toBe('settle run');
    expect(env.refusal?.at).toBe('usage');
    expect(env.refusal?.reason).toContain('--interactive cannot be combined with --dry-run');
  });

  it('372-01/AC-18: settle run and spec approve in an IDLE repo print loop-position envelopes', async () => {
    active = await tempRepo({ initialized: true });
    const root = active.root;

    const settled = await run(['settle', 'run', '--auto', '--json'], root);
    const e1 = envelope(settled);
    expect(settled.code).toBe(1);
    expect(e1.command).toBe('settle run');
    expect(e1.refusal?.at).toBe('loop-position');

    const spec = await run(['spec', 'approve', '09-demo', '01', '--json'], root);
    const e2 = envelope(spec);
    expect(spec.code).toBe(1);
    expect(e2.command).toBe('spec approve');
    expect(e2.refusal?.at).toBe('loop-position');
  });

  it('372-01/AC-19: without --json, draft approve prints the unchanged human line on stdout', async () => {
    active = await tempRepo({ initialized: true });
    const root = active.root;
    const created = await run(['draft', 'new', '09-demo', '01'], root);
    expect(created.code).toBe(0);

    const r = await run(['draft', 'approve', '09-demo', '01', '--no-approve'], root);
    expect(r.stdout).toBe('Approved 09-01; loopPosition=BUILD\n');
    expect(r.code).toBe(0);
  });
});
