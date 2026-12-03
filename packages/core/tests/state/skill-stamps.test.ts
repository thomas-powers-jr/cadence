import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  mergeSkillStamps,
  readSkillStamps,
  skillStampFileName,
  skillStampsDir,
  writeSkillStamp,
} from '../../src/state/skill-stamps.js';

// Phase 363 (363-01, T1): skill-invocation stamps live outside the
// compare-and-swap-guarded state.json, one file per skill in
// `.cadence/local/skill-stamps/`, so concurrent hooks cannot overwrite each
// other (the settle-time Codex code review's HIGH finding).

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop() as string, { recursive: true, force: true });
});

async function stateDir(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'cadence-363-'));
  dirs.push(d);
  return d;
}

describe('skill stamps directory (363-01)', () => {
  it('writes one file per skill under local/skill-stamps/ and reads it back', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'superpowers:brainstorming', '2026-12-01T10:00:00.000Z', 100);
    expect(skillStampsDir(dir)).toBe(join(dir, 'local', 'skill-stamps'));
    expect(skillStampFileName('superpowers:brainstorming')).toMatch(/^[0-9a-f]+\.json$/);
    const onDisk = JSON.parse(
      await readFile(join(skillStampsDir(dir), skillStampFileName('superpowers:brainstorming')), 'utf8'),
    ) as unknown;
    expect(onDisk).toStrictEqual({ skill: 'superpowers:brainstorming', at: '2026-12-01T10:00:00.000Z' });
    const errs: string[] = [];
    expect(await readSkillStamps(dir, undefined, { err: (l) => errs.push(l) })).toStrictEqual({
      'superpowers:brainstorming': '2026-12-01T10:00:00.000Z',
    });
    expect(errs).toStrictEqual([]);
  });

  it('reads a missing directory as no stamps, silently', async () => {
    const errs: string[] = [];
    expect(await readSkillStamps(await stateDir(), undefined, { err: (l) => errs.push(l) })).toStrictEqual({});
    expect(errs).toStrictEqual([]);
  });

  it('363-01/AC-3: concurrent stamps for different skills are all kept', async () => {
    const dir = await stateDir();
    const skills = Array.from({ length: 20 }, (_, i) => `skill-${i}`);
    await Promise.all(
      skills.map((s, i) => writeSkillStamp(dir, s, `2026-12-01T10:00:${String(i).padStart(2, '0')}.000Z`, 100)),
    );
    const stamps = await readSkillStamps(dir, undefined, { err: () => {} });
    expect(Object.keys(stamps).sort()).toStrictEqual([...skills].sort());
  });

  it('363-01/AC-7: the merge keeps the later stamp', () => {
    expect(
      mergeSkillStamps({ 'phase-build': '2026-12-01T11:00:00.000Z' }, { 'phase-build': '2026-12-01T10:00:00.000Z' }),
    ).toStrictEqual({ 'phase-build': '2026-12-01T11:00:00.000Z' });
    expect(
      mergeSkillStamps({ 'phase-build': '2026-12-01T09:00:00.000Z' }, { 'phase-build': '2026-12-01T10:00:00.000Z' }),
    ).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
  });

  it('363-01/AC-8: an unreadable stamp file is skipped, loudly', async () => {
    const dir = await stateDir();
    await mkdir(skillStampsDir(dir), { recursive: true });
    await writeFile(join(skillStampsDir(dir), skillStampFileName('tdd')), 'not json');
    const errs: string[] = [];
    const stamps = await readSkillStamps(
      dir,
      { 'phase-build': '2026-12-01T10:00:00.000Z' },
      { err: (l) => errs.push(l) },
    );
    expect(stamps).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
    expect(errs.join('')).toContain('skill-audit: 1 unreadable stamp file(s) in .cadence/local/skill-stamps/ skipped');
  });

  it("a write replaces the skill's own unreadable file", async () => {
    const dir = await stateDir();
    await mkdir(skillStampsDir(dir), { recursive: true });
    await writeFile(join(skillStampsDir(dir), skillStampFileName('phase-build')), 'not json');
    await writeSkillStamp(dir, 'phase-build', '2026-12-01T10:00:00.000Z', 100);
    expect(await readSkillStamps(dir, undefined, { err: () => {} })).toStrictEqual({
      'phase-build': '2026-12-01T10:00:00.000Z',
    });
  });

  it('past the cap the oldest stamp file is evicted, never the one just written', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'a', '2026-12-01T08:00:00.000Z', 2);
    await writeSkillStamp(dir, 'b', '2026-12-01T09:00:00.000Z', 2);
    await writeSkillStamp(dir, 'c', '2026-12-01T07:00:00.000Z', 2);
    expect((await readdir(skillStampsDir(dir))).length).toBe(2);
    expect(Object.keys(await readSkillStamps(dir, undefined, { err: () => {} })).sort()).toStrictEqual(['b', 'c']);
  });
});
