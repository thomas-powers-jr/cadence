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
 * One file per skill (as built, after the settle-time Codex code review): each
 * hook writes only its own skill's file, atomically, with no read-modify-write,
 * so concurrent hooks for different skills cannot overwrite each other's
 * stamps. Two invocations of the same skill at once both write a current time;
 * the later rename wins, which is harmless. The file name is the skill name's
 * UTF-8 bytes in lowercase hex, safe on case-insensitive file systems and for
 * names such as `superpowers:brainstorming`.
 *
 * Pure: `applySkillInvokeAt`, `mergeSkillStamps`, `parseSkillStampEntry`,
 * `skillStampFileName`. Impure, best-effort: `readSkillStamps` (never throws),
 * `writeSkillStamp` (throws only on an I/O failure, which the hook catches).
 */

/** The stamps directory under the directory that holds `state.json`. */
export function skillStampsDir(stateDir: string): string {
  return join(stateDir, 'local', 'skill-stamps');
}

/** The directory as operators see it, used in notices. */
const STAMPS_DISPLAY_DIR = '.cadence/local/skill-stamps/';

/** Pure: a skill's stamp file name, its UTF-8 bytes in lowercase hex plus `.json`. */
export function skillStampFileName(skill: string): string {
  return `${Buffer.from(skill, 'utf8').toString('hex')}.json`;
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
    let victim: string | undefined;
    let victimMs = Infinity;
    for (const [name, stamp] of Object.entries(next)) {
      if (name === skill) continue;
      const ms = Date.parse(stamp);
      const rank = Number.isFinite(ms) ? ms : -Infinity;
      if (victim === undefined || rank < victimMs) {
        victim = name;
        victimMs = rank;
      }
    }
    if (victim === undefined) break;
    delete next[victim];
  }
  return next;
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

export type ParseSkillStampEntryResult = { ok: true; skill: string; at: string } | { ok: false; reason: string };

/** Pure: one stamp file's text as `{ skill, at }`, or why it is unreadable. */
export function parseSkillStampEntry(text: string): ParseSkillStampEntryResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not valid JSON' };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not a JSON object' };
  const { skill, at } = raw as { skill?: unknown; at?: unknown };
  if (typeof skill !== 'string' || skill.length === 0) return { ok: false, reason: 'no string "skill"' };
  if (typeof at !== 'string') return { ok: false, reason: 'no string "at"' };
  return { ok: true, skill, at };
}

export interface SkillStampsIO {
  err(line: string): void;
}

/** Best-effort: every readable entry in the stamps directory, and the names of unreadable ones. */
async function readStampEntries(
  stateDir: string,
): Promise<{ entries: { file: string; skill: string; at: string }[]; unreadable: string[] }> {
  const dir = skillStampsDir(stateDir);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return { entries: [], unreadable: [] };
  }
  const entries: { file: string; skill: string; at: string }[] = [];
  const unreadable: string[] = [];
  for (const file of names.filter((n) => n.endsWith('.json')).sort()) {
    try {
      const parsed = parseSkillStampEntry(await readFile(join(dir, file), 'utf8'));
      if (parsed.ok) entries.push({ file, skill: parsed.skill, at: parsed.at });
      else unreadable.push(file);
    } catch {
      // Removed between readdir and read (an eviction): not unreadable, just gone.
    }
  }
  return { entries, unreadable };
}

/**
 * Best-effort read of the stamps for an audit: every readable entry in the
 * stamps directory, merged with the legacy state stamps. A missing directory
 * is no stamps, silently; unreadable entries are skipped with one stderr line
 * naming them. Never throws.
 */
export async function readSkillStamps(
  stateDir: string,
  legacy: Readonly<Record<string, string>> | undefined,
  io: SkillStampsIO,
): Promise<Record<string, string>> {
  try {
    const { entries, unreadable } = await readStampEntries(stateDir);
    if (unreadable.length > 0) {
      io.err(
        `skill-audit: ${unreadable.length} unreadable stamp file(s) in ${STAMPS_DISPLAY_DIR} skipped (${unreadable.join(', ')}); counting the rest and the stamps in state.json\n`,
      );
    }
    const file: Record<string, string> = {};
    for (const e of entries) file[e.skill] = e.at;
    return mergeSkillStamps(file, legacy);
  } catch {
    return mergeSkillStamps({}, legacy);
  }
}

/**
 * Best-effort stamp write for the skill-invoke hook: writes the skill's own
 * file atomically (replacing an unreadable one), creating the directory, then
 * evicts past `cap` with `applySkillInvokeAt`'s rule (oldest stamp first,
 * unparseable first, never the skill just stamped). An eviction that races
 * another is harmless: it only removes files. Throws only on an I/O failure of
 * the skill's own write, which the hook catches and logs.
 */
export async function writeSkillStamp(stateDir: string, skill: string, at: string, cap: number): Promise<void> {
  const dir = skillStampsDir(stateDir);
  await mkdir(dir, { recursive: true });
  await atomicWriteText(join(dir, skillStampFileName(skill)), `${JSON.stringify({ skill, at }, null, 2)}\n`);
  try {
    const { entries } = await readStampEntries(stateDir);
    if (entries.length <= cap) return;
    const all: Record<string, string> = {};
    for (const e of entries) all[e.skill] = e.at;
    const keep = applySkillInvokeAt(all, skill, at, cap);
    for (const e of entries) {
      if (!(e.skill in keep)) await rm(join(dir, e.file), { force: true });
    }
  } catch {
    // Eviction is best-effort; the stamp itself is already written.
  }
}
