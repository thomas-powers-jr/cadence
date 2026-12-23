import type { GateImpl, GateResult } from './types.js';

/**
 * Terminal task statuses (DESIGN.md §4.1 "structural verifier"). A task in any
 * other status (PENDING / IN_PROGRESS) is "open" and blocks settle.
 * `DONE_WITH_CONCERNS` is terminal — a done-with-concerns task is settled, not
 * open (docs/concepts.md historically undercounted it; corrected Phase 39.2).
 */
const TERMINAL = new Set(['DONE', 'DONE_WITH_CONCERNS', 'NEEDS_CONTEXT', 'BLOCKED']);

/**
 * Structural-verifier gate (DESIGN.md §4.1 always-fire). Wired for real in
 * Phase 39.2: refuses settle while any task is non-terminal, unless
 * --allow-open-tasks / --force. Pure policy over `ctx.progress.tasks`.
 * Phase 386: a bypass over open tasks prints one stderr line naming the flag
 * and the open tasks, and reports `flags.openTasksBypass` so settle records it.
 */
export const runStructuralVerifierGate: GateImpl = async (ctx): Promise<GateResult> => {
  const open = Object.entries(ctx.progress.tasks).filter(
    ([, t]) => !TERMINAL.has(t.status),
  );
  if (open.length > 0 && !ctx.opts.allowOpenTasks && !ctx.opts.force) {
    for (const [id, t] of open) {
      ctx.io.err(`structural-verifier: task ${id} is ${t.status} (not terminal)\n`);
    }
    const reason =
      'settle run refused: all tasks must be terminal (DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED). ' +
      'Pass --allow-open-tasks to bypass, or --force to settle anyway.';
    ctx.io.err(`${reason}\n`);
    return {
      outcome: 'refuse',
      reason,
      causes: [{ kind: 'tasks-open', tasks: open.map(([id, t]) => ({ id, status: t.status })) }],
    };
  }
  if (open.length > 0) {
    // Phase 386: a bypass is no longer silent — print one stderr line and
    // report it so settle can record it in gateBypasses.
    const flag = ctx.opts.allowOpenTasks ? '--allow-open-tasks' : '--force';
    const reason = `${open.length} task(s) not terminal: ${open
      .map(([id, t]) => `${id} ${t.status}`)
      .join(', ')}`;
    ctx.io.err(`settle: ${flag} set; proceeding past structural-verifier gate (${reason}).\n`);
    return { outcome: 'pass', flags: { openTasksBypass: { flag, reason } } };
  }
  return { outcome: 'pass' };
};
