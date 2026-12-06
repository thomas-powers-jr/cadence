import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicWriteText } from './atomic-write.js';

/**
 * Phase 363 (363-01, T1): skill-invocation stamps (skill name, as the host
 * reported it → ISO time of its latest invocation) live outside `state.json`,
 * per machine, in `<stateDir>/local/skill-stamps/` (gitignored with the rest of
 * `.cadence/local/`). Phase 362 kept them in `state.json` and stamped a repeat
 * invocation by rewriting the whole state without the revision
 * compare-and-swap, which could lose a structural commit, let a stale commit
 * erase a stamp, and leave settle auditing a stale copy (Codex findings
 * 362-1/3/4).
 *
 * Append-only entries (as built, after two settle-time Codex code reviews): every
 * invocation writes a NEW, uniquely named file `<hex(skill)>.<random>.json`
 * holding `{ skill, at }`, and no file is ever overwritten. A reader takes the
 * newest parseable time per skill, so concurrent hooks cannot lose each
 * other's stamps and a late write of an older time cannot hide a newer one.
 * Pruning deletes only files that were in its own listing and were already
 * superseded (an older entry of the same skill, or every listed entry of a
 * skill evicted past the cap), so a stamp written after that listing is never
 * deleted. The hex prefix is the skill name's UTF-8 bytes, safe on
 * case-insensitive file systems and for names such as
 * `superpowers:brainstorming`. (As built: the prefix is a fixed-size hash of
 * the name, see `skillStampFileName`.)
 *
 * Pure: `applySkillInvokeAt`, `mergeSkillStamps`, `parseSkillStampEntry`,
 * `skillStampFileName`. Impure, best-effort: `readSkillStamps` (never throws),
 * `writeSkillStamp` (throws only on an I/O failure, which the hook catches).
 */

/** The stamps directory under the directory that holds `state.json`. */
export function skillStampsDir(stateDir: string): string {
  return join(stateDir, 'local', 'skill-stamps');
}

/** Phase 364: the `slice` written on an entry when no keyed draft is active. */
export const NO_SLICE = 'none';

/** The directory as operators see it, used in notices. */
const STAMPS_DISPLAY_DIR = '.cadence/local/skill-stamps/';

/**
 * Pure: a stamp entry's file name, `<prefix>.<unique>.json`. The prefix is the
 * first 32 hex characters of the skill name's SHA-256, a fixed size whatever
 * the name's length (a hex-encoded name of 107 characters or more would pass
 * the 255-byte file-name limit; Codex settle-time review). It only groups a
 * skill's entries on disk: readers take the skill from each entry's content.
 */
export function skillStampFileName(skill: string, unique: string = randomUUID()): string {
  return `${createHash('sha256').update(skill, 'utf8').digest('hex').slice(0, 32)}.${unique}.json`;
}

/**
 * Pure stamp update (phase 362, moved here in 363). Sets `skill`'s stamp to
 * `at` (an existing key keeps its position, so key order is first-stamp
 * order, except that JavaScript lists integer-like names such as `42` first)
 * and, past `cap`, drops the key with the smallest `Date.parse` value,
 * unparseable stamps first, never the skill just stamped.
 */
export function applySkillInvokeAt(
  lastInvokedAt: Readonly<Record<string, string>>,
  skill: string,
  at: string,
  cap: number,
): Record<string, string> {
  const next: Record<string, string> = { ...lastInvokedAt, [skill]: at };
  while (Object.keys(next).length > cap) {
    const victim = oldestStampName(next, (name) => name === skill);
    if (victim === undefined) break;
    delete next[victim];
  }
  return next;
}

/**
 * The name whose stamp ranks oldest (smallest `Date.parse` value, unparseable
 * stamps first; the first such name on a tie), skipping names `skip` accepts.
 * Shared by `applySkillInvokeAt` and phase 365's cap in
 * `planSkillStampDeletions`.
 */
function oldestStampName(
  stamps: Readonly<Record<string, string>>,
  skip: (name: string) => boolean,
): string | undefined {
  let victim: string | undefined;
  let victimMs = Infinity;
  for (const [name, stamp] of Object.entries(stamps)) {
    if (skip(name)) continue;
    const ms = Date.parse(stamp);
    const rank = Number.isFinite(ms) ? ms : -Infinity;
    if (victim === undefined || rank < victimMs) {
      victim = name;
      victimMs = rank;
    }
  }
  return victim;
}

