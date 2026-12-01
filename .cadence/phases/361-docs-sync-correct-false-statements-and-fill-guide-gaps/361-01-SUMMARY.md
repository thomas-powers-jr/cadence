# SETTLE Summary — 361-01

**Completed:** 2026-12-01T18:53:16.323Z
**Content hash (sha256):** 2b1e497691f39077270d925b1105948b04718bf4a522c275bd54381a1bd77a43

## Acceptance Criteria

- AC-1: PASS (executed)
- AC-2: PASS (executed)
- AC-3: PASS (executed)
- AC-4: PASS (executed)
- AC-5: PASS (executed)
- AC-6: PASS (executed)
- AC-7: PASS (executed)
- AC-8: PASS (executed)
- AC-9: PASS (executed)
- AC-10: PASS (executed)
- AC-11: PASS (executed)
- AC-12: PASS (executed)
- AC-13: PASS (executed)
- AC-14: PASS (executed)
- AC-15: PASS (executed)
- AC-16: PASS (executed)
- AC-17: PASS (executed)

## Tasks

- T1: DONE — Tests first (AC-1, AC-2, AC-16 failed), then README CI section (3 OSes, test typecheck, 3 required checks), init --demo comments in both READMEs, cli.md entry reworded, guide links in both indexes. A phase-250 test rejected the old scope name in the index line; reworded. Amended in BUILD after PR CI's Docs build refused README's links to unrouted docs: exit-codes, team-rollout and DEMO gained routes in website/scripts/routes.mjs (sync writes 23 pages, website tests 13/13, astro build ok). The route assertion was added to the AC-16 test after the routes, so it was not seen failing first.
- T2: DONE — Tests first (AC-3..7 failed). MCP counts to 22 in quickstart/cli/concepts, keeping the read/write examples as 'among them' and pointing at mcp.md; DEMO.md .skip section rewritten as a caught bonus beat from a real replay (local build cadence-core 1.76.0, 2026-12-01, exit 1, AC-2 skip-only refusal); AGENTS.md points at CONTEXT.md, DESIGN.md, the decision ledger and CLAUDE.md; both changeset sentences now say phases 352/354 closed the gap; release.md and CLAUDE.md re-run rule: verify first, wait out the ~5 min cache after a partial publish, pnpm -r publish skips published versions. DRAFT amended in BUILD and re-approved: release-cut skill step 5 repeated the false reason, added to AC-7/T2 (phase 323's pinned 'Never gh run rerun --failed' sentence kept). Note: release.md already contained 'five minutes' (Registry propagation); 'partial publish' is the new assertion there. Doc tests 85/85.
- T3: DONE — Tests first (AC-8..12 failed; total from GateZ, always-fire from ALWAYS_FIRE, explain via bufferIO, settle help via registerAllCommands). Gate total 15 = 3 always-fire + 11 deltas + boundary-scan outside the matrix in concepts.md (opening + stage-scoped section), config.md, CLAUDE.md (now naming registry.ts), CONTEXT.md (14 profile x tier gates) and explain.ts (blurb, body, separate settle-time block). New concepts.md section 'Settle-time boundary scan (outside the matrix)' with the boundary-scan row. --allow-boundary-scan-failure rows in commands.md (settle run) and cli.md bypass tables; settle.ts option description names the merge-base refusal, SUMMARY.gateBypasses and the mixed cap. Patch changeset docs-sync-gate-count.md (271's test required double-quoted frontmatter; fixed). 87/87 files incl. explain.test.ts.
- T4: DONE — Tests first (AC-13..15 failed). cli.md init example and flag row use --preset, the row noting --profile as a deprecated alias; claude-code.md gains 'When installed hooks stay silent' (repository root, host-hooks-liveness, hooksObserved:false in the skill-audit message) plus its TOC entry; CONTRIBUTING.md rewritten with Node 22+/pinned pnpm, core.hooksPath and what the hooks do, TDD, the test typecheck and its ratchet, the three required checks, changesets and the CLAUDE.md pointer. Doc tests 87/87.
- T5: DONE — Doc test (AC-17) failed first, then ROADMAP and MILESTONES entries. Whole-branch review: nothing blocking; its 3 should-fix (DEMO replay steps, full-publish cache window in release.md/CLAUDE.md/skill, README CI order build->typecheck->lint->test) and 4 nits (dry-run/SUMMARY wording, 'resolves to block', plan-review as the one stage-scoped delta, hooks-load wording) applied. Forced full pipeline green twice (28/28), the second on the final tree; doc tests 88/88.

## Gate provenance

- draft-read: ran
- structural-verifier: ran
- boundary-scan: skipped — boundaryEnforcement is not "block"
- task-verify-required: ran
- build-test-must-pass: ran
- test-coverage: ran
- interactive-verdict: skipped — not requested (no --deep / --interactive, not in gate set)
- deep-verify: skipped — not requested (no --deep / --interactive, not in gate set)
- code-review: skipped — not in the active tier × profile gate set
- security-audit: skipped — not in the active tier × profile gate set

## Gate bypasses

- WARN skill-audit via --allow-skill-audit-miss: required skill(s) not invoked: phase-build; host hooks were not observed when task(s) T1, T2, T3, T4, T5 were recorded, so a skill invoked in that session would not have been recorded

## Assurance

- overall: mixed
- bypassed: 1 gate(s) (severity: warn)
- evidence tally: ai-verified=0, executed=17, assertion=0, mention=0, unverified=0

## Decisions

_(none)_

## Deferred

_(none)_

## Skill audit

- phase-build: NOT INVOKED

## State at settle

- loop position before settle: BUILD
- revision: 24
- session subagent spawns: 0
