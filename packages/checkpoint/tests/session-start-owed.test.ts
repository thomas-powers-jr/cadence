import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointStatePath } from '../src/state.js';
import { resetWhileArmedNotice, runSessionStart } from '../src/session-start.js';

/**
 * Phase 368 (rec-20261203-001): a SessionStart reset that walks the machine
 * out of `armed` used to be silent — the handoff the checkpoint was owed
 * simply vanished. It now prints one stderr line and records the sticky
 * `lastResetArmedAt` in the store.
 */

const ARMED_AT = '2026-12-10T10:00:00.000Z';
const at = (hms: string): Date => new Date(`2026-12-10T${hms}.000Z`);

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function newProject(): string {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'checkpoint-session-owed-')));
  roots.push(root);
  const project = join(root, 'project');
  mkdirSync(join(project, '.cadence'), { recursive: true });
  return project;
}

function seedStore(project: string, record: Record<string, unknown>): void {
  mkdirSync(join(project, '.cadence', 'checkpoint'), { recursive: true });
  writeFileSync(checkpointStatePath(project), `${JSON.stringify(record, null, 2)}\n`);
}

function storeJson(project: string): Record<string, unknown> {
  return JSON.parse(readFileSync(checkpointStatePath(project), 'utf8')) as Record<string, unknown>;
}

/** A pre-compaction record in core's on-disk shape (`.cadence/local/precompact/PRECOMPACT-<stamp>.md`). */
function writePrecompactRecord(project: string, generatedAt: string): string {
  const dir = join(project, '.cadence', 'local', 'precompact');
  mkdirSync(dir, { recursive: true });
  const name = `PRECOMPACT-${generatedAt.replace(/[-:]/g, '')}.md`;
  writeFileSync(join(dir, name), `---\ngenerated_at: ${generatedAt}\ntrigger: "auto"\n---\n\n# Pre-compaction record\n`);
  return `.cadence/local/precompact/${name}`;
}

function payload(cwd: string, source: string): string {
  return JSON.stringify({
    session_id: 'session-start-owed-test',
    transcript_path: join(cwd, 'transcript.jsonl'),
    cwd,
    hook_event_name: 'SessionStart',
    source,
  });
}

async function sessionStart(project: string, source: string, now: Date): Promise<{ code: number; stderr: string }> {
  const err: string[] = [];
  const code = await runSessionStart({
    argv: [],
    stdin: [Buffer.from(payload(project, source), 'utf8')],
    stderr: { write: (chunk: string) => err.push(chunk) },
    now: () => now,
  });
  return { code, stderr: err.join('') };
}

function lines(text: string): string[] {
  return text.split(/\r?\n/).filter((line) => line.length > 0);
}

