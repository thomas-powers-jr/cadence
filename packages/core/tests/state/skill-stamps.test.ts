import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  mergeSkillStamps,
  readSkillStamps,
  skillStampsPath,
  writeSkillStamp,
} from '../../src/state/skill-stamps.js';

// Phase 363 (363-01, T1): skill-invocation stamps live in their own
// per-machine file, outside the compare-and-swap-guarded state.json.

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop() as string, { recursive: true, force: true });
});

async function stateDir(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'cadence-363-'));
  dirs.push(d);
  return d;
}

describe('skill stamps file (363-01)', () => {
  it('writes a stamp under local/ in the state directory and reads it back', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'phase-build', '2026-12-01T10:00:00.000Z', 100);
    expect(skillStampsPath(dir)).toBe(join(dir, 'local', 'skill-stamps.json'));
    const onDisk = JSON.parse(await readFile(skillStampsPath(dir), 'utf8')) as unknown;
    expect(onDisk).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
    const errs: string[] = [];
    expect(await readSkillStamps(dir, undefined, { err: (l) => errs.push(l) })).toStrictEqual({
      'phase-build': '2026-12-01T10:00:00.000Z',
    });
    expect(errs).toStrictEqual([]);
  });

  it('reads a missing file as no stamps, silently', async () => {
    const errs: string[] = [];
    expect(await readSkillStamps(await stateDir(), undefined, { err: (l) => errs.push(l) })).toStrictEqual({});
    expect(errs).toStrictEqual([]);
  });

  it('363-01/AC-7: the merge keeps the later stamp', () => {
    expect(
      mergeSkillStamps({ 'phase-build': '2026-12-01T11:00:00.000Z' }, { 'phase-build': '2026-12-01T10:00:00.000Z' }),
    ).toStrictEqual({ 'phase-build': '2026-12-01T11:00:00.000Z' });
    expect(
      mergeSkillStamps({ 'phase-build': '2026-12-01T09:00:00.000Z' }, { 'phase-build': '2026-12-01T10:00:00.000Z' }),
    ).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
  });

  it('363-01/AC-8: an unreadable stamps file reads as no file, loudly', async () => {
    const dir = await stateDir();
    await mkdir(join(dir, 'local'), { recursive: true });
    await writeFile(skillStampsPath(dir), 'not json');
    const errs: string[] = [];
    const stamps = await readSkillStamps(
      dir,
      { 'phase-build': '2026-12-01T10:00:00.000Z' },
      { err: (l) => errs.push(l) },
    );
    expect(stamps).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
    expect(errs.join('')).toContain('skill-audit: .cadence/local/skill-stamps.json is unreadable');
  });

  it('363-01/AC-8: a file that is not an object of strings is unreadable too', async () => {
    const dir = await stateDir();
    await mkdir(join(dir, 'local'), { recursive: true });
    await writeFile(skillStampsPath(dir), JSON.stringify({ 'phase-build': 42 }));
    const errs: string[] = [];
    expect(await readSkillStamps(dir, undefined, { err: (l) => errs.push(l) })).toStrictEqual({});
    expect(errs.join('')).toContain('is unreadable');
  });

  it('a write over an unreadable file replaces it', async () => {
    const dir = await stateDir();
    await mkdir(join(dir, 'local'), { recursive: true });
    await writeFile(skillStampsPath(dir), 'not json');
    expect(await writeSkillStamp(dir, 'phase-build', '2026-12-01T10:00:00.000Z', 100)).toStrictEqual({
      replacedUnreadable: true,
    });
    expect(await writeSkillStamp(dir, 'tdd', '2026-12-01T10:05:00.000Z', 100)).toStrictEqual({
      replacedUnreadable: false,
    });
    expect(JSON.parse(await readFile(skillStampsPath(dir), 'utf8'))).toStrictEqual({
      'phase-build': '2026-12-01T10:00:00.000Z',
      tdd: '2026-12-01T10:05:00.000Z',
    });
  });
});