/**
 * Pure: the file's stamps merged with v1.77.0's `state.skillAudit.lastInvokedAt`
 * (legacy, still read, never written). Per name, the later parseable time
 * wins; a parseable time beats an unparseable one; with neither parseable the
 * file's value is kept.
 */
export function mergeSkillStamps(
  file: Readonly<Record<string, string>>,
  legacy: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  const merged: Record<string, string> = { ...(legacy ?? {}) };
  for (const [name, stamp] of Object.entries(file)) {
    const prev = merged[name];
    if (prev === undefined) {
      merged[name] = stamp;
      continue;
    }
    const fileMs = Date.parse(stamp);
    const prevMs = Date.parse(prev);
    if (!Number.isFinite(prevMs) || (Number.isFinite(fileMs) && fileMs >= prevMs)) merged[name] = stamp;
  }
  return merged;
}

export type ParseSkillStampEntryResult =
  | { ok: true; skill: string; at: string; slice?: string }
  | { ok: false; reason: string };

/**
 * Pure: one stamp file's text as `{ skill, at }` plus its `slice` when present
 * (phase 364), or why it is unreadable. A `slice` that is not a string makes
 * the entry unreadable.
 */
export function parseSkillStampEntry(text: string): ParseSkillStampEntryResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not valid JSON' };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not a JSON object' };
  const { skill, at, slice } = raw as { skill?: unknown; at?: unknown; slice?: unknown };
  if (typeof skill !== 'string' || skill.length === 0) return { ok: false, reason: 'no string "skill"' };
  if (typeof at !== 'string') return { ok: false, reason: 'no string "at"' };
  if (slice === undefined) return { ok: true, skill, at };
  if (typeof slice !== 'string') return { ok: false, reason: 'non-string "slice"' };
  return { ok: true, skill, at, slice };
}

export interface SkillStampsIO {
  err(line: string): void;
}

/** One listed stamp entry. */
export interface SkillStampEntry {
  file: string;
  skill: string;
  at: string;
  /** Phase 364: the slice key the hook wrote, `"none"` outside a keyed slice; absent on a pre-364 entry. */
  slice?: string;
}

/**
 * Best-effort listing of the stamps directory: every readable entry, and the
 * names of entries that exist but cannot be read or parsed. A missing
 * directory, or an entry removed between the listing and its read (another
 * writer's pruning), is no entry and not unreadable. Never throws.
 */
