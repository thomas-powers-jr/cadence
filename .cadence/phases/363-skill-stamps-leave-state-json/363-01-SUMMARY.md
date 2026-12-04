# SETTLE Summary — 363-01

**Completed:** 2026-12-04T00:45:56.815Z
**Content hash (sha256):** 1cb70b7268823f8d8d004191ea58a49e9a416561e3f7328b84a3e6f509e0e62d

## Acceptance Criteria

- AC-1: PASS (ai-verified)
- AC-2: PASS (ai-verified)
- AC-3: PASS (ai-verified)
- AC-4: PASS (ai-verified)
- AC-5: PASS (ai-verified)
- AC-6: PASS (ai-verified)
- AC-7: PASS (ai-verified)
- AC-8: PASS (ai-verified)
- AC-9: PASS (ai-verified)
- AC-10: PASS (ai-verified)
- AC-11: PASS (ai-verified)

## Tasks

- T1: DONE — T1 as built after four settle-time Codex dry runs on the PC (see the DRAFT's AC-3 note and the ROADMAP). Round 4: the hex file-name prefix passed the 255-byte limit for 107+-character skill names (ENAMETOOLONG; test failed on it), now the first 32 hex chars of SHA-256; a non-ENOENT readdir error read as empty (test: silence), now a 'cannot list' stderr line. 105 state tests; DRAFT amended and re-approved.
- T2: DONE — Tests first: skill-audit-stamps.test.ts AC-5 failed (AC-6 already passed, pinning the legacy-state behaviour to keep). runSkillAuditCheck(ctx, packs = [], stamps = {}) and sliceInvokedSkills(state, stamps = {}) take stamps as data; missingWithReason uses them. Settle (runAnomalyAndSkillAuditChecks) reads readSkillStamps(.cadence, state.lastInvokedAt) immediately before the one audit call site (real and --dry-run share it), returns that read, and finalize records it in the success SUMMARY; writeRefusedSettleSummary reads fresh. Phase 362 window fixtures now hand their stamps over through a run() wrapper (claims kept); seedInvoked writes the stamps file. AC-9 settle test written after the change, proven failing against HEAD's settle.ts + skill-audit.ts (exit 1), then passing. Gotcha: CLI tests run the built dist, so pnpm build before judging them. 76 files / 809 tests; test typecheck clean; full forced pipeline 28/28.
- T3: DONE — Tests first (AC-10, AC-11 failed). config.md skillAudit section names .cadence/local/skill-stamps.json, that state save/load does not carry it (re-invoke on the settling machine), the legacy lastInvokedAt merge (token kept so phase 362's AC-14 test stays green unedited) and the unreadable-file notice; commands.md --allow-skill-audit-miss row and packs-design.md name the file. Patch changeset skill-stamps-file.md. ROADMAP/MILESTONES entries. Doc tests 90/90; full forced pipeline 28/28 on the final tree. NOT settled: per dec-20261203-001 this phase settles on the PC with Codex.

## Gate provenance

- draft-read: ran
- structural-verifier: ran
- boundary-scan: skipped — boundaryEnforcement is not "block"
- task-verify-required: ran
- build-test-must-pass: ran
- test-coverage: ran
- interactive-verdict: skipped — not requested (no --deep / --interactive, not in gate set)
- deep-verify: ran
- code-review: ran
- security-audit: skipped — not in the active tier × profile gate set

## Gate bypasses

- WARN skill-audit via --allow-skill-audit-miss: required skill(s) not invoked: phase-build; host hooks were not observed when task(s) T1, T2, T3 were recorded, so a skill invoked in that session would not have been recorded

## Assurance

- overall: strong
- bypassed: 1 gate(s) (severity: warn)
- evidence tally: ai-verified=11, executed=0, assertion=0, mention=0, unverified=0
- verifier: host-cli (1 gate(s)) (configured)

## Decisions

_(none)_

## Deferred

_(none)_

## Skill audit

- phase-build: NOT INVOKED

## State at settle

- loop position before settle: BUILD
- revision: 105
- session subagent spawns: 0