describe('checkpoint session-start: a reset from armed is reported (phase 368)', () => {
  it('368-01/AC-7: a compact reset from armed prints one stderr line and records lastResetArmedAt', async () => {
    const project = newProject();
    seedStore(project, { state: 'armed', since: '2026-12-10T10:01:00.000Z', instructed: true, blocks: 2, armedAt: ARMED_AT });
    const r = await sessionStart(project, 'compact', at('10:03:00'));
    expect(r.code).toBe(0);
    expect(lines(r.stderr)).toHaveLength(1);
    expect(r.stderr).toContain('compact');
    expect(r.stderr).toContain(`no handoff passed the checkpoint gate since it armed at ${ARMED_AT}`);
    expect(r.stderr).not.toContain('PRECOMPACT-');
    expect(storeJson(project)).toEqual({
      state: 'idle',
      since: '2026-12-10T10:03:00.000Z',
      lastResetArmedAt: '2026-12-10T10:03:00.000Z',
    });
  });

  it('368-01/AC-7: a written leftover (mid-validation) also counts as a reset from armed', async () => {
    const project = newProject();
    seedStore(project, { state: 'written', since: '2026-12-10T10:02:00.000Z', armedAt: ARMED_AT });
    const r = await sessionStart(project, 'startup', at('10:03:00'));
    expect(lines(r.stderr)).toHaveLength(1);
    expect(r.stderr).toContain(`the startup session reset the checkpoint while it was armed`);
    expect(r.stderr).toContain(`since it armed at ${ARMED_AT}`);
    expect(storeJson(project)['lastResetArmedAt']).toBe('2026-12-10T10:03:00.000Z');
  });

  it('368-01/AC-8: a clear reset from settled prints nothing and records no lastResetArmedAt', async () => {
    const project = newProject();
    seedStore(project, { state: 'settled', since: '2026-12-10T09:00:00.000Z' });
    const r = await sessionStart(project, 'clear', at('10:03:00'));
    expect(r).toEqual({ code: 0, stderr: '' });
    const store = storeJson(project);
    expect(store['state']).toBe('idle');
    expect('lastResetArmedAt' in store).toBe(false);
  });

  it('368-01/AC-8: a clear reset from idle prints nothing and records no lastResetArmedAt', async () => {
    const project = newProject();
    seedStore(project, { state: 'idle', since: '2026-12-10T09:00:00.000Z' });
    const r = await sessionStart(project, 'clear', at('10:03:00'));
    expect(r).toEqual({ code: 0, stderr: '' });
    const store = storeJson(project);
    expect(store['state']).toBe('idle');
    expect('lastResetArmedAt' in store).toBe(false);
  });

  it('368-01/AC-9: the notice names a pre-compaction record written after the arming', async () => {
    const project = newProject();
    seedStore(project, { state: 'armed', since: ARMED_AT, armedAt: ARMED_AT });
    const path = writePrecompactRecord(project, '2026-12-10T10:02:30.000Z');
    expect(path).toBe('.cadence/local/precompact/PRECOMPACT-20261210T100230.000Z.md');
    const r = await sessionStart(project, 'compact', at('10:03:00'));
    expect(lines(r.stderr)).toHaveLength(1);
    expect(r.stderr).toContain('.cadence/local/precompact/PRECOMPACT-20261210T100230.000Z.md');
  });

  it('368-01/AC-9: a pre-compaction record from before the arming is not named', async () => {
    const project = newProject();
    seedStore(project, { state: 'armed', since: ARMED_AT, armedAt: ARMED_AT });
    writePrecompactRecord(project, '2026-12-10T09:59:00.000Z');
    const r = await sessionStart(project, 'compact', at('10:03:00'));
    expect(lines(r.stderr)).toHaveLength(1);
    expect(r.stderr).not.toContain('PRECOMPACT-');
  });

  it('368-01/AC-9: the pure notice names no record without a known arming time (a pre-368 store)', () => {
    const record = { path: '.cadence/local/precompact/PRECOMPACT-20261210T100230.000Z.md', generatedAt: '2026-12-10T10:02:30.000Z' };
    const old = resetWhileArmedNotice('clear', undefined, record);
    expect(old).toContain('the arming time was not recorded');
    expect(old).not.toContain('PRECOMPACT-');
    expect(old).not.toContain('\n');
    expect(resetWhileArmedNotice('compact', ARMED_AT, record)).toContain(record.path);
  });

  it('368-01/AC-11: session-start exits 0 and prints no stdout when .cadence/checkpoint is a file', async () => {
    const project = newProject();
    writeFileSync(join(project, '.cadence', 'checkpoint'), 'not a directory\n');
    const out: string[] = [];
    const err: string[] = [];
    const code = await runSessionStart({
      argv: [],
      stdin: [Buffer.from(payload(project, 'clear'), 'utf8')],
      stderr: { write: (chunk: string) => err.push(chunk) },
      now: () => at('10:03:00'),
    });
    // The handler has no stdout channel at all; the built-bin test below checks the real stream.
    expect(code).toBe(0);
    expect(out).toEqual([]);
    expect(existsSync(join(project, '.cadence', 'checkpoint'))).toBe(true);
    expect(lines(err.join('')).length).toBeLessThanOrEqual(1);
  });

  it('368-01/AC-11: both built handlers exit 0 with empty stdout when .cadence/checkpoint is a file', () => {
    const project = newProject();
    writeFileSync(join(project, '.cadence', 'checkpoint'), 'not a directory\n');
    const env = { ...process.env };
    delete env['CADENCE_HOME'];
    const bin = join(__dirname, '..', 'bin', 'checkpoint.cjs');
    const stopInput = JSON.stringify({
      session_id: 'owed',
      transcript_path: join(project, 't.jsonl'),
      cwd: project,
      hook_event_name: 'Stop',
      stop_hook_active: false,
    });
    for (const [command, input] of [
      ['stop-gate', stopInput],
      ['session-start', payload(project, 'clear')],
    ] as const) {
      const r = spawnSync(process.execPath, [bin, command], { input, env, windowsHide: true });
      expect(r.status, command).toBe(0);
      expect(r.stdout.length, command).toBe(0);
    }
  });
});
