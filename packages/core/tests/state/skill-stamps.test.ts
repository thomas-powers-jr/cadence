import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  listSkillStampEntries,
  mergeSkillStamps,
  parseSkillStampEntry,
  planSkillStampDeletions,
  pruneSkillStamps,
  readSkillStamps,
  readSliceStamps,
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
  it('writes a uniquely named entry under local/skill-stamps/ and reads it back', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'superpowers:brainstorming', '2026-12-01T10:00:00.000Z', 100);
    expect(skillStampsDir(dir)).toBe(join(dir, 'local', 'skill-stamps'));
    const hex = createHash('sha256').update('superpowers:brainstorming', 'utf8').digest('hex').slice(0, 32);
    expect(skillStampFileName('superpowers:brainstorming', 'u1')).toBe(`${hex}.u1.json`);
    const files = await readdir(skillStampsDir(dir));
    expect(files).toHaveLength(1);
    expect(files[0]?.startsWith(`${hex}.`)).toBe(true);
    const onDisk = JSON.parse(await readFile(join(skillStampsDir(dir), files[0] as string), 'utf8')) as unknown;
    // Phase 364: every new entry carries `slice` (`"none"` when none is given).
    expect(onDisk).toStrictEqual({ skill: 'superpowers:brainstorming', at: '2026-12-01T10:00:00.000Z', slice: 'none' });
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

  it("an unreadable entry does not hide the skill's new stamp", async () => {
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

  it('363-01/AC-3: a later write of an older time never replaces a newer stamp', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'phase-build', '2026-12-01T10:00:02.000Z', 100);
    await writeSkillStamp(dir, 'phase-build', '2026-12-01T10:00:01.000Z', 100);
    expect(await readSkillStamps(dir, undefined, { err: () => {} })).toStrictEqual({
      'phase-build': '2026-12-01T10:00:02.000Z',
    });
  });

  it('363-01/AC-3: pruning never deletes a stamp written after its listing', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'a', '2026-12-01T08:00:00.000Z', 100);
    await writeSkillStamp(dir, 'b', '2026-12-01T09:00:00.000Z', 100);
    const staleListing = await listSkillStampEntries(dir);
    // 'a' is refreshed after the listing was taken ...
    await writeSkillStamp(dir, 'a', '2026-12-01T11:00:00.000Z', 100);
    // ... then a pruner acting on the stale listing evicts down to one skill.
    await pruneSkillStamps(dir, staleListing, 1, 'b');
    expect((await readSkillStamps(dir, undefined, { err: () => {} }))['a']).toBe('2026-12-01T11:00:00.000Z');
  });

  it('363-01/AC-8: an entry that cannot be read (not just gone) is reported', async () => {
    const dir = await stateDir();
    await mkdir(join(skillStampsDir(dir), 'not-a-file.json'), { recursive: true });
    const errs: string[] = [];
    await readSkillStamps(dir, undefined, { err: (l) => errs.push(l) });
    expect(errs.join('')).toContain('1 unreadable stamp file(s)');
  });

  it('363-01/AC-3: a stamp replaced and pruned mid-read is still found (the read re-lists)', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'phase-build', '2026-12-01T10:00:00.000Z', 100);
    let fired = false;
    const stamps = await readSkillStamps(dir, undefined, { err: () => {} }, {
      afterList: async () => {
        if (fired) return;
        fired = true;
        // A concurrent hook writes a newer entry and prunes the one just listed.
        await writeSkillStamp(dir, 'phase-build', '2026-12-01T11:00:00.000Z', 100);
      },
    });
    expect(fired).toBe(true);
    expect(stamps).toStrictEqual({ 'phase-build': '2026-12-01T11:00:00.000Z' });
  });

  it('363-01/AC-1: a long skill name still gets a stamp (fixed-size file name)', async () => {
    const dir = await stateDir();
    const longName = `plugin:${'x'.repeat(200)}`;
    await writeSkillStamp(dir, longName, '2026-12-01T10:00:00.000Z', 100);
    expect(await readSkillStamps(dir, undefined, { err: () => {} })).toStrictEqual({
      [longName]: '2026-12-01T10:00:00.000Z',
    });
  });

  it('363-01/AC-8: a stamps directory that cannot be listed is reported, not read as empty', async () => {
    const dir = await stateDir();
    await mkdir(join(dir, 'local'), { recursive: true });
    await writeFile(skillStampsDir(dir), 'a file where the directory should be');
    const errs: string[] = [];
    const stamps = await readSkillStamps(dir, { 'phase-build': '2026-12-01T10:00:00.000Z' }, { err: (l) => errs.push(l) });
    expect(stamps).toStrictEqual({ 'phase-build': '2026-12-01T10:00:00.000Z' });
    expect(errs.join('')).toContain('skill-audit: cannot list .cadence/local/skill-stamps/');
  });
});


