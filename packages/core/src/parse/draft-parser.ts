import { DraftZ, type Draft, type Task } from '@thomas-powers-jr/cadence-types';
import { CadenceError } from '../errors.js';
import { normalizeText } from './text-normalize.js';
import { parseAcClauses } from './ac-clauses.js';

const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---\n/;

function parseFrontmatter(raw: string): Record<string, string> {
  const m = FRONTMATTER_RE.exec(raw);
  if (!m) throw new CadenceError('DRAFT.md missing frontmatter');
  const out: Record<string, string> = {};
  for (const line of m[1]!.split('\n')) {
    const [k, ...rest] = line.split(':');
    if (k && rest.length > 0) out[k.trim()] = rest.join(':').trim();
  }
  return out;
}

function stripFrontmatter(raw: string): string {
  return raw.replace(FRONTMATTER_RE, '');
}

function extractSection(body: string, heading: string): string {
  const re = new RegExp(`(^|\\n)## ${heading}\\s*\\n([\\s\\S]*?)(?=\\n## |$)`);
  const m = re.exec(body);
  return m ? m[2]!.trim() : '';
}

interface AcceptanceCriteriaParseResult {
  criteria: Draft['acceptanceCriteria'];
  /**
   * First `###`-prefixed line (trimmed) of every block that starts with
   * `### AC-` but whose heading does not match the strict numeric-id form
   * `### AC-<number>: ...` — e.g. `### AC-K1: Something`. Populated so
   * `parseDraftMd` can fail loud instead of silently parsing to an empty
   * `criteria` array (phase 288 — rec: gates must not pass vacuously on a
   * malformed AC section).
   */
  malformedHeadings: string[];
}

