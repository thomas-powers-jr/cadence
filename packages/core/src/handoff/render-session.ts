// packages/core/src/handoff/render-session.ts
import type { ContextPacket, GitFacts } from '@thomas-powers-jr/cadence-types';

export interface SessionRenderInput {
  generatedAt: string;
  label: string | null;
  packet: ContextPacket;
  git: GitFacts;
  contextPacketPath: string;
}

function fm(input: SessionRenderInput): string {
  const { packet, git } = input;
  const loop = packet.loop;
  const lines = [
    '---',
    'cadence_handoff: 2',
    `generated_at: ${input.generatedAt}`,
    `label: ${input.label ?? ''}`,
    `loop_position: ${loop.loopPosition ?? 'IDLE'}`,
    // Raw and checkout-local on purpose: parseHandoffMeta and milestone status
    // read it to find a phase's owning worktree (phase 388).
    `active_phase: ${loop.activePhase ?? ''}`,
    `last_settled_phase: ${loop.lastSettledPhase ?? ''}`,
    `active_draft: ${loop.activeDraft ?? ''}`,
    `tier: ${loop.tier ?? ''}`,
    `git_branch: ${git.available ? git.branch : 'unavailable'}`,
    `git_dirty: ${git.available ? String(git.dirty) : 'unavailable'}`,
    `git_head: ${git.available ? git.head : 'unavailable'}`,
    `git_ahead: ${git.available ? String(git.ahead) : '0'}`,
    `git_behind: ${git.available ? String(git.behind) : '0'}`,
    `context_packet: ${input.contextPacketPath}`,
    '---',
  ];
  return lines.join('\n');
}

/** The "State on handoff" loop line. Phase 388 (rec-20261004-007): on IDLE
 *  (an absent position renders as IDLE, as the front matter labels it),
 *  `activePhase` is only the last phase settled in this checkout, so the line
 *  names the latest settled phase instead, falling back to the checkout-local
 *  value when none is known. */
function loopLine(loop: ContextPacket['loop']): string {
  const position = loop.loopPosition ?? 'IDLE';
  const tier = `tier ${loop.tier ?? '(none)'}`;
  if (position !== 'IDLE') return `- Loop: ${position} · phase ${loop.activePhase ?? '(none)'} · ${tier}`;
  const parts = [`- Loop: ${position}`, 'phase (none — loop is IDLE)'];
  if (loop.lastSettledPhase) parts.push(`last settled ${loop.lastSettledPhase}`);
  else if (loop.activePhase) parts.push(`last phase in this checkout ${loop.activePhase}`);
  parts.push(tier);
  return parts.join(' · ');
}

function gitBlock(git: GitFacts): string {
  if (!git.available) return '- git: unavailable (not a git repo or git not found)';
  const dirty = git.dirty ? 'dirty' : 'clean';
  const out = [
    `- Branch \`${git.branch}\` (${dirty}), ${git.ahead} ahead / ${git.behind} behind origin${git.fetched ? '' : ' (unfetched — counts may be stale)'}`,
    `- HEAD \`${git.head}\``,
  ];
  if (git.recentCommits) out.push('- Recent commits:', '```', git.recentCommits, '```');
  if (git.diffStat) out.push('- Uncommitted (diff --stat):', '```', git.diffStat, '```');
  return out.join('\n');
}

function contextBlock(packet: ContextPacket): string {
  const recs = packet.recommendations.length
    ? packet.recommendations.map((r) => `  - ${r.id} — ${r.title} (${r.status}/${r.readiness})`).join('\n')
    : '  - (none)';
  const asn = packet.assumptions.length
    ? packet.assumptions.map((a) => `  - ${a.id} — ${a.text}`).join('\n')
    : '  - (none)';
  const dec = packet.decisions.length
    ? packet.decisions.map((d) => `  - ${d.id} — ${d.title}`).join('\n')
    : '  - (none)';
  const files = packet.files.length
    ? packet.files.map((f) => `  - \`${f.path}\` — ${f.why}`).join('\n')
    : '  - (none)';
  return [
    `- Top recommendations:\n${recs}`,
    `- Open assumptions:\n${asn}`,
    `- Active decisions:\n${dec}`,
    `- Files in play:\n${files}`,
  ].join('\n');
}

export function renderSession(input: SessionRenderInput): string {
  const { packet, git, label } = input;
  const date = input.generatedAt.slice(0, 10);
  const title = label ? `# Session Handoff — ${date} (${label})` : `# Session Handoff — ${date}`;
  const loop = packet.loop;
  return [
    fm(input),
    '',
    title,
    '',
    '## TL;DR for the next session',
    '<!-- 4–6 bullets: where things stand, the single next action, blockers. FILL IN. -->',
    '',
    "## State on handoff   ·  pre-filled — verify, don't retype",
    gitBlock(git),
    loopLine(loop),
    '',
    '## CADENCE context   ·  pre-filled from `cadence context handoff`',
    contextBlock(packet),
    '',
    '## What landed this session',
    '<!-- FILL IN -->',
    '',
    '## Carry-forward gotchas',
    '<!-- FILL IN -->',
    '',
    '## Open decisions',
    '<!-- List each unresolved decision (what is undecided, the options, who decides), or write "None" if there are none. FILL IN. -->',
    '',
    '## Next action',
    '<!-- FILL IN -->',
    '',
  ].join('\n');
}
