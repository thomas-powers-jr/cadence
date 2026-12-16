# SETTLE Summary — 378-01

**Completed:** 2026-12-16T20:30:32.165Z
**Content hash (sha256):** a48e67aebd3d6f3723c3adea87c165b14a28cfd062c7c2c4dd7fcb6f6911a00e

## Acceptance Criteria

- AC-1: PASS (ai-verified)
- AC-2: PASS (ai-verified)
- AC-3: PASS (ai-verified)
- AC-4: PASS (ai-verified)
- AC-5: PASS (ai-verified)
- AC-6: PASS (ai-verified)
- AC-7: PASS (ai-verified)
- AC-8: PASS (ai-verified)

## Tasks

- T1: DONE — Characterization on @anthropic-ai/sdk 0.116.0 (packages/core/node_modules/@anthropic-ai/sdk/package.json version 0.116.0): npx vitest run tests/verify/anthropic-sdk-real-client.test.ts --coverage.enabled=false -> Test Files 1 passed (1), Tests 3 passed (3) [378-01/AC-2, AC-3, AC-4]. eslint and tsc -p tsconfig.test.json clean. Independent reviewer: no Critical/Important; Minor 1 applied (anchored toMatch for URL and error prefix).
- T2: DONE_WITH_CONCERNS — On @anthropic-ai/sdk 1.22.0 (installed version 1.22.0): red first on 0.116.0 -> AC-1 expected '^0.116.0' to be '^1.22.0'; AC-6 records missing; AC-7 expected '2023-06-01' to be '2026-10-21' (the before value). After bump: npx vitest run tests/verify/anthropic-sdk-real-client.test.ts tests/docs/phase378-anthropic-sdk-1x.test.ts -> 2 files, 7 tests passed; core typecheck (src + tests) exit 0. Lockfile: removed/added keys as listed; as-built vitest peer suffix (@opentelemetry/api@1.10.0) on vitest's snapshot key, 7 importer version lines and 1 vitest: ref; vitest stays 4.1.12; DRAFT amended and re-approved. Reviewer: no Critical/Important; tests/docs 104 files pass; both Minors applied. CONCERN: npx pnpm@11 audit reports critical GHSA-p4f5-76q4-ffq7 (vite 7.3.7, fix 7.3.8), published 2026-12-16T17:26Z; identical on main's lockfile, not caused by this phase; operator chose to fix it in a separate phase first, then rebase 378.
- T3: DONE — Rebased onto origin/main e831b7d6 (phase 379): records kept both entries; ledger merged by id; lockfile regenerated (vite stays 7.3.8). pnpm turbo run lint typecheck test build --force -> 28/28; core 624 files, 6246 tests passed. Built-output load: AnthropicVerifier/pingProvider = function on SDK 1.22.0; request-options.d.ts present. Then, after the whole-branch review (auth header): DRAFT amended + re-approved with AC-8 (Authorization: Bearer, no X-Api-Key; before value X-Api-Key from src/client.ts at sdk-v0.116.0), changeset minor (operator decision) disclosing API version, auth header, error text, license; tests hardened (one request on the 400 path; ANTHROPIC_CUSTOM_HEADERS/ANTHROPIC_AUTH_TOKEN stubbed empty, and the file still passes with hostile values set). Re-run: tests/docs + anthropic-sdk-real-client -> 106 files, 572 passed | 7 skipped; real-client 5/5; eslint + tsc clean.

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

## Assurance

- overall: strong
- evidence tally: ai-verified=8, executed=0, assertion=0, mention=0, unverified=0
- verifier: host-cli (1 gate(s)) (configured)

## Decisions

_(none)_

## Deferred

_(none)_

## Skill audit

- phase-build: invoked

## State at settle

- loop position before settle: BUILD
- revision: 43
- session subagent spawns: 11