function parseAcceptanceCriteria(section: string): AcceptanceCriteriaParseResult {
  const criteria: Draft['acceptanceCriteria'] = [];
  const malformedHeadings: string[] = [];
  const blocks = section.split(/\n(?=### AC-)/);
  for (const block of blocks) {
    const trimmed = block.trim();
    // A leading/prologue block that isn't a heading at all — not flagged.
    if (!trimmed.startsWith('### AC-')) continue;
    // [ \t]* (not \s*) — a name-less heading (`### AC-2:` / `### AC-2: `)
    // must not let the separator swallow the newline into the next line's
    // Given/When/Then content (phase 151 draft-mutate round-trip fix).
    const head = /^### (AC-\d+):[ \t]*(.*)$/m.exec(block);
    if (!head) {
      malformedHeadings.push(trimmed.split('\n')[0]!.trim());
      continue;
    }
    const id = head[1]!;
    const name = head[2]?.trim() ?? '';
    // Phase 157: [\s\S]+? (not .+) so a wrapped clause spanning more than one
    // line is captured in full, stopping at the next field label (or end of
    // block) rather than at the first newline (rec-20260704-002).
    // Phase 354: the clause rule (heading skipped, labels found in order)
    // replaces the three unanchored regexes (rec-20261124-001).
    const { given, when, then } = parseAcClauses(block);
    criteria.push({ id, name, given, when, then });
  }
  return { criteria, malformedHeadings };
}

/**
 * A "no files" note on a files: line: it starts with `(`, `_(`, a dash
 * (`-`, `–`, `—`), or the whole word `none` / `n/a` (case-insensitive) —
 * followed by end of text, whitespace, `,` `;` `:` a parenthesis, an
 * en/em dash or a sentence-ending `.` — so `nonexistent.ts`, `none.ts`,
 * `none_helpers.ts` and `none-fixture.ts` are paths, not notes.
 */
const NO_FILES_NOTE_RE = /^(?:\(|_\(|[-–—]|(?:none|n\/a)(?=$|[\s,;:()–—]|\.(?:\s|$)))/i;

/** Split on commas at brace depth 0, so `src/{a,b}.ts` stays one piece. */
function splitOutsideBraces(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/**
 * Parse the text after `- files:` on a DRAFT task (phase 375,
 * rec-20261214-001). Pure. Rules, in order:
 * 1. empty → no files;
 * 2. contains a backtick → only the backticked spans, nothing dropped
 *    (the pre-375 behavior, unchanged);
 * 3. a "no files" note (see `NO_FILES_NOTE_RE`) → no files, nothing dropped;
 * 4. otherwise split on commas outside braces, trim, drop empty tokens; a
 *    token with no whitespace, parenthesis, brace or quote is a path, the
 *    rest is `dropped` (a bare `{a,b,c}` glob stays one token and is
 *    reported, never split into `b`; a quoted token keeps its quotes, so it
 *    is reported rather than kept).
 */
export function parseFilesLine(text: string): { files: string[]; dropped: string[] } {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { files: [], dropped: [] };
  if (trimmed.includes('`')) {
    return { files: [...trimmed.matchAll(/`([^`]+)`/g)].map((m) => m[1]!), dropped: [] };
  }
  if (NO_FILES_NOTE_RE.test(trimmed)) return { files: [], dropped: [] };
  const files: string[] = [];
  const dropped: string[] = [];
  for (const raw of splitOutsideBraces(trimmed)) {
    const token = raw.trim();
    if (token.length === 0) continue;
    if (/[\s()`{}"']/.test(token)) dropped.push(token);
    else files.push(token);
  }
  return { files, dropped };
}

function parseTasks(section: string): Draft['tasks'] {
  const out: Draft['tasks'] = [];
  const blocks = section.split(/\n(?=### )/);
  for (const block of blocks) {
    // [ \t]* (not \s*) — same name-less-heading fix as parseAcceptanceCriteria.
    const head = /^### (T\d+):[ \t]*(.*)$/m.exec(block);
    if (!head) continue;
    const id = head[1]!;
    const name = head[2]!.trim();
    // [ \t]* (not \s*) — an empty files: line must not capture the next
    // line (phase 375, same fix as the name-less heading above).
    // Anchored to a line start, so `pre-files:` inside another field's text
    // is not read as the files line.
    const filesLine = /^[ \t]*-[ \t]*files:[ \t]*(.*)/m.exec(block)?.[1] ?? '';
    const { files, dropped: filesDropped } = parseFilesLine(filesLine);
    const action = /-\s*action:\s*(.+)/.exec(block)?.[1]?.trim() ?? '';
    const verify = /-\s*verify:\s*(.+)/.exec(block)?.[1]?.trim() ?? '';
    const done = /-\s*done:\s*(.+)/.exec(block)?.[1]?.trim() ?? '';
    const dependsLine = /-\s*depends:\s*(.+)/.exec(block)?.[1];
    const depends = dependsLine
      ? dependsLine.split(',').map((s) => s.trim()).filter((s) => s.length > 0)
      : undefined;
    const classLine = /-\s*class:\s*(.+)/.exec(block)?.[1]?.trim();
    const stop = /-\s*stop:\s*(.+)/.exec(block)?.[1]?.trim();
    out.push({
      id,
      name,
      files,
      ...(filesDropped.length > 0 ? { filesDropped } : {}),
      action,
      verify,
      done,
      ...(depends ? { depends } : {}),
      ...(classLine ? { class: classLine as Task['class'] } : {}),
      ...(stop ? { stop } : {}),
    });
  }
  return out;
}

function parseBoundaries(section: string): string[] {
  return section
    .split('\n')
    .map((l) => l.replace(/^-\s*/, '').trim())
    .filter((l) => l.length > 0);
}

/** `requiredSkills: a, b` or `["a", , b]` → ['a','b'] (bracket/quote tolerant). */
function parseSkillList(v: string): string[] {
  return v
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((s) => s.replace(/['"]/g, '').trim())
    .filter((s) => s.length > 0);
}

export function parseDraftMd(rawInput: string): Draft {
  // Phase 310: normalize once, up front, so every \n-based regex below (and
  // in parseFrontmatter/extractSection/parseTasks/etc.) sees LF uniformly —
  // a DRAFT.md rewritten in text mode on Windows otherwise fails with a
  // misleading "missing frontmatter" error, or leaves stray \r characters
  // embedded in multi-line field values (rec-20260907-003). Phase 339 widens
  // this to the shared normalizer, which also strips a leading UTF-8 BOM and
  // folds lone CR (rec-20260918-005).
  const raw = normalizeText(rawInput).text;
  const fm = parseFrontmatter(raw);
  const body = stripFrontmatter(raw);
  const titleMatch = /^#\s+\S+\s+—\s+(.+)$/m.exec(body);
  const title = titleMatch ? titleMatch[1]!.trim() : (fm.id ?? 'untitled');
  // Phase 157: the full section text, not just its first line — extractSection
  // already isolates content up to the next `## ` heading (rec-20260704-002).
  const objective = extractSection(body, 'Objective');
  const acResult = parseAcceptanceCriteria(extractSection(body, 'Acceptance Criteria'));
  if (acResult.malformedHeadings.length > 0) {
    const found = acResult.malformedHeadings.map((h) => `"${h}"`).join(', ');
    throw new CadenceError(
      `## Acceptance Criteria contains malformed AC block(s) — every heading there must use the ` +
        `numeric id form "### AC-<number>: <name>" (e.g. "### AC-1: ..."); found ` +
        `non-numeric or malformed heading(s) instead: ${found}`,
      'COHERENCE_FAILED',
    );
  }
  const acceptanceCriteria = acResult.criteria;
  const tasks = parseTasks(extractSection(body, 'Tasks'));
  const boundaries = parseBoundaries(extractSection(body, 'Boundaries'));

  const draft: Draft = {
    schemaVersion: 1,
    id: fm.id ?? '',
    phase: fm.phase ?? '',
    tier: (fm.tier as Draft['tier']) ?? 'standard',
    title,
    objective,
    acceptanceCriteria,
    tasks,
    boundaries,
    status: (fm.status as Draft['status']) ?? 'PENDING',
    ...(fm.profile !== undefined ? { profile: fm.profile as Draft['profile'] } : {}),
    ...(fm.boundaryEnforcement !== undefined
      ? { boundaryEnforcement: fm.boundaryEnforcement as Draft['boundaryEnforcement'] }
      : {}),
    ...(fm.redundantWorkEnforcement !== undefined
      ? { redundantWorkEnforcement: fm.redundantWorkEnforcement as Draft['redundantWorkEnforcement'] }
      : {}),
    ...(fm.requiredSkills !== undefined
      ? { requiredSkills: parseSkillList(fm.requiredSkills) }
      : {}),
  };
  return DraftZ.parse(draft);
}
