// Phase 388 (rec-20261004-007), 388-01/AC-2 and 388-01/AC-3: on IDLE the
// context packet markdown and `cadence inspect` text stop presenting the raw,
// checkout-local `activePhase` as the active phase. They say the loop is IDLE
// and name the latest settled phase on the next line, falling back to the
// checkout-local value when no settled phase is known. Non-IDLE output is
// unchanged.
import { describe, expect, it } from 'vitest';
import type { BackendStatus, ContextPacket, Inspection } from '@thomas-powers-jr/cadence-types';
import { renderContextMd } from '../../src/intelligence/render-context.js';
import { renderStrategyMd } from '../../src/intelligence/render-inspection.js';

function packet(loop: ContextPacket['loop']): ContextPacket {
  return {
    schemaVersion: 1,
    scope: 'handoff',
    generatedAt: '2026-12-21T00:00:00.000Z',
    loop,
    recommendations: [],
    assumptions: [],
    decisions: [],
    files: [],
    totals: { recommendations: 0, assumptions: 0, decisions: 0, files: 0, recommendationsOmitted: 0 },
  };
}

function inspection(backend: BackendStatus): Inspection {
  return {
    schemaVersion: 1,
    generatedAt: '2026-12-21T00:00:00.000Z',
    repo: {
      git: { available: true, branch: 'main', dirty: false, ahead: 0, behind: 0 },
      pkg: { name: 'demo', scripts: { test: true } },
      docs: { readme: true, design: true, roadmap: true, changelog: true, docsDir: true },
      surfaces: { turbo: true },
      phases: { count: 2, latestId: '387-new' },
    },
    backend,
    ledger: { recommendations: 0, byDecay: {}, evidence: 0 },
    flags: [],
  };
}

/** The line right after the first line equal to `line`, or undefined. */
function lineAfter(md: string, line: string): string | undefined {
  const lines = md.split('\n');
  const i = lines.indexOf(line);
  expect(i, `expected the line ${JSON.stringify(line)} in:\n${md}`).toBeGreaterThanOrEqual(0);
  return lines[i + 1];
}

const IDLE_ACTIVE_LINE = '- active: phase (none — loop is IDLE) · draft — · spec — · tier —';

describe('388-01/AC-2: the context packet markdown on IDLE', () => {
  it('388-01/AC-2: IDLE with lastSettledPhase 387-new renders the IDLE active line with "- last settled: 387-new" on the next line and no "phase 311-old"', () => {
    const md = renderContextMd(
      packet({ present: true, loopPosition: 'IDLE', activePhase: '311-old', lastSettledPhase: '387-new' }),
    );
    expect(md).toContain(IDLE_ACTIVE_LINE);
    expect(lineAfter(md, IDLE_ACTIVE_LINE)).toBe('- last settled: 387-new');
    expect(md).not.toContain('phase 311-old');
  });

  it('388-01/AC-2: IDLE with lastSettledPhase null and activePhase 311-old renders "- last phase in this checkout: 311-old" on the next line', () => {
    const md = renderContextMd(
      packet({ present: true, loopPosition: 'IDLE', activePhase: '311-old', lastSettledPhase: null }),
    );
    expect(md).toContain(IDLE_ACTIVE_LINE);
    expect(lineAfter(md, IDLE_ACTIVE_LINE)).toBe('- last phase in this checkout: 311-old');
    expect(md).not.toContain('last settled:');
    expect(md).not.toContain('phase 311-old');
  });

  it('388-01/AC-2: IDLE with lastSettledPhase absent and activePhase 311-old behaves like null', () => {
    const md = renderContextMd(packet({ present: true, loopPosition: 'IDLE', activePhase: '311-old' }));
    expect(md).toContain(IDLE_ACTIVE_LINE);
    expect(lineAfter(md, IDLE_ACTIVE_LINE)).toBe('- last phase in this checkout: 311-old');
    expect(md).not.toContain('last settled:');
    expect(md).not.toContain('phase 311-old');
  });

  it('388-01/AC-2: IDLE with both null keeps the IDLE active line and renders no last-settled or last-phase line', () => {
    const md = renderContextMd(
      packet({ present: true, loopPosition: 'IDLE', activePhase: null, lastSettledPhase: null }),
    );
    expect(md).toContain(IDLE_ACTIVE_LINE);
    expect(md).not.toContain('last settled:');
    expect(md).not.toContain('last phase in this checkout:');
  });

  it('388-01/AC-2: IDLE with activePhase null and lastSettledPhase absent keeps the IDLE active line and renders no last-settled or last-phase line', () => {
    const md = renderContextMd(packet({ present: true, loopPosition: 'IDLE', activePhase: null }));
    expect(md).toContain(IDLE_ACTIVE_LINE);
    expect(md).not.toContain('last settled:');
    expect(md).not.toContain('last phase in this checkout:');
  });

  it('388-01/AC-2: BUILD renders "- active: phase 388-x · draft 388-01 · spec — · tier standard" and no last-settled line', () => {
    const loop: ContextPacket['loop'] = {
      present: true,
      loopPosition: 'BUILD',
      activePhase: '388-x',
      activeDraft: '388-01',
      tier: 'standard',
      lastSettledPhase: '387-new',
    };
    const md = renderContextMd(packet(loop));
    expect(md).toContain('- active: phase 388-x · draft 388-01 · spec — · tier standard');
    expect(md).not.toContain('last settled:');
    expect(md).not.toContain('last phase in this checkout:');
    expect(md).not.toContain('loop is IDLE');
    // Non-IDLE output is byte-identical whether or not lastSettledPhase is carried.
    const withoutField = { ...loop };
    delete withoutField.lastSettledPhase;
    expect(md).toBe(renderContextMd(packet(withoutField)));
  });
});

