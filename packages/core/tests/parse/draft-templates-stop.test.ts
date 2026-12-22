import { describe, it, expect } from 'vitest';
import { emptyState } from '@thomas-powers-jr/cadence-types';
import { coherenceCheck } from '../../src/coherence/check.js';
import { parseDraftMd } from '../../src/parse/draft-parser.js';
import { renderDraftBody } from '../../src/parse/draft-scaffold.js';
import { DRAFT_TEMPLATE_NAMES, renderDraftTemplateBody } from '../../src/parse/draft-templates.js';

// 390-01 (phase 390) — approving an unedited `--template` DRAFT used to print
// three STOP_CONDITION_MISSING warnings about CADENCE's own template.

describe('draft templates declare stop conditions (phase 390)', () => {
  it('390-01/AC-4: the three templates parse to three tasks each, with a halt condition per task', () => {
    expect([...DRAFT_TEMPLATE_NAMES]).toEqual(['bugfix', 'feature', 'refactor']);
    for (const template of DRAFT_TEMPLATE_NAMES) {
      const draft = parseDraftMd(renderDraftTemplateBody(template, '01-widget', '01-01', 'standard', 'widget'));
      expect(draft.tasks.map((t) => t.id), template).toEqual(['T1', 'T2', 'T3']);
      for (const task of draft.tasks) {
        expect(task.stop, `${template} ${task.id}`).toMatch(/^halt and ask if \S/);
      }
      // The new line must not disturb the field above it.
      expect(draft.tasks.map((t) => t.done), template).toEqual(['AC-1', 'AC-2', 'AC-3']);
    }
  });

  it('390-01/AC-4: unedited templates produce zero coherence issues', () => {
    for (const template of DRAFT_TEMPLATE_NAMES) {
      const draft = parseDraftMd(renderDraftTemplateBody(template, '01-widget', '01-01', 'standard', 'widget'));
      expect({ template, issues: coherenceCheck(draft, emptyState(), '').issues }).toEqual({ template, issues: [] });
    }
  });

  it('390-01/AC-4: the plain skeleton still gets one STOP_CONDITION_MISSING warning', () => {
    const draft = parseDraftMd(renderDraftBody('01-widget', '01-01', 'standard', 'widget'));
    const stops = coherenceCheck(draft, emptyState(), '').issues.filter((i) => i.code === 'STOP_CONDITION_MISSING');
    expect(stops).toHaveLength(1);
    expect(stops[0]!.severity).toBe('warn');
    expect(stops[0]!.message).toContain('Task T1 declares files: but no stop: condition');
  });
});
