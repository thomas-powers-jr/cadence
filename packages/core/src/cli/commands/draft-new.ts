import type { Command } from 'commander';
import { draftNewService } from '../../services/draft-new.js';
import { runServiceCommand } from '../json-output.js';

/** Registers `draft new [phase] [num]` on the parent `draft` command. */
export function registerDraftNew(cmd: Command): void {
  cmd
    .command('new [phase] [num]')
    .description('Scaffold a new DRAFT.md under .cadence/phases/<phase>/')
    .option('--title <t>', 'Draft title', 'Untitled')
    .option('--tier <t>', 'Tier (quick-fix | standard | complex)', 'standard')
    .option('--template <name>', 'First-task template (bugfix | feature | refactor)')
    .option('--from-rec <recId>', 'Praxis recommendation id; on success the rec is auto-converted to this phase (Slice 34.3)')
    .option('--allow-phase-collision', 'bypass the worktree phase-collision guard (Phase 83); the local same-dir existsSync refusal still applies')
    .option('--json', 'emit one JSON result envelope on stdout; human text goes to stderr')
    .action(async (phase: string | undefined, num: string | undefined, opts: { title: string; tier: string; template?: string; fromRec?: string; allowPhaseCollision?: boolean; json?: boolean }) => {
      await runServiceCommand(opts.json, 'draft new', (io) =>
        draftNewService(
          process.cwd(),
          {
            ...(phase !== undefined ? { phase } : {}),
            ...(num !== undefined ? { num } : {}),
            title: opts.title,
            tier: opts.tier,
            ...(opts.template !== undefined ? { template: opts.template } : {}),
            ...(opts.fromRec !== undefined ? { fromRec: opts.fromRec } : {}),
            ...(opts.allowPhaseCollision !== undefined ? { allowPhaseCollision: opts.allowPhaseCollision } : {}),
          },
          io,
        ),
      );
    });
}
