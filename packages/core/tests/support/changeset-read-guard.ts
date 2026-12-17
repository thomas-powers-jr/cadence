/**
 * Changeset read guard (phase 383).
 *
 * `changeset version` deletes every consumable changeset markdown file at
 * release, so a test that reads a specific repo-root changeset with no
 * fallback goes red on the next release branch. This pure scanner finds such
 * raw reads in a test file's source text.
 *
 * A changeset read is a `readFileSync(` or `readFile(` call whose first
 * argument, or the initializer of a `const`/`let` that argument names, holds a
 * specific changeset path: a single- or double-quoted literal of the form
 * changeset-dir/name.md, or a quoted changeset-dir argument followed by a
 * quoted name.md argument. Backtick templates do not count. A read is guarded
 * when the file calls `existsSync` on the same (whitespace-insensitive)
 * argument. Separately, any other call handed a changeset path as its first
 * argument (a read wrapper) is reported, unless its callee is a known
 * non-read (path builders, fixture writers, the evidence helpers, test-runner
 * and assertion calls). Calls written inside comments or string literals are
 * ignored, and the changeset directory's README.md, which a release never
 * consumes, is not a changeset path.
 *
 * Reads should go through `readChangesetOrConsumed` or
 * `changesetEvidencePresent` from `./changeset-evidence.ts` instead.
 *
 * Pure: no fs, no imports. Works on source text, not an AST.
 */

export interface ChangesetReadScan {
  /** Number of `readFileSync`/`readFile` calls that read a changeset path. */
  reads: number;
  /** Each unguarded read's trimmed argument text, then each wrapper call's matched text. */
  unguarded: string[];
}

// The changeset directory's README.md is never consumed at release, so it is excluded.
const QUOTED_PATH = String.raw`(['"])\.changeset\/(?!README\.md)[^'"*\n]+\.md\1`;
const QUOTED_SEGMENTS = String.raw`(['"])\.changeset\2\s*,\s*(['"])(?!README\.md)[^'"*\n]+\.md\3`;

/** True when the text holds a specific changeset path in either quoted form. */
const CHANGESET_PATH = new RegExp(`${QUOTED_PATH}|${QUOTED_SEGMENTS}`);

/** A call `<name>(` whose first argument is a changeset path, in either form. */
const WRAPPER_CALL = new RegExp(
  String.raw`(?<![A-Za-z0-9_$])([A-Za-z_$][\w$]*)\(\s*(?:(['"])\.changeset\/(?!README\.md)[^'"*\n]+\.md\2|(['"])\.changeset\3\s*,\s*(['"])(?!README\.md)[^'"*\n]+\.md\4)`,
  'g',
);

const READ_CALL = /(?<![A-Za-z0-9_$])(readFileSync|readFile)\s*\(/g;
const EXISTS_CALL = /(?<![A-Za-z0-9_$])existsSync\s*\(/g;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const NON_READ_CALLEES = new Set([
  'join',
  'resolve',
  'existsSync',
  'writeFile',
  'writeFileSync',
  'mkdir',
  'mkdirSync',
  'copyFileSync',
  'readChangesetOrConsumed',
  'rm',
  'rmSync',
  'unlinkSync',
  'readFileSync',
  'readFile',
  'it',
  'test',
  'describe',
  'expect',
  'toContain',
  'toMatch',
  'toBe',
  'toEqual',
  'toStrictEqual',
  'includes',
  'basename',
  'relative',
]);

const OPENERS = '([{';
const CLOSERS = ')]}';

/**
 * Walks `src` from `start`, skipping strings and comments, and returns the
 * index of the first character at bracket depth 0 that `stop` accepts, or the
 * index of a closer that would take the depth below 0. Returns -1 when the
 * text ends first.
 */
function scanTopLevel(src: string, start: number, stop: (c: string) => boolean): number {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src.charAt(i);
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(src, i);
      continue;
    }
    if (c === '/' && src.charAt(i + 1) === '/') {
      const nl = src.indexOf('\n', i);
      if (nl < 0) return -1;
      i = nl;
      continue;
    }
    if (c === '/' && src.charAt(i + 1) === '*') {
      const endComment = src.indexOf('*/', i + 2);
      if (endComment < 0) return -1;
      i = endComment + 1;
      continue;
    }
    if (depth === 0 && stop(c)) return i;
    if (OPENERS.includes(c)) depth++;
    else if (CLOSERS.includes(c)) {
      depth--;
      if (depth < 0) return i;
    }
  }
  return -1;
}

