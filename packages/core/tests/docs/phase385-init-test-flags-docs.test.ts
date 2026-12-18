import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CADENCE_CLI = join(__dirname, '../../dist/cli/index.js');
const COMMANDS_MD = join(__dirname, '../../../../docs/reference/commands.md');

function initSection(md: string): string {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '### init');
  expect(start).toBeGreaterThanOrEqual(0);
  const rel = lines.slice(start + 1).findIndex((l) => l.startsWith('### '));
  const end = rel === -1 ? lines.length : start + 1 + rel;
  return lines.slice(start, end).join('\n');
}

describe('phase 385 init test-command flags docs', () => {
  it('385-01/AC-8: init --help and the commands.md init section document --test-command and --test-glob', () => {
    const res = spawnSync(process.execPath, [CADENCE_CLI, 'init', '--help'], {
      encoding: 'utf8',
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('--test-command <cmd>');
    expect(res.stdout).toContain('--test-glob <glob>');

    const section = initSection(readFileSync(COMMANDS_MD, 'utf8'));
    const rows = section.split('\n');
    expect(rows.some((l) => l.startsWith('| `--test-command <cmd>`'))).toBe(true);
    expect(rows.some((l) => l.startsWith('| `--test-glob <glob>`'))).toBe(true);
  });
});