describe('stamp entries carry a slice (364-01)', () => {
  it('364-01/AC-9: a pre-364 stamp entry parses and has no slice', () => {
    const parsed = parseSkillStampEntry('{ "skill": "tdd", "at": "2026-12-01T10:00:00.000Z" }');
    expect(parsed).toStrictEqual({ ok: true, skill: 'tdd', at: '2026-12-01T10:00:00.000Z' });
  });

  it('364-01/AC-9: an entry with a string slice keeps it; a non-string slice is unreadable', () => {
    expect(parseSkillStampEntry('{ "skill": "tdd", "at": "2026-12-01T10:00:00.000Z", "slice": "K1" }')).toStrictEqual({
      ok: true,
      skill: 'tdd',
      at: '2026-12-01T10:00:00.000Z',
      slice: 'K1',
    });
    expect(parseSkillStampEntry('{ "skill": "tdd", "at": "2026-12-01T10:00:00.000Z", "slice": 7 }').ok).toBe(false);
  });

  it('364-01/AC-8: pruning keeps each open slice\'s entry, whichever skill is written', () => {
    const listing = [
      { file: 'a', skill: 'tdd', at: '2026-12-01T10:00:00.000Z', slice: 'K0' },
      { file: 'b', skill: 'tdd', at: '2026-12-01T09:30:00.000Z', slice: 'K1' },
      { file: 'c', skill: 'tdd', at: '2026-12-01T09:00:00.000Z', slice: 'K1' },
      { file: 'd', skill: 'tdd', at: '2026-12-01T08:00:00.000Z', slice: 'K2' },
      { file: 'e', skill: 'brainstorming', at: '2026-12-01T09:40:00.000Z', slice: 'K1' },
    ];
    expect(planSkillStampDeletions(listing, 100, 'brainstorming', ['K1', 'K2'])).toStrictEqual(['c']);
  });

  it('364-01/AC-8: without keep-keys only the newest entry per skill survives (phase 363 rule)', () => {
    const listing = [
      { file: 'a', skill: 'tdd', at: '2026-12-01T10:00:00.000Z', slice: 'K0' },
      { file: 'b', skill: 'tdd', at: '2026-12-01T09:30:00.000Z', slice: 'K1' },
    ];
    expect(planSkillStampDeletions(listing, 100, 'tdd')).toStrictEqual(['b']);
  });

  it('364-01/AC-4: an omitted slice is written as "none"', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'tdd', '2026-12-01T10:00:00.000Z', 100);
    const entries = await listSkillStampEntries(dir);
    expect(entries.map((e) => [e.skill, e.at, e.slice])).toStrictEqual([['tdd', '2026-12-01T10:00:00.000Z', 'none']]);
  });

  it('364-01/AC-8: keep-keys reach the pruner, so an older entry of an open slice survives later writes', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'tdd', '2026-12-01T09:30:00.000Z', 100, 'K1', ['K1']);
    await writeSkillStamp(dir, 'tdd', '2026-12-01T10:00:00.000Z', 100, 'none', ['K1']);
    await writeSkillStamp(dir, 'tdd', '2026-12-01T10:30:00.000Z', 100, 'none', ['K1']);
    const after = await listSkillStampEntries(dir);
    expect(after.map((e) => [e.at, e.slice]).sort()).toStrictEqual([
      ['2026-12-01T09:30:00.000Z', 'K1'],
      ['2026-12-01T10:30:00.000Z', 'none'],
    ]);
  });
});

