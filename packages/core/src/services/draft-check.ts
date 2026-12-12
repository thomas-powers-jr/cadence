import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseDraftMd } from '../parse/draft-parser.js';
import { coherenceCheck } from '../coherence/check.js';
import { SimpleStateBackend } from '../state/simple.js';
import { loadConfig } from '../config/loader.js';
import { effectiveGateSet } from '../gates/engine.js';
import { resolvePacks, type ResolvedPack } from '../packs/resolve.js';
import { buildDraftContext } from '../gates/draft-context.js';
import { emitCoherenceWarns, printAllCoherenceIssues } from '../gates/coherence.js';
import { formatCommandError } from './format-command-error.js';
import {
  refuse,
  type CommandIO,
  type CommandRefusal,
  type CommandResult,
} from './io.js';
import type { CadenceConfig } from '@thomas-powers-jr/cadence-types';

/**
 * `cadence draft check <path>` — coherence-check a DRAFT.md against state +
 * PROJECT.md. `path` is resolved against `repoRoot` (absolute paths pass
 * through). Exit 2 on a blocking issue, matching the CLI.
 */
export async function draftCheckService(
  repoRoot: string,
  args: { path: string },
  io: CommandIO,
): Promise<CommandResult> {
  try {
    const path = resolve(repoRoot, args.path);
    const draft = parseDraftMd(await readFile(path, 'utf8'));
    const state = await new SimpleStateBackend(repoRoot).readState();
    const projectMdPath = join(repoRoot, '.cadence', 'PROJECT.md');
    const projectMd = existsSync(projectMdPath) ? await readFile(projectMdPath, 'utf8') : '';
    // Phase 371 (371-01) — best-effort config read for the GATE_CHANGE_TIER
    // pattern list. An unreadable or invalid config.json gives an empty list
    // so a clean draft still checks OK; the warn branch below keeps its own
    // loadConfig (and its existing failure path) when this read failed.
    let earlyCfg: CadenceConfig | null = null;
    try {
      earlyCfg = await loadConfig(repoRoot);
    } catch {
      earlyCfg = null;
    }
    const issues = coherenceCheck(draft, state, projectMd, {
      gateChangingPaths: earlyCfg?.verification.gateChangingPaths ?? [],
    }).issues;
    if (issues.length === 0) {
      io.out('coherence: OK\n');
      return { exitCode: 0, data: { ok: true, issues: [] } };
    }
    const blocked = printAllCoherenceIssues(issues, { err: (s) => io.err(s) });
    // Phase 23.2 — coherence-warn emission (gated on anomaly-notify). Block
    // issues already printed loudly above; warns still emit even when blocked.
    if (issues.some((i) => i.severity === 'warn')) {
      const cfg = earlyCfg ?? (await loadConfig(repoRoot));
      // Phase 292 (Slice 3, T2) — REAL pack resolution. This gate set is only
      // read for `anomaly-notify` membership (`emitCoherenceWarns` below), but
      // that is exactly a gate a pack can contribute: `anomaly-notify` is
      // absent from all three `strict` cells and from `standard × quick-fix`
      // in `DELTAS` (`gates/engine.ts`), so a pack adding it there is the
      // difference between a coherence warn being emitted and being silently
      // dropped. Narrow consumption is not a reason to skip resolution when
      // the gate being probed is pack-reachable. Cost is bounded: this branch
      // only runs when the draft actually has warn-severity issues.
      // Best-effort catch per the `config-explain/gather.ts` idiom —
      // `resolvePacks` folds failures into per-pack `{error}` entries and does
      // not throw, so this is unreachable defense-in-depth that keeps
      // `draft check` alive no matter what.
      let resolvedPacks: ResolvedPack[] = [];
      try {
        resolvedPacks = await resolvePacks(repoRoot, cfg);
      } catch {
        resolvedPacks = [];
      }
      const ctx = buildDraftContext({
        cwd: repoRoot, state, draft, config: cfg,
        gateSet: effectiveGateSet(state, cfg, draft, resolvedPacks),
        phase: '', id: '', projectMd, opts: {},
      });
      await emitCoherenceWarns(ctx, 'coherence.check');
    }
    if (!blocked) return { exitCode: 0, data: { ok: true, issues } };
    // Phase 372: the block issues' `code: message` texts are the reason.
    const refusal: CommandRefusal = {
      at: 'coherence',
      reason: issues
        .filter((i) => i.severity === 'block')
        .map((i) => `${i.code}: ${i.message}`)
        .join('; '),
    };
    return { exitCode: 2, data: { ok: false, issues, refusal } };
  } catch (err) {
    return refuse(io, 1, 'error', `${formatCommandError('draft check', err)}\n`);
  }
}