/**
 * Marks each index of `src` that is code: outside every comment and every
 * string or template literal (quotes included). A call whose name starts
 * outside code is ignored, so a guard or read written in a comment or a
 * string does not count.
 */
function codeMask(src: string): boolean[] {
  const code = new Array<boolean>(src.length).fill(true);
  const blank = (from: number, to: number): void => {
    for (let k = from; k <= to && k < src.length; k++) code[k] = false;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (c === "'" || c === '"' || c === '`') {
      const end = skipString(src, i);
      blank(i, end);
      i = end;
    } else if (c === '/' && src.charAt(i + 1) === '/') {
      const nl = src.indexOf('\n', i);
      const end = nl < 0 ? src.length - 1 : nl - 1;
      blank(i, end);
      i = end;
    } else if (c === '/' && src.charAt(i + 1) === '*') {
      const close = src.indexOf('*/', i + 2);
      const end = close < 0 ? src.length - 1 : close + 1;
      blank(i, end);
      i = end;
    }
  }
  return code;
}

/** Returns the index of the closing quote of the string opened at `open`. */
function skipString(src: string, open: number): number {
  const quote = src.charAt(open);
  for (let i = open + 1; i < src.length; i++) {
    const c = src.charAt(i);
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === quote) return i;
    if (c === '\n' && quote !== '`') return i;
  }
  return src.length;
}

/** The first argument of the call whose `(` sits just before `argsStart`, or undefined. */
function firstArgument(src: string, argsStart: number): string | undefined {
  const end = scanTopLevel(src, argsStart, (c) => c === ',');
  if (end < 0) return undefined;
  return src.slice(argsStart, end).trim();
}

/** Every argument list of `existsSync(...)` in `src`, whitespace stripped. */
function existsSyncArguments(src: string, code: boolean[]): Set<string> {
  const found = new Set<string>();
  for (const m of src.matchAll(EXISTS_CALL)) {
    if (code[m.index ?? 0] !== true) continue;
    const argsStart = (m.index ?? 0) + m[0].length;
    const close = scanTopLevel(src, argsStart, () => false);
    if (close < 0) continue;
    found.add(stripWhitespace(src.slice(argsStart, close)));
  }
  return found;
}

function stripWhitespace(text: string): string {
  return text.replace(/\s+/g, '');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The initializer text of every `const`/`let`/`var` declaration of `name` in
 * `src`, with or without a type annotation.
 */
function initializers(src: string, name: string): string[] {
  const declaration = new RegExp(
    String.raw`(?<![A-Za-z0-9_$])(?:const|let|var)\s+${escapeRegExp(name)}\s*(?::[^=;]+)?=(?!=)`,
    'g',
  );
  const found: string[] = [];
  for (const m of src.matchAll(declaration)) {
    const start = (m.index ?? 0) + m[0].length;
    const end = scanTopLevel(src, start, (c) => c === ';');
    found.push(src.slice(start, end < 0 ? src.length : end));
  }
  return found;
}

export function findUnguardedChangesetReads(source: string): ChangesetReadScan {
  let reads = 0;
  const unguarded: string[] = [];
  const code = codeMask(source);
  const guards = existsSyncArguments(source, code);

  for (const m of source.matchAll(READ_CALL)) {
    if (code[m.index ?? 0] !== true) continue;
    const arg = firstArgument(source, (m.index ?? 0) + m[0].length);
    if (arg === undefined || arg === '') continue;
    const candidates = IDENTIFIER.test(arg) ? [arg, ...initializers(source, arg)] : [arg];
    if (!candidates.some((text) => CHANGESET_PATH.test(text))) continue;
    reads++;
    if (!guards.has(stripWhitespace(arg))) unguarded.push(arg);
  }

  for (const m of source.matchAll(WRAPPER_CALL)) {
    if (code[m.index ?? 0] !== true) continue;
    const callee = m[1] ?? '';
    if (NON_READ_CALLEES.has(callee)) continue;
    unguarded.push(m[0]);
  }

  return { reads, unguarded };
}