// Phase 365 (365-01, T1): the 100-skill cap never evicts a skill that holds a
// stamp in an open slice (rec-20261203-005, Codex finding 362-5).
describe('stamp cap and open slices (365-01)', () => {
  const ent = (file: string, skill: string, at: string, slice: string) => ({ file, skill, at, slice });

  it('365-01/AC-1: an open slice\'s skill survives the cap; the oldest other skill is evicted', () => {
    const listing = [
      ent('x', 'tdd', '2026-12-01T09:00:00.000Z', 'K1'),
      ent('y', 'lint', '2026-12-01T10:00:00.000Z', 'none'),
      ent('z', 'docs', '2026-12-01T11:00:00.000Z', 'none'),
    ];
    expect(planSkillStampDeletions(listing, 2, 'docs', ['K1'])).toStrictEqual(['y']);
  });

  it('365-01/AC-2: a skill invoked in a slice keeps its stamp after 100 other skills', async () => {
    const dir = await stateDir();
    await writeSkillStamp(dir, 'tdd', '2026-12-01T09:00:00.000Z', 100, 'K1', ['K1']);
    const start = Date.parse('2026-12-01T10:00:00.000Z');
    const names: string[] = [];
    for (let i = 0; i < 100; i += 1) {
      const name = `s${String(i).padStart(3, '0')}`;
      names.push(name);
      await writeSkillStamp(dir, name, new Date(start + i * 60_000).toISOString(), 100, 'none', ['K1']);
    }
    const stamps = await readSliceStamps(dir, undefined, { err: () => {} }, 'K1');
    expect(stamps.inSlice).toStrictEqual(['tdd']);
    expect(Object.keys(stamps.times).sort()).toStrictEqual([...names.slice(1), 'tdd']);
  });

  it('365-01/AC-3: with no open keys the cap evicts as in phase 363', () => {
    const listing = [
      ent('x', 'tdd', '2026-12-01T09:00:00.000Z', 'K1'),
      ent('y', 'lint', '2026-12-01T10:00:00.000Z', 'none'),
      ent('z', 'docs', '2026-12-01T11:00:00.000Z', 'none'),
    ];
    expect(planSkillStampDeletions(listing, 2, 'docs', [])).toStrictEqual(['x']);
  });

  it('365-01/AC-4: a closed slice\'s skill is not exempt', () => {
    const listing = [
      ent('x', 'tdd', '2026-12-01T09:00:00.000Z', 'K1'),
      ent('y', 'lint', '2026-12-01T10:00:00.000Z', 'none'),
      ent('z', 'docs', '2026-12-01T11:00:00.000Z', 'none'),
    ];
    expect(planSkillStampDeletions(listing, 2, 'docs', ['K2'])).toStrictEqual(['x']);
  });

  it('365-01/AC-5: the cap stops when only exempt skills and the written skill are left', () => {
    const listing = [
      ent('x', 'tdd', '2026-12-01T09:00:00.000Z', 'K1'),
      ent('y', 'lint', '2026-12-01T10:00:00.000Z', 'K1'),
      ent('z', 'docs', '2026-12-01T11:00:00.000Z', 'none'),
    ];
    expect(planSkillStampDeletions(listing, 1, 'docs', ['K1'])).toStrictEqual([]);
  });

  it('365-01/AC-6: the written skill is counted once when it is itself exempt', () => {
    const listing = [
      ent('x', 'docs', '2026-12-01T09:00:00.000Z', 'K1'),
      ent('y', 'lint', '2026-12-01T10:00:00.000Z', 'none'),
      ent('z', 'tdd', '2026-12-01T11:00:00.000Z', 'none'),
    ];
    expect(planSkillStampDeletions(listing, 2, 'docs', ['K1'])).toStrictEqual(['y']);
  });

  it('365-01/AC-7: nothing is evicted when the written skill is not in the listing', () => {
    const listing = [
      ent('x', 'tdd', '2026-12-01T09:00:00.000Z', 'none'),
      ent('y', 'lint', '2026-12-01T10:00:00.000Z', 'none'),
    ];
    expect(planSkillStampDeletions(listing, 1, 'docs', [])).toStrictEqual([]);
  });
});
