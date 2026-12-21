// Phase 388 (rec-20261004-007), 388-01/AC-6: docs/reference/commands.md
// describes the IDLE display of `cadence handoff`, `cadence inspect` and the
// context packet, and names what still shows the raw `activePhase`.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// packages/core/tests/docs → repo root is four levels up.
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** Read a doc with line endings normalized and whitespace runs collapsed, so
 *  assertions tolerate re-wrapping. */
function flat(rel: string): string {
  return readFileSync(join(REPO_ROOT, rel), 'utf8').replace(/\r\n/g, '\n').replace(/\s+/g, ' ');
}

/** Slice from `start` up to (not including) the first `end` after it; fails
 *  loudly when an anchor is missing so a renamed heading cannot turn the
 *  assertions vacuous. */
function section(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  expect(from, `start anchor not found: ${start}`).toBeGreaterThanOrEqual(0);
  const to = text.indexOf(end, from + start.length);
  expect(to, `end anchor not found after ${start}: ${end}`).toBeGreaterThan(from);
  return text.slice(from, to);
}

const DOC = 'docs/reference/commands.md';

describe('phase 388 — commands.md documents the IDLE display of handoff, inspect and context', () => {
  it('388-01/AC-6: the status section no longer lists handoff, inspect or the context packet as not yet relabelled', () => {
    const status = section(flat(DOC), ' ### status ', '#### status anomalies');
    expect(status).not.toMatch(/not yet relabel/i);
    expect(status).toContain('*(Phase 388)*');
    expect(status).toContain('`cadence handoff`, `cadence inspect` and the intelligence context packet');
  });

  it('388-01/AC-6: the status section names what still shows the raw value, and how resume behaves', () => {
    const status = section(flat(DOC), ' ### status ', '#### status anomalies');
    const still = status.slice(status.indexOf('Still showing the raw'));
    expect(still).toContain('Still showing the raw `activePhase` on `IDLE`');
    expect(still).toContain('`cadence://state.json` resource');
    expect(still).toContain("`cadence quickstart`'s header");
    expect(still).toContain('pre-compaction record');
    expect(still).toContain('`active_phase:` front-matter key, which stays raw by design');
    expect(status).toContain('`cadence resume` replays a handoff doc as it was written');
    expect(status).toMatch(/recomputes the live packet \(`--full`, or automatically when the loop position moved[^)]*`mode: "full"`\), its `--json` output carries that packet, whose `context\.loop` holds `lastSettledPhase`; brief mode carries no live packet/);
  });

  it('388-01/AC-6: the handoff section describes the IDLE loop line, the raw active_phase key and the new last_settled_phase key', () => {
    const handoff = section(flat(DOC), ' ### handoff ', ' ### resume ');
    expect(handoff).toContain('**IDLE checkouts** *(phase 388)*');
    expect(handoff).toContain('`- Loop: IDLE · phase (none — loop is IDLE) · last settled <phase> · tier …`');
    expect(handoff).toContain("front matter's `active_phase:` key keeps the raw checkout-local value");
    expect(handoff).toContain('`cadence milestone status` reads it');
    expect(handoff).toContain('`last_settled_phase:` key');
  });

  it('388-01/AC-6: the inspect section describes the IDLE text and the --json lastSettledPhase field', () => {
    const inspect = section(flat(DOC), ' ### inspect ', ' ### recommend ');
    expect(inspect).toContain('**IDLE checkouts** *(phase 388)*');
    expect(inspect).toContain('`- active phase: (none — loop is IDLE)`');
    expect(inspect).toContain('`- last settled phase: <phase>`');
    expect(inspect).toContain('`backend.activePhase` keeps the raw value');
    expect(inspect).toContain('adds `lastSettledPhase`');
  });

  it('388-01/AC-6: the context section describes the IDLE loop block and the --json lastSettledPhase field', () => {
    const context = section(flat(DOC), ' ### context ', ' ### handoff ');
    expect(context).toContain('**IDLE checkouts** *(phase 388)*');
    expect(context).toContain('`- active: phase (none — loop is IDLE) · draft … · spec … · tier …`');
    expect(context).toContain('`- last settled: <phase>`');
    expect(context).toContain('`loop.activePhase` keeps the raw value');
    expect(context).toContain('adds `lastSettledPhase`');
  });
});
