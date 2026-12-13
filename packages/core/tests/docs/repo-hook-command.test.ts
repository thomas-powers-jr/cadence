// Phase 374 (T3, AC-10, AC-11): this repository's own managed hooks find their
// scripts from the git top level, and the hook reference documents how
// `cadence hook` resolves the project root.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// Core cannot import host-toolkit (core never imports host code); doctor's
// copy is pinned to host-toolkit's list by a drift test in host-claude-code.
import { CLAUDE_CODE_EXPECTED_HOOKS } from '../../src/doctor/host-hooks.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (...p: string[]): string => readFileSync(join(REPO, ...p), 'utf8').replace(/\r\n/g, '\n');

const EXPECTED_COMMAND =
  'node "$(git rev-parse --show-toplevel)/packages/host-claude-code/bin/cadence-host-claude-code.cjs" hook --core-cli "$(git rev-parse --show-toplevel)/packages/core/bin/cadence.cjs"';

interface HookCommand {
  type?: string;
  command?: string;
}
interface HookEntry {
  matcher?: string;
  hooks?: HookCommand[];
  _managedBy?: string;
}
interface Flat {
  event: string;
  matcher: string | null;
  command: string;
  managed: boolean;
}

function flatten(): Flat[] {
  const settings = JSON.parse(read('.claude', 'settings.json')) as { hooks?: Record<string, HookEntry[]> };
  const out: Flat[] = [];
  for (const [event, entries] of Object.entries(settings.hooks ?? {})) {
    for (const entry of entries) {
      for (const h of entry.hooks ?? []) {
        out.push({
          event,
          matcher: entry.matcher ?? null,
          command: h.command ?? '',
          managed: entry._managedBy === 'cadence',
        });
      }
    }
  }
  return out;
}

function managedEntryCount(): number {
  const settings = JSON.parse(read('.claude', 'settings.json')) as { hooks?: Record<string, HookEntry[]> };
  let n = 0;
  for (const entries of Object.values(settings.hooks ?? {})) {
    for (const entry of entries) if (entry._managedBy === 'cadence') n += 1;
  }
  return n;
}

describe('374-01: repo hook command and hook reference', () => {
  it('374-01/AC-10: the managed hook entries in .claude/settings.json run the shim and core through git rev-parse --show-toplevel', () => {
    expect(managedEntryCount()).toBe(CLAUDE_CODE_EXPECTED_HOOKS.length);

    const flat = flatten();
    const managed = flat.filter((f) => f.managed);
    const find = (event: string, matcher: string | null): Flat | undefined =>
      managed.find((f) => f.event === event && f.matcher === matcher);

    expect(find('SessionStart', null)?.command).toBe(EXPECTED_COMMAND);
    expect(find('PostToolUse', 'Edit|Write|MultiEdit|NotebookEdit')?.command).toBe(EXPECTED_COMMAND);
    expect(find('PostToolUse', 'Skill')?.command).toBe(EXPECTED_COMMAND);
    expect(managed).toHaveLength(CLAUDE_CODE_EXPECTED_HOOKS.length);
    expect(managed.filter((f) => f.command !== EXPECTED_COMMAND)).toHaveLength(0);

    const commands = flat.map((f) => f.command);
    expect(commands).toContain('deja hook user-prompt-submit');
    expect(commands).toContain('deja hook pre-tool-use');
    expect(commands).toContain('deja hook post-tool-use');
  });

  it('374-01/AC-11: the ### hook section of commands.md documents the nearest-marker root walk', () => {
    const commands = read('docs', 'reference', 'commands.md');
    const start = commands.indexOf('\n### hook\n');
    expect(start).toBeGreaterThanOrEqual(0);
    const rest = commands.slice(start + 1);
    const next = rest.indexOf('\n### ', 1);
    const section = next === -1 ? rest : rest.slice(0, next);
    expect(section).toContain('nearest');
    expect(section).toContain('.cadence/config.json');
    expect(section).toContain('.cadence/state.json');
    // `.gitignore` already appears in this section, so match `.git` as a whole word.
    expect(section).toMatch(/\.git\b/);
  });
});
