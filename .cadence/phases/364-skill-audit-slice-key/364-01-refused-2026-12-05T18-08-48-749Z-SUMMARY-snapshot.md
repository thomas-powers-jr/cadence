# SETTLE Summary — 364-01

**Completed:** 2026-12-05T18:08:48.749Z
**Content hash (sha256):** 55cefbb9dc2eb9c357aad996e64ae88d2b2131dd39dc37e989517df000dc47dd

## Acceptance Criteria


## Tasks

- T1: DONE — Slice key on openDrafts (types, draft new/approve), slice on stamp entries (parse, write default none, keepKeys pruning), hook passes active key + open keys. Tests first: 9 new tests failed, then green. T1 verify: types 433 pass; core tests/state tests/hooks tests/services 717 pass; typecheck clean. One 363 test updated for the new on-disk shape (slice: none).
- T2: DONE — readSliceStamps view (times/unkeyedTimes/inSlice) from one listing; keyed slices count by key plus unkeyed stamps by time, sorted; miss reason '<skill> (no invocation in this slice)'; settle asks for the active key at both reads. Tests first (AC-5/6/7 check tests and AC-10 settle test red, AC-10 reproduced the clock hole on old code). seedInvoked fixture stamps the active key (CLI tests run dist). Full forced pipeline green 28/28.
- T3: DONE — config.md skillAudit slice-key paragraph, patch changeset, ROADMAP/MILESTONES 364 entries; phase364 doc test. Whole-branch review: Fix then settle; fixed the hook keep-keys test gap (mutation-checked), keyed-slice notice, changeset regex, two doc sentences. Final forced pipeline green 28/28, core 6094 passed.

## Findings

### Code review

#### .changeset/skill-audit-slice-key.md

- HIGH: Add a patch release for cadence-types too. Its schema change otherwise stays unpublished, so installed core uses the old schema, which strips slice keys and restores clock-based auditing. (line 2) [id: 7af23f0aa7131c516277df718790d5bb110cd4097c50be30b13486b12fb594de; target: artifact; anchor: kind=ac, ref=AC-11, tier=executable; disposition: open]

## Gate provenance

- draft-read: ran
- structural-verifier: ran
- boundary-scan: skipped — boundaryEnforcement is not "block"
- task-verify-required: ran
- build-test-must-pass: ran
- test-coverage: ran
- interactive-verdict: skipped — not requested (no --deep / --interactive, not in gate set)
- deep-verify: ran
- code-review: refused

## Assurance

- overall: mixed
- evidence tally: ai-verified=0, executed=0, assertion=0, mention=0, unverified=0
- verifier: host-cli (1 gate(s)) (configured)

## Decisions

_(none)_

## Deferred

_(none)_

## Skill audit

- phase-build: NOT INVOKED