const IDLE_ACTIVE_PHASE = '- active phase: (none — loop is IDLE)';

describe('388-01/AC-3: cadence inspect text on IDLE', () => {
  it('388-01/AC-3: IDLE with lastSettledPhase 387-new renders "- active phase: (none — loop is IDLE)" with "- last settled phase: 387-new" on the next line and no "- active phase: 311-old"', () => {
    const md = renderStrategyMd(
      inspection({
        present: true,
        kind: 'cadence',
        loopPosition: 'IDLE',
        activePhase: '311-old',
        lastSettledPhase: '387-new',
        legalActions: [],
      }),
    );
    expect(md).toContain(IDLE_ACTIVE_PHASE);
    expect(lineAfter(md, IDLE_ACTIVE_PHASE)).toBe('- last settled phase: 387-new');
    expect(md).not.toContain('- active phase: 311-old');
  });

  it('388-01/AC-3: IDLE with lastSettledPhase null renders "- last phase in this checkout: 311-old" on the next line', () => {
    const md = renderStrategyMd(
      inspection({
        present: true,
        kind: 'cadence',
        loopPosition: 'IDLE',
        activePhase: '311-old',
        lastSettledPhase: null,
        legalActions: [],
      }),
    );
    expect(md).toContain(IDLE_ACTIVE_PHASE);
    expect(lineAfter(md, IDLE_ACTIVE_PHASE)).toBe('- last phase in this checkout: 311-old');
    expect(md).not.toContain('last settled phase:');
    expect(md).not.toContain('- active phase: 311-old');
  });

  it('388-01/AC-3: IDLE with lastSettledPhase absent and activePhase 311-old behaves like null', () => {
    const md = renderStrategyMd(
      inspection({ present: true, kind: 'cadence', loopPosition: 'IDLE', activePhase: '311-old', legalActions: [] }),
    );
    expect(md).toContain(IDLE_ACTIVE_PHASE);
    expect(lineAfter(md, IDLE_ACTIVE_PHASE)).toBe('- last phase in this checkout: 311-old');
    expect(md).not.toContain('last settled phase:');
  });

  it('388-01/AC-3: IDLE with both null keeps "- active phase: (none — loop is IDLE)" and renders no last-settled or last-phase line', () => {
    const md = renderStrategyMd(
      inspection({
        present: true,
        kind: 'cadence',
        loopPosition: 'IDLE',
        activePhase: null,
        lastSettledPhase: null,
        legalActions: [],
      }),
    );
    expect(md).toContain(IDLE_ACTIVE_PHASE);
    expect(md).not.toContain('last settled phase:');
    expect(md).not.toContain('last phase in this checkout:');
  });

  it('388-01/AC-3: IDLE with activePhase null and lastSettledPhase absent keeps the IDLE line and renders no last-settled or last-phase line', () => {
    const md = renderStrategyMd(
      inspection({ present: true, kind: 'cadence', loopPosition: 'IDLE', activePhase: null, legalActions: [] }),
    );
    expect(md).toContain(IDLE_ACTIVE_PHASE);
    expect(md).not.toContain('last settled phase:');
    expect(md).not.toContain('last phase in this checkout:');
  });

  it('388-01/AC-3: BUILD renders "- active phase: 388-x" and no last-settled-phase line', () => {
    const backend: BackendStatus = {
      present: true,
      kind: 'cadence',
      loopPosition: 'BUILD',
      activePhase: '388-x',
      lastSettledPhase: '387-new',
      legalActions: [],
    };
    const md = renderStrategyMd(inspection(backend));
    expect(md).toContain('- active phase: 388-x');
    expect(md).not.toContain('last settled phase');
    expect(md).not.toContain('last phase in this checkout:');
    expect(md).not.toContain('loop is IDLE');
    // Non-IDLE output is byte-identical whether or not lastSettledPhase is carried.
    const withoutField = { ...backend };
    delete withoutField.lastSettledPhase;
    expect(md).toBe(renderStrategyMd(inspection(withoutField)));
  });
});