async function listEntries(
  stateDir: string,
  afterList?: () => Promise<void>,
): Promise<{ entries: SkillStampEntry[]; unreadable: string[]; vanished: boolean; listError?: string }> {
  const dir = skillStampsDir(stateDir);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (err) {
    // A missing directory is no stamps; any other listing failure is reported.
    const code = (err as NodeJS.ErrnoException).code;
    return { entries: [], unreadable: [], vanished: false, ...(code === 'ENOENT' ? {} : { listError: code ?? String(err) }) };
  }
  if (afterList) await afterList();
  const entries: SkillStampEntry[] = [];
  const unreadable: string[] = [];
  let vanished = false;
  for (const file of names.filter((n) => n.endsWith('.json')).sort()) {
    let text: string;
    try {
      text = await readFile(join(dir, file), 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') unreadable.push(file);
      else vanished = true;
      continue;
    }
    const parsed = parseSkillStampEntry(text);
    if (parsed.ok) {
      entries.push({
        file,
        skill: parsed.skill,
        at: parsed.at,
        ...(parsed.slice !== undefined ? { slice: parsed.slice } : {}),
      });
    }
    else unreadable.push(file);
  }
  return { entries, unreadable, vanished };
}

/** How many listings a read makes at most when entries vanish mid-read. */
const READ_ATTEMPTS = 5;

/** Test seam: runs once after the read's first directory listing. */
export interface ReadSkillStampsSeams {
  afterList?: () => Promise<void>;
}

/** Best-effort: the readable entries in the stamps directory (for pruning). */
export async function listSkillStampEntries(stateDir: string): Promise<SkillStampEntry[]> {
  return (await listEntries(stateDir)).entries;
}

/** Pure: the newest parseable time per skill (an unparseable time only when a skill has nothing better). */
function newestPerSkill(entries: readonly SkillStampEntry[]): Record<string, string> {
  let out: Record<string, string> = {};
  for (const e of entries) out = mergeSkillStamps({ [e.skill]: e.at }, out);
  return out;
}

/**
 * Phase 364: what the audit reads from one listing of the stamps directory.
 * `times`: the newest time per skill over every entry, merged with the legacy
 * state stamps (phase 363's read). `unkeyedTimes`: the same over entries with
 * no `slice` field (written by a pre-364 hook) plus the legacy stamps.
 * `inSlice`: the skills with an entry whose `slice` equals the key asked for,
 * in listing order (empty when no key is asked for).
 */
export interface SliceStamps {
  times: Record<string, string>;
  unkeyedTimes: Record<string, string>;
  inSlice: string[];
}

/** Phase 364: a plain stamps record as a view that never counts by key. */
export function toSliceStamps(stamps: Readonly<Record<string, string>>): SliceStamps {
  return { times: { ...stamps }, unkeyedTimes: { ...stamps }, inSlice: [] };
}

/**
 * Best-effort read of the stamps for an audit, from one listing: see
 * {@link SliceStamps}. A missing directory is no stamps, silently; entries that
 * exist but cannot be read or parsed are skipped with one stderr line naming
 * them; when an entry vanishes mid-read (a concurrent prune) the directory is
 * listed again, up to `READ_ATTEMPTS` listings. Never throws.
 */
export async function readSliceStamps(
  stateDir: string,
  legacy: Readonly<Record<string, string>> | undefined,
  io: SkillStampsIO,
  sliceKey?: string,
  seams: ReadSkillStampsSeams = {},
): Promise<SliceStamps> {
  try {
    // An entry that vanishes between the listing and its read was pruned by a
    // concurrent hook, which prunes only after writing its newer entry; a
    // fresh listing therefore sees that entry. Re-list a bounded number of
    // times (Codex settle-time review), then use the last listing.
    let listed = await listEntries(stateDir, seams.afterList);
    for (let attempt = 1; listed.vanished && attempt < READ_ATTEMPTS; attempt++) {
      listed = await listEntries(stateDir);
    }
    const { entries, unreadable } = listed;
    if (listed.listError !== undefined) {
      io.err(
        `skill-audit: cannot list ${STAMPS_DISPLAY_DIR} (${listed.listError}); counting only the stamps in state.json\n`,
      );
    }
    if (unreadable.length > 0) {
      io.err(
        `skill-audit: ${unreadable.length} unreadable stamp file(s) in ${STAMPS_DISPLAY_DIR} skipped (${unreadable.join(', ')}); counting the rest and the stamps in state.json\n`,
      );
    }
    const inSlice =
      sliceKey === undefined ? [] : [...new Set(entries.filter((e) => e.slice === sliceKey).map((e) => e.skill))];
    return {
      times: mergeSkillStamps(newestPerSkill(entries), legacy),
      unkeyedTimes: mergeSkillStamps(newestPerSkill(entries.filter((e) => e.slice === undefined)), legacy),
      inSlice,
    };
  } catch {
    return toSliceStamps(mergeSkillStamps({}, legacy));
  }
}

/**
 * Best-effort read of the stamps' times (phase 363): the newest entry per
 * skill, merged with the legacy state stamps. Phase 364: `readSliceStamps`'s
 * `times`. Never throws.
 */
export async function readSkillStamps(
  stateDir: string,
  legacy: Readonly<Record<string, string>> | undefined,
  io: SkillStampsIO,
  seams: ReadSkillStampsSeams = {},
): Promise<Record<string, string>> {
  return (await readSliceStamps(stateDir, legacy, io, undefined, seams)).times;
}

/** Pure: per skill, the file of its newest entry in `entries` (by `newestPerSkill`'s rule; a tie goes to the later-listed entry). */
function newestFilePerSkill(entries: readonly SkillStampEntry[]): Map<string, string> {
  const newest = newestPerSkill(entries);
  const files = new Map<string, string>();
  for (const e of entries) {
    if (!files.has(e.skill) || e.at === newest[e.skill]) files.set(e.skill, e.file);
  }
  return files;
}

/**
 * Pure: which files in `listing` pruning may delete. Only listed files are ever
 * named, so an entry written after the listing survives. Kept, per skill: its
 * newest listed entry and (phase 364) its newest listed entry for each key in
 * `keepKeys` (the slice keys currently in `openDrafts`), so a slice's entry is
 * not deleted for being older than another slice's. Every other listed entry
 * is deleted, and, past `cap` skills, every listed entry of the skills the cap
 * evicts: oldest newest-stamp first (unparseable first), never `keepSkill` and
 * (phase 365) never a skill with any listed entry (not only its newest)
 * whose `slice` is in `keepKeys`, until at most `cap` skills remain or no
 * other candidate is left. So the store exceeds `cap` only by skills open
 * slices hold, plus `keepSkill`. When `keepSkill` has no listed entry (its write vanished, or the
 * listing came back empty) nothing is evicted.
 */
export function planSkillStampDeletions(
  listing: readonly SkillStampEntry[],
  cap: number,
  keepSkill: string,
  keepKeys: readonly string[] = [],
): string[] {
  const newest = newestPerSkill(listing);
  const keepFiles = new Set(newestFilePerSkill(listing).values());
  for (const key of new Set(keepKeys)) {
    for (const file of newestFilePerSkill(listing.filter((e) => e.slice === key)).values()) keepFiles.add(file);
  }
  const survivors: Record<string, string> = { ...newest };
  if (Object.keys(survivors).length > cap && newest[keepSkill] !== undefined) {
    const open = new Set(keepKeys);
    const exempt = new Set(listing.filter((e) => e.slice !== undefined && open.has(e.slice)).map((e) => e.skill));
    exempt.add(keepSkill);
    while (Object.keys(survivors).length > cap) {
      const victim = oldestStampName(survivors, (name) => exempt.has(name));
      if (victim === undefined) break;
      delete survivors[victim];
    }
  }
  return listing.filter((e) => !(e.skill in survivors) || !keepFiles.has(e.file)).map((e) => e.file);
}

/** Best-effort: deletes the files `planSkillStampDeletions` names for `listing`. Never throws. */
export async function pruneSkillStamps(
  stateDir: string,
  listing: readonly SkillStampEntry[],
  cap: number,
  keepSkill: string,
  keepKeys: readonly string[] = [],
): Promise<void> {
  for (const file of planSkillStampDeletions(listing, cap, keepSkill, keepKeys)) {
    try {
      await rm(join(skillStampsDir(stateDir), file), { force: true });
    } catch {
      // Best-effort.
    }
  }
}

/**
 * Best-effort stamp write for the skill-invoke hook: writes a NEW uniquely
 * named entry atomically (never overwriting one), creating the directory, then
 * prunes from a fresh listing. Phase 364: the entry always carries `slice`
 * (the active slice's key, `"none"` when omitted, never absent), and pruning
 * keeps each skill's newest entry for every key in `keepKeys`. When
 * `keepKeys` is a function it is called after the listing (so the hook can
 * re-read the open slices: a keyed entry in the listing was written by a hook
 * that had already read its key from the state, so a read taken after the
 * listing includes that key unless the slice has since closed); if it throws,
 * nothing is pruned. Throws only on an I/O failure of the entry's own write,
 * which the hook catches and logs.
 */
export async function writeSkillStamp(
  stateDir: string,
  skill: string,
  at: string,
  cap: number,
  slice: string = NO_SLICE,
  keepKeys: readonly string[] | (() => Promise<readonly string[]>) = [],
): Promise<void> {
  const dir = skillStampsDir(stateDir);
  await mkdir(dir, { recursive: true });
  await atomicWriteText(join(dir, skillStampFileName(skill)), `${JSON.stringify({ skill, at, slice }, null, 2)}\n`);
  const listing = await listSkillStampEntries(stateDir);
  let keys: readonly string[];
  try {
    keys = typeof keepKeys === 'function' ? await keepKeys() : keepKeys;
  } catch {
    return; // Unknown open slices: prune nothing rather than guess.
  }
  await pruneSkillStamps(stateDir, listing, cap, skill, keys);
}
