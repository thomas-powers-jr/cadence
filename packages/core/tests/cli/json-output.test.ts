import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildJsonEnvelope, runJsonCommand } from '../../src/cli/json-output.js';
import type { CommandIO, CommandResult } from '../../src/services/io.js';
import { bufferIO, refuse } from '../../src/services/io.js';

describe('buildJsonEnvelope', () => {
  it('372-01/AC-1: copies a refusal with a stated at and reason', () => {
    const reason = 'draft approve refused: /r/x-DRAFT.md not found.';
    const result: CommandResult = {
      exitCode: 1,
      data: { refusal: { at: 'draft-not-found', reason } },
    };
    expect(buildJsonEnvelope('draft approve', result, 'note: something\n')).toEqual({
      command: 'draft approve',
      ok: false,
      exitCode: 1,
      data: { refusal: { at: 'draft-not-found', reason } },
      refusal: { at: 'draft-not-found', reason },
    });
  });

  it('372-01/AC-2: falls back to stderr for a missing reason and a missing refusal', () => {
    const stderr = '  plan-review: 2 finding(s)\n';
    const first = buildJsonEnvelope(
      'draft approve',
      { exitCode: 1, data: { refusal: { at: 'plan-review' } } },
      stderr,
    );
    expect(first.refusal).toEqual({ at: 'plan-review', reason: 'plan-review: 2 finding(s)' });

    const second = buildJsonEnvelope(
      'settle run',
      { exitCode: 1, data: { refusal: { at: 'gates', reason: '  ' } } },
      stderr,
    );
    expect(second.refusal).toEqual({ at: 'gates', reason: 'plan-review: 2 finding(s)' });

    const third = buildJsonEnvelope('draft approve', { exitCode: 1 }, stderr);
    expect(third.data).toBeNull();
    expect(third.refusal).toEqual({ at: 'unclassified', reason: 'plan-review: 2 finding(s)' });
  });

  it('372-01/AC-3: a successful envelope has a null refusal', () => {
    const a: CommandResult = { exitCode: 0, data: { id: '372-01', loopPosition: 'BUILD' } };
    const b: CommandResult = { exitCode: 0, data: { refusal: null, gates: [] } };
    for (const result of [a, b]) {
      const env = buildJsonEnvelope('draft approve', result, '');
      expect(env.ok).toBe(true);
      expect(env.exitCode).toBe(0);
      expect(env.refusal).toBeNull();
      expect(env.data).toEqual(result.data);
    }
  });
});

describe('refuse', () => {
  it('writes the message to io.err and returns a refusal with the trimmed reason', () => {
    const io = bufferIO();
    const r = refuse(io, 2, 'usage', 'bad flag\n');
    expect(io.stderr()).toBe('bad flag\n');
    expect(io.stdout()).toBe('');
    expect(r).toEqual({ exitCode: 2, data: { refusal: { at: 'usage', reason: 'bad flag' } } });
  });
});

describe('runJsonCommand', () => {
  const realStdoutWrite = process.stdout.write;
  const realStderrWrite = process.stderr.write;
  let stdoutCapture: string;
  let stderrCapture: string;
  let stubStdout: typeof process.stdout.write;
  let stubStderr: typeof process.stderr.write;

  beforeEach(() => {
    stdoutCapture = '';
    stderrCapture = '';
    stubStdout = ((chunk: string | Uint8Array) => {
      stdoutCapture += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString();
      return true;
    }) as typeof process.stdout.write;
    stubStderr = ((chunk: string | Uint8Array) => {
      stderrCapture += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString();
      return true;
    }) as typeof process.stderr.write;
    process.stdout.write = stubStdout;
    process.stderr.write = stubStderr;
  });

  afterEach(() => {
    process.stdout.write = realStdoutWrite;
    process.stderr.write = realStderrWrite;
  });

  it('372-01/AC-4: moves stdout text to stderr, captures stderr, and prints one JSON line', async () => {
    const exitCodeBefore = process.exitCode;
    const run = async (io: CommandIO): Promise<CommandResult> => {
      io.out('Approved 9-01; loopPosition=BUILD\n');
      process.stdout.write('prompt> ');
      process.stderr.write('[BLOCK] X: y\n');
      return { exitCode: 2, data: { refusal: { at: 'coherence' } } };
    };

    const code = await runJsonCommand('draft approve', run);

    // Read the captures before any assertion output could touch them.
    const out = stdoutCapture;
    const err = stderrCapture;
    const stdoutIsStub = process.stdout.write === stubStdout;
    const stderrIsStub = process.stderr.write === stubStderr;

    expect(code).toBe(2);
    expect(process.exitCode).toBe(exitCodeBefore);
    expect(stdoutIsStub).toBe(true);
    expect(stderrIsStub).toBe(true);

    expect(out.endsWith('\n')).toBe(true);
    const lines = out.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('');
    const env = JSON.parse(lines[0] ?? '') as Record<string, unknown>;
    expect(env.command).toBe('draft approve');
    expect(env.ok).toBe(false);
    expect(env.exitCode).toBe(2);
    expect(env.refusal).toEqual({ at: 'coherence', reason: '[BLOCK] X: y' });

    expect(err).toContain('Approved 9-01; loopPosition=BUILD');
    expect(err).toContain('prompt> ');
    expect(err).toContain('[BLOCK] X: y');
  });

  it('372-01/AC-5: restores stdout and stderr when the run throws', async () => {
    const boom = new Error('boom');
    const run = async (): Promise<CommandResult> => {
      throw boom;
    };
    await expect(runJsonCommand('draft approve', run)).rejects.toBe(boom);
    const stdoutIsStub = process.stdout.write === stubStdout;
    const stderrIsStub = process.stderr.write === stubStderr;
    expect(stdoutIsStub).toBe(true);
    expect(stderrIsStub).toBe(true);
    expect(stdoutCapture).toBe('');
  });

  it('captures io.err text once and trims a service reason', async () => {
    const run = async (io: CommandIO): Promise<CommandResult> => {
      io.err('E-once\n');
      return { exitCode: 1, data: { refusal: { at: 'gates', reason: 'gate said no\n' } } };
    };
    const code = await runJsonCommand('settle run', run);
    expect(code).toBe(1);
    expect(stderrCapture.split('E-once').length - 1).toBe(1);
    const env = JSON.parse(stdoutCapture.trimEnd()) as { refusal: { at: string; reason: string } };
    expect(env.refusal).toEqual({ at: 'gates', reason: 'gate said no' });

    const run2 = async (io: CommandIO): Promise<CommandResult> => {
      io.err('E-only\n');
      return { exitCode: 1 };
    };
    stdoutCapture = '';
    await runJsonCommand('settle run', run2);
    const env2 = JSON.parse(stdoutCapture.trimEnd()) as { refusal: { at: string; reason: string } };
    expect(env2.refusal).toEqual({ at: 'unclassified', reason: 'E-only' });
  });
});
