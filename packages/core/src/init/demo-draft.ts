import { derivePhaseTaskId } from '../phases/id.js';

/**
 * Render the `cadence init --demo` DRAFT — a coherent quick-fix phase with one
 * objective, one AC, and one task linked to it, seeded ready-to-approve into the
 * user's own repo. `cadence demo` and `cadence tutorial` have their own fixtures.
 *
 * Pure: `(phase, num) → { id, content }`. The `content` is the full DRAFT.md
 * markdown; `id` is the derived `<phase-num>-<task-num>` id.
 */
export function renderDemoDraft(
  phase: string,
  num: string,
): { id: string; content: string } {
  const id = derivePhaseTaskId(phase, num);
  const content = `---
phase: ${phase}
id: ${id}
tier: quick-fix
status: PENDING
---

# ${id} — Hello loop

## Objective

A throwaway demo so you can watch one DRAFT→BUILD→SETTLE loop run end to end.

## Acceptance Criteria

### AC-1: cadence-demo.txt greets the loop
Given this demo draft
When T1 is done
Then cadence-demo.txt holds a one-line greeting.

## Tasks

### T1: greet the loop
- files: \`cadence-demo.txt\`
- action: write a one-line greeting to cadence-demo.txt
- verify: the greeting is present
- done: AC-1
- stop: halt and ask if cadence-demo.txt already exists with other content

## Boundaries

- DO NOT build real work on this demo phase.
`;
  return { id, content };
}

/**
 * The commands that take the seeded demo from DRAFT to settled. `init --demo`
 * prints them and the docs show them (phase 391).
 *
 * The file is not `hello.txt`, because `>` would truncate one the user's repo
 * already holds. The demo has no test: a seeded one would write language-specific files into
 * the user's repo. The default evidence floor refuses a hand verdict on an
 * untested AC, so the settle command names a per-AC bypass with its reason,
 * which the SUMMARY records.
 */
export function demoCommands(phase: string, num: string): string[] {
  return [
    `cadence draft approve ${phase} ${num}`,
    'echo "Hello, loop" > cadence-demo.txt',
    'cadence done T1',
    'cadence settle run --ac AC-1=pass --evidence-floor-bypass "AC-1:demo has no test, checked by hand"',
  ];
}
