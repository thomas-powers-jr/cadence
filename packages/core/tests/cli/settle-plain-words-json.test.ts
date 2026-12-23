import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Fixture } from '@thomas-powers-jr/cadence-testkit';
import { plainWordsRepo } from '../services/__fixtures__/plain-words-repo.js';

const CADENCE_CLI = join(dirname(fileURLToPath(import.meta.url)), '../../dist/cli/index.js');
const PLAIN = /Not finished yet|Finished:|Closed, but/;

const fixtures: Fixture[] = [];
afterEach(async () => {
  for (const fx of fixtures.splice(0)) await fx.cleanup();
});
const repo = (testCommand: string): Promise<string> =>
  plainWordsRepo({ testCommand, track: (fx) => fixtures.push(fx) });

interface Envelope {
  data: { messages?: Record<string, string>; refusal?: Record<string, unknown> | null };
  refusal: Record<string, unknown> | null;
}
function run(cwd: string, ...flags: string[]): { status: number | null; stdout: string; stderr: string } {
  return spawnSync(process.execPath, [CADENCE_CLI, 'settle', 'run', '--auto', ...flags], { cwd, encoding: 'utf8' });
}
const envelope = (stdout: string): Envelope => JSON.parse(stdout) as Envelope;

describe('settle run output shape (394-01)', { timeout: process.platform === 'win32' ? 120_000 : 60_000 }, () => {
  it('394-01/AC-12: a refused settle carries the new fields in data only, and prints no plain wording without --json', async () => {
    const root = await repo('node fail.cjs --token=hunter2');

    const dry = run(root, '--dry-run', '--json');
    expect(dry.status).toBe(1);
    expect(envelope(dry.stdout).data).not.toHaveProperty('messages');
    expect(envelope(dry.stdout).data.refusal).toMatchObject({ at: 'build-test-must-pass' });
    expect(envelope(dry.stdout).data.refusal).not.toHaveProperty('causes');

    const text = run(root);
    expect(text.status).toBe(1);
    expect(`${text.stdout}${text.stderr}`).not.toMatch(PLAIN);

    const json = run(root, '--json');
    expect(json.status).toBe(1);
    const env = envelope(json.stdout);
    expect(Object.keys(env.refusal ?? {}).sort()).toEqual(['at', 'reason']);
    expect(env.data.refusal?.['causes']).toEqual([
      { kind: 'tests-failed', command: 'node [arguments not shown]', exitCode: 3 },
    ]);
    expect(env.data.messages?.['minimal']).toBe('Not finished yet: the tests failed.');
    expect(json.stderr).not.toMatch(PLAIN);
    expect(json.stdout).not.toContain('hunter2');
  });

  it('394-01/AC-12: a finished settle carries messages, a null refusal, and the text it printed before', async () => {
    const text = run(await repo('node pass.cjs'));
    expect(text.status).toBe(0);
    expect(text.stdout).toContain('Settled 01-01');
    expect(`${text.stdout}${text.stderr}`).not.toMatch(PLAIN);

    const root = await repo('node pass.cjs');
    const dry = run(root, '--dry-run', '--json');
    expect(dry.status).toBe(0);
    expect(envelope(dry.stdout).data).not.toHaveProperty('messages');
    expect(envelope(dry.stdout).data.refusal).toBeNull();

    const json = run(root, '--json');
    expect(json.status).toBe(0);
    expect(envelope(json.stdout).refusal).toBeNull();
    expect(envelope(json.stdout).data.messages?.['full']).toBe('Settled 01-01');
    expect(json.stderr).not.toMatch(PLAIN);
  });
});
