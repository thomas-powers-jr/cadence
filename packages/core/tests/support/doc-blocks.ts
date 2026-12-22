import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 391 — read a guide's fenced code blocks and run the commands they show,
// so a documented route that stops working fails a test. The blocks are
// interpreted here rather than handed to a shell: CI's Windows leg has no POSIX
// shell guarantee, and a line this module does not know is an error, never a skip.

const CADENCE_CLI = join(dirname(fileURLToPath(import.meta.url)), '../../dist/cli/index.js');

export interface DocBlock {
  lang: string;
  body: string;
}

export type ShellStep =
  | { kind: 'mkdir' | 'cd'; path: string }
  | { kind: 'write'; path: string; body: string }
  | { kind: 'run'; bin: 'cadence' | 'git'; args: string[] };

export interface RunResult {
  stdout: string;
  stderr: string;
  code: number;
}

/** The lines from the one starting with `start` up to the one starting with `end`. */
export function sectionBetween(text: string, start: string, end: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const from = lines.findIndex((l) => l.startsWith(start));
  const to = lines.findIndex((l, i) => i > from && l.startsWith(end));
  if (from < 0 || to < 0) throw new Error(`section not found: "${start}" to "${end}"`);
  return lines.slice(from, to).join('\n');
}

/** Fenced blocks in document order; a fence's own indentation is removed from its body. */
export function fencedBlocks(text: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  let open: { indent: string; lang: string; lines: string[] } | null = null;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (open === null && /^\s*(?:~~~|>\s*(?:```|~~~))/.test(line)) {
      throw new Error(`~~~ and quoted fences are not read: ${line}`);
    }
    const fence = /^(\s*)```(.*)$/.exec(line);
    if (open === null) {
      if (fence) open = { indent: fence[1] ?? '', lang: (fence[2] ?? '').trim(), lines: [] };
    } else if (fence) {
      blocks.push({ lang: open.lang, body: open.lines.join('\n') });
      open = null;
    } else {
      open.lines.push(line.startsWith(open.indent) ? line.slice(open.indent.length) : line);
    }
  }
  if (open !== null) throw new Error('unclosed code fence');
  return blocks;
}

/**
 * Split one command line on spaces, honouring quotes and a trailing `# comment`.
 * Throws on text a real shell would expand, which this module does not.
 */
export function shellWords(line: string): string[] {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quote: string | null = null;
  for (const ch of line) {
    if (quote !== "'" && (ch === '$' || ch === '`' || ch === '\\')) {
      throw new Error(`a shell expands "${ch}" here: ${line}`);
    }
    if (quote !== null) {
      if (ch === quote) quote = null;
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      inWord = true;
    } else if (/\s/.test(ch)) {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
    } else if (ch === '#' && !inWord) {
      return words;
    } else {
      word += ch;
      inWord = true;
    }
  }
  if (quote !== null) throw new Error(`unclosed quote: ${line}`);
  if (inWord) words.push(word);
  return words;
}

/** Parse a shell block. Throws on a line that is not one of the known forms. */
export function shellSteps(body: string): ShellStep[] {
  const steps: ShellStep[] = [];
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const heredoc = /^cat > (\S+) << 'EOF'$/.exec(line.trim());
    if (heredoc) {
      const end = lines.indexOf('EOF', i + 1);
      if (end < 0) throw new Error(`unclosed heredoc: ${line}`);
      steps.push({ kind: 'write', path: heredoc[1] ?? '', body: lines.slice(i + 1, end).join('\n') + '\n' });
      i = end;
      continue;
    }
    const words = shellWords(line);
    const [bin, ...args] = words;
    if (bin === undefined) continue;
    if (bin === 'cadence' || bin === 'git') {
      steps.push({ kind: 'run', bin, args });
    } else if (bin === 'mkdir' && args.length === 2 && args[0] === '-p') {
      steps.push({ kind: 'mkdir', path: args[1] ?? '' });
    } else if (bin === 'cd' && args.length === 1) {
      steps.push({ kind: 'cd', path: args[0] ?? '' });
    } else if (bin === 'echo' && args.length === 3 && args[1] === '>') {
      steps.push({ kind: 'write', path: args[2] ?? '', body: `${args[0] ?? ''}\n` });
    } else {
      throw new Error(`unrecognized line in a documented shell block: ${line}`);
    }
  }
  return steps;
}

/** The shell lines of a block that a reader types, without heredoc bodies. */
export function typedLines(body: string): string[] {
  const out: string[] = [];
  let inHeredoc = false;
  for (const line of body.split('\n')) {
    if (inHeredoc) {
      if (line === 'EOF') inHeredoc = false;
      continue;
    }
    out.push(line);
    if (line.includes("<< 'EOF'")) inHeredoc = true;
  }
  return out;
}

/** Runs documented steps under `root`; the guide's `~/projects` maps to `<root>/projects`. */
export class DocShell {
  cwd: string;
  private readonly env: NodeJS.ProcessEnv;

  constructor(private readonly root: string) {
    this.cwd = root;
    const gitConfig = join(root, 'empty-gitconfig');
    writeFileSync(gitConfig, '');
    // Git sets these for hooks (a pre-push run, say); inherited, they would send
    // the guide's commits to the repository that is being pushed.
    const repoVars = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR'];
    const inherited = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !repoVars.includes(name)),
    );
    this.env = {
      ...inherited,
      // A clean identity and no user config: the reader's own git setup is theirs.
      GIT_CONFIG_GLOBAL: gitConfig,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Doc Reader',
      GIT_AUTHOR_EMAIL: 'reader@example.com',
      GIT_COMMITTER_NAME: 'Doc Reader',
      GIT_COMMITTER_EMAIL: 'reader@example.com',
    };
  }

  resolve(path: string): string {
    return path.startsWith('~/') ? join(this.root, path.slice(2)) : join(this.cwd, path);
  }

  write(path: string, body: string): void {
    writeFileSync(this.resolve(path), body);
  }

  run(bin: 'cadence' | 'git', args: string[]): Promise<RunResult> {
    const [cmd, argv] = bin === 'git' ? ['git', args] : [process.execPath, [CADENCE_CLI, ...args]];
    return new Promise((resolve, reject) => {
      const p = spawn(cmd, argv, { cwd: this.cwd, env: this.env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      p.stdout.on('data', (d) => (stdout += d.toString()));
      p.stderr.on('data', (d) => (stderr += d.toString()));
      p.on('error', reject);
      p.on('close', (code) => resolve({ stdout, stderr, code: code ?? 1 }));
    });
  }

  /** Perform a step. Only `run` steps have a result. */
  async step(s: ShellStep): Promise<RunResult | null> {
    switch (s.kind) {
      case 'mkdir':
        mkdirSync(this.resolve(s.path), { recursive: true });
        return null;
      case 'cd':
        this.cwd = this.resolve(s.path);
        return null;
      case 'write':
        this.write(s.path, s.body);
        return null;
      case 'run':
        return this.run(s.bin, s.args);
    }
  }
}
