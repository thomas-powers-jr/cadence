# Phase 368 — Codex review 1 (before settle)

Run: `codex exec -s read-only --ephemeral` on the uncommitted diff, 2026-12-10. Prompt: scratchpad 368-codex-review-prompt.txt (asked for correctness, time comparisons, settle safety, weak tests, repo rules).

## Verbatim result

Found one medium-severity issue.

- **Medium** — [packages/core/src/services/settle.ts:341](C:\Users\softw\projects\cadence\packages\core\src\services\settle.ts:341) (mirrored in [state.ts:243](C:\Users\softw\projects\cadence\packages\checkpoint\src\state.ts:243)): Timestamp validation accepts calendar-invalid ISO-shaped values because `Date.parse` normalizes overflow dates. For example, `2026-02-31T10:00:00.000Z` parses as March 3. A checkpoint store with that malformed `lastResetArmedAt` and a draft opened March 2 will incorrectly record a `session-reset` error bypass instead of treating the stamp as absent; state writers also preserve it rather than refuse it. This violates the AC-13/T4 malformed-timestamp behavior. Tighten validation to reject normalized calendar dates (including offset forms) in both store and settle readers, and add an overflow-date test. The current malformed test covers month 13 but not this case.

No high-severity findings. I made no changes; `git diff --check` is clean.
## Disposition

Fixed. Confirmed with node: `Date.parse` accepts 2026-02-31 (as March 3), 2026-04-31 and hour 24. Both validators (core settle and the checkpoint store, which keeps a verbatim copy) now also require a real calendar date and time. Tests: settle-checkpoint-reset.test.ts (hour 24; Feb 31 and Feb 30 with an offset against a draft opened March 1, plus a real-date control), state-store.test.ts (three overflow values dropped on read and refused by the writers). The same check now also covers phase 336 lastForcedAt.
