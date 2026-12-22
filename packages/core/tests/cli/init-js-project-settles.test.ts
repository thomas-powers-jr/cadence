import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { tempRepo, type Fixture } from '@thomas-powers-jr/cadence-testkit';

// 390-01 (phase 390) — a plain JavaScript project's `greet.test.js` used to be
// invisible to the coverage scanner, because init only wrote `.test.ts(x)`
// globs, so settle refused with "no test files matched configured globs".

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const CADENCE_CLI = join(TEST_DIR, '..', '..', 'dist', 'cli', 'index.js');

function run(args: string[], cwd: string): Promise<{ out: string; code: number }> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CADENCE_CLI, ...args], { cwd });
    let out = '';
    p.stdout.on('data', (d) => (out += d.toString()));
    p.stderr.on('data', (d) => (out += d.toString()));
    p.on('close', (code) => resolve({ out, code: code ?? 1 }));
  });
}

const DRAFT = `---
phase: 01-greet
id: 01-01
tier: standard
status: PENDING
---

# 01-01 — Greet

## Objective

Greet by name.

## Acceptance Criteria

### AC-1: greets by name
Given a name
When greet runs
Then it returns a greeting

## Tasks

### T1: greet
- files: \`greet.test.js\`
- action: write greet
- verify: npm test
- done: AC-1
- stop: halt when the test passes

## Boundaries

- DO NOT add other greetings.
`;

let active: Fixture | null = null;
afterEach(async () => {
  if (active) {
    await active.cleanup();
    active = null;
  }
});

describe('a plain JavaScript project with init defaults (phase 390)', () => {
  it('390-01/AC-2: greet.test.js is found and the slice settles without --test-glob', async () => {
    active = await tempRepo();
    const root = active.root;
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: 'greet', version: '1.0.0', scripts: { test: 'node --test' } }),
    );
    await writeFile(
      join(root, 'greet.test.js'),
      "const { test } = require('node:test');\n" +
        "const assert = require('node:assert');\n" +
        "test('01-01/AC-1 greets by name', () => {\n" +
        "  assert.strictEqual('Hello, Ana!', 'Hello, Ana!');\n" +
        '});\n',
    );

    const init = await run(['init', '--gate-profile', 'standard'], root);
    expect(init.code, init.out).toBe(0);

    const created = await run(['draft', 'new', '01-greet', '01', '--title', 'Greet', '--tier', 'standard'], root);
    expect(created.code, created.out).toBe(0);
    await writeFile(join(root, '.cadence/phases/01-greet/01-01-DRAFT.md'), DRAFT);

    const approved = await run(['draft', 'approve', '01-greet', '01'], root);
    expect(approved.code, approved.out).toBe(0);
    const done = await run(['build', 'task', 'T1', '--status=DONE'], root);
    expect(done.code, done.out).toBe(0);

    const settle = await run(['settle', 'run', '--auto'], root);
    expect(settle.out).not.toContain('no test files matched configured globs');
    expect(settle.out).toContain('Settled 01-01');
    expect(settle.code).toBe(0);

    const cfg = JSON.parse(await readFile(join(root, '.cadence/config.json'), 'utf8'));
    expect(cfg.verification.testGlobs).toContain('**/*.test.js');
  });
});
