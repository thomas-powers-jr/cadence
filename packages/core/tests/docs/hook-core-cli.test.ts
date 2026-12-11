// Phase 367 (T5, AC-12): the reference documents the shim's --core-cli option
// and the --local hook command form.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (...p: string[]): string => readFileSync(join(REPO, ...p), 'utf8').replace(/\r\n/g, '\n');
const flat = (t: string): string => t.replace(/\s+/g, ' ');

describe('367-01: --core-cli is documented', () => {
  it('367-01/AC-12: commands.md has the --core-cli row in the hook (host) table, names the Codex shim, and claude-code.md states the --local form', () => {
    const commands = read('docs', 'reference', 'commands.md');
    const hostHook = commands.slice(commands.indexOf('### hook (host)'));
    const table = hostHook.slice(0, hostHook.indexOf('**Behavior**'));
    expect(table).toContain('| `--core-cli <path>` |');
    expect(flat(hostHook)).toContain('The Codex shim, `cadence-host-codex hook`, takes the same `--core-cli <path>`');
    expect(flat(read('docs', 'claude-code.md'))).toContain("`node '<shim>' hook --core-cli '<core>'`");
  });
});
