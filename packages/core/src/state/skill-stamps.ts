import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { atomicWriteText } from './atomic-write.js';

/**
 * Phase 363 (363-01, T1): skill-invocation stamps (skill name, as the host
 * reported it → ISO time of its latest invocation) live in their own
 * per-machine file, `<stateDir>/local/skill-stamps.json`, gitignored with the
 * rest of `.cadence/local/`. Phase 362 kept them in `state.json` and stamped a
 * repeat invocation by rewriting the whole state without the revision
 * compare-and-swap, which could lose a structural commit, let a stale commit
 * erase a stamp, and leave settle auditing a stale copy (Codex findings
 * 362-1/3/4). Here the file is written on every invocation, `state.json` is
 * never touched for a stamp, and settle reads the stamps at check time.
 *
 * Pure: `applySkillInvokeAt`, `mergeSkillStamps`, `parseSkillStamps`.
 * Impure, best-effort, never throwing: `readSkillStamps`, `writeSkillStamp`.
 * Two hooks writing at once: the later write wins and one stamp can be lost.
 */

/** The stamps file's path under the directory that holds `state.json`. */
export function skillStampsPath(stateDir: string): string {
  return join(stateDir, 'local', 'skill-stamps.json');
}

/** The path as operators see it, used in notices. */
const STAMPS_DISPLAY_PATH = '.cadence/local/skill-stamps.json';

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

export type ParseSkillStampsResult = { ok: true; stamps: Record<string, string> } | { ok: false; reason: string };

/** Pure: the file's text as stamps, or why it is unreadable. */
export function parseSkillStamps(text: string): ParseSkillStampsResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not valid JSON' };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'not a JSON object' };
  }
  const stamps: Record<string, string> = {};
  for (const [name, stamp] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof stamp !== 'string') return { ok: false, reason: `the stamp for "${name}" is not a string` };
    stamps[name] = stamp;
  }
  return { ok: true, stamps };
}

export interface SkillStampsIO {
  err(line: string): void;
}

/**
 * Best-effort read of the stamps for an audit: the file merged with the
 * legacy state stamps. A missing file is no stamps, silently; an unreadable
 * one is no stamps plus one stderr line. Never throws.
 */
export async function readSkillStamps(
  stateDir: string,
  legacy: Readonly<Record<string, string>> | undefined,
  io: SkillStampsIO,
): Promise<Record<string, string>> {
  let text: string;
  try {
    text = await readFile(skillStampsPath(stateDir), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      io.err(
        `skill-audit: ${STAMPS_DISPLAY_PATH} is unreadable (${(err as Error).message}); counting only the stamps in state.json\n`,
      );
    }
    return mergeSkillStamps({}, legacy);
  }
  const parsed = parseSkillStamps(text);
  if (!parsed.ok) {
    io.err(`skill-audit: ${STAMPS_DISPLAY_PATH} is unreadable (${parsed.reason}); counting only the stamps in state.json\n`);
    return mergeSkillStamps({}, legacy);
  }
  return mergeSkillStamps(parsed.stamps, legacy);
}

/**
 * Best-effort stamp write for the skill-invoke hook: reads the file (an
 * unreadable one is replaced), applies `applySkillInvokeAt`, and writes it
 * atomically, creating `local/`. Returns `replacedUnreadable: true` when an
 * existing file could not be used and was replaced, so the hook can say so.
 * Throws only on an I/O failure, which the hook catches and logs.
 */
export async function writeSkillStamp(
  stateDir: string,
  skill: string,
  at: string,
  cap: number,
): Promise<{ replacedUnreadable: boolean }> {
  let current: Record<string, string> = {};
  let replacedUnreadable = false;
  try {
    const parsed = parseSkillStamps(await readFile(skillStampsPath(stateDir), 'utf8'));
    if (parsed.ok) current = parsed.stamps;
    else replacedUnreadable = true;
  } catch (err) {
    current = {};
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') replacedUnreadable = true;
  }
  const next = applySkillInvokeAt(current, skill, at, cap);
  await mkdir(dirname(skillStampsPath(stateDir)), { recursive: true });
  await atomicWriteText(skillStampsPath(stateDir), `${JSON.stringify(next, null, 2)}\n`);
  return { replacedUnreadable };
}
