// Phase 388 (rec-20261004-007), 388-01/AC-4: on IDLE the `cadence handoff`
// doc's human-facing loop line names the latest settled phase instead of the
// raw, checkout-local `activePhase`, while the `active_phase:` front-matter key
// stays raw (parseHandoffMeta and milestone status read it to find a phase's
// owning worktree) and a new `last_settled_phase:` key follows it at every
// loop position.
import { describe, expect, it } from 'vitest';
import type { ContextPacket, GitFacts } from '@thomas-powers-jr/cadence-types';
import { renderSession } from '../../src/handoff/render-session.js';
import { parseHandoffMeta } from '../../src/handoff/candidates.js';

const GIT: GitFacts = {
  available: true,
  branch: 'main',
  dirty: false,
  ahead: 0,
  behind: 0,
  head: 'abc1234',
  recentCommits: 'abc1234 feat: x',
  diffStat: '',
  fetched: true,
};

function render(loop: ContextPacket['loop']): string {
  return renderSession({
    generatedAt: '2026-12-21T10:00:00.000Z',
    label: null,
    packet: {
      schemaVersion: 1,
      scope: 'handoff',
      generatedAt: '2026-12-21T10:00:00.000Z',
      loop,
      recommendations: [],
      assumptions: [],
      decisions: [],
      files: [],
      totals: { recommendations: 0, assumptions: 0, decisions: 0, files: 0, recommendationsOmitted: 0 },
    },
    git: GIT,
    contextPacketPath: '.cadence/intelligence/context/handoff.json',
  });
}

/** The line right after the first line equal to `line`, or undefined. */
function lineAfter(md: string, line: string): string | undefined {
  const lines = md.split('\n');
  const i = lines.indexOf(line);
  expect(i, `expected the line ${JSON.stringify(line)} in:\n${md}`).toBeGreaterThanOrEqual(0);
  return lines[i + 1];
}

function loopLines(md: string): string[] {
  return md.split('\n').filter((l) => l.startsWith('- Loop: '));
}

describe('388-01/AC-4: the cadence handoff doc on IDLE', () => {
  it('388-01/AC-4: IDLE with lastSettledPhase 387-new keeps active_phase: 311-old, puts last_settled_phase: 387-new right after it, and renders the IDLE loop line', () => {
    const md = render({
      present: true,
      loopPosition: 'IDLE',
      activePhase: '311-old',
      lastSettledPhase: '387-new',
      tier: null,
    });
    expect(lineAfter(md, 'active_phase: 311-old')).toBe('last_settled_phase: 387-new');
    expect(loopLines(md)).toEqual([
      '- Loop: IDLE · phase (none — loop is IDLE) · last settled 387-new · tier (none)',
    ]);
    expect(md).not.toContain('phase 311-old');
  });

  it('388-01/AC-4: parseHandoffMeta on the IDLE doc returns activePhase 311-old', () => {
    const md = render({
      present: true,
      loopPosition: 'IDLE',
      activePhase: '311-old',
      lastSettledPhase: '387-new',
      tier: null,
    });
    const meta = parseHandoffMeta(md);
    expect(meta.activePhase).toBe('311-old');
    expect(meta.loopPosition).toBe('IDLE');
  });

  it('388-01/AC-4: IDLE with lastSettledPhase null renders an empty last_settled_phase: key and the last-phase-in-this-checkout loop line', () => {
    const md = render({
      present: true,
      loopPosition: 'IDLE',
      activePhase: '311-old',
      lastSettledPhase: null,
      tier: null,
    });
    expect(lineAfter(md, 'active_phase: 311-old')).toBe('last_settled_phase: ');
    expect(loopLines(md)).toEqual([
      '- Loop: IDLE · phase (none — loop is IDLE) · last phase in this checkout 311-old · tier (none)',
    ]);
  });

  it('388-01/AC-4: IDLE with both null renders "- Loop: IDLE · phase (none — loop is IDLE) · tier (none)"', () => {
    const md = render({
      present: true,
      loopPosition: 'IDLE',
      activePhase: null,
      lastSettledPhase: null,
      tier: null,
    });
    expect(lineAfter(md, 'active_phase: ')).toBe('last_settled_phase: ');
    expect(loopLines(md)).toEqual(['- Loop: IDLE · phase (none — loop is IDLE) · tier (none)']);
  });

  it('388-01/AC-4: BUILD renders "- Loop: BUILD · phase 388-x · tier standard" and still carries last_settled_phase: 387-new in the front matter', () => {
    const md = render({
      present: true,
      loopPosition: 'BUILD',
      activePhase: '388-x',
      tier: 'standard',
      lastSettledPhase: '387-new',
    });
    expect(lineAfter(md, 'active_phase: 388-x')).toBe('last_settled_phase: 387-new');
    expect(loopLines(md)).toEqual(['- Loop: BUILD · phase 388-x · tier standard']);
    expect(md).not.toContain('loop is IDLE');
    expect(md).not.toContain('last settled 387-new');
  });

  it('388-01/AC-4: a packet with no loopPosition renders as IDLE, matching loop_position: IDLE', () => {
    const md = render({ present: true, activePhase: '311-old', lastSettledPhase: '387-new', tier: null });
    expect(md.split('\n')).toContain('loop_position: IDLE');
    expect(lineAfter(md, 'active_phase: 311-old')).toBe('last_settled_phase: 387-new');
    expect(loopLines(md)).toEqual([
      '- Loop: IDLE · phase (none — loop is IDLE) · last settled 387-new · tier (none)',
    ]);
  });

  it('388-01/AC-4: a packet with no lastSettledPhase behaves like null', () => {
    const md = render({ present: true, loopPosition: 'IDLE', activePhase: '311-old', tier: null });
    expect(lineAfter(md, 'active_phase: 311-old')).toBe('last_settled_phase: ');
    expect(loopLines(md)).toEqual([
      '- Loop: IDLE · phase (none — loop is IDLE) · last phase in this checkout 311-old · tier (none)',
    ]);
    expect(parseHandoffMeta(md).activePhase).toBe('311-old');
  });
});
