import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Phase 372 (372-01, T5): the command reference documents `--json` on the nine mutating commands. */
const doc = readFileSync(join(__dirname, '..', '..', '..', '..', 'docs', 'reference', 'commands.md'), 'utf8');

/** Text from a heading line to the next heading of the same or a higher level. */
function sectionOf(heading: string): string {
  const level = heading.match(/^#+/)?.[0].length ?? 0;
  const start = doc.indexOf(`\n${heading}\n`);
  if (start < 0) throw new Error(`commands.md: no "${heading}" heading`);
  const rest = doc.slice(start + heading.length + 2);
  const next = rest.search(new RegExp(`\\n#{1,${level}} `));
  return next < 0 ? rest : rest.slice(0, next);
}

describe('372-01 commands.md --json', () => {
  it('372-01/AC-20: the eight command sections and the spec approve options table contain --json, and the envelope fields are named', () => {
    const headings = [
      '#### draft new',
      '#### draft check',
      '#### draft approve',
      '#### draft set-objective',
      '#### draft add-ac',
      '#### draft add-task',
      '#### build task',
      '#### settle run',
    ];
    const missing = headings.filter((h) => !sectionOf(h).includes('`--json`'));
    expect(missing).toEqual([]);

    const spec = sectionOf('### spec');
    const tableStart = spec.indexOf('**Options (`spec approve`)**');
    expect(tableStart).toBeGreaterThanOrEqual(0);
    const table = spec.slice(tableStart).split('\n\n').slice(0, 2).join('\n\n');
    expect(table).toContain('`--json`');

    const envelope = sectionOf('#### JSON result envelope (`--json`)');
    for (const field of ['`command`', '`ok`', '`exitCode`', '`data`', '`refusal`']) {
      expect(envelope).toContain(field);
    }
  });
});
