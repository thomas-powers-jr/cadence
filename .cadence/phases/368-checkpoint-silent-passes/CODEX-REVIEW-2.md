# Phase 368 — Codex review 2 (the timestamp fix)

Run: `codex exec -s read-only --ephemeral`, 2026-12-10, on the fix for review 1.

## Verbatim result

No high- or medium-severity findings.

- **Low** — `packages/core/src/services/settle.ts:342`; mirrored in `packages/checkpoint/src/state.ts:253`  
  **Problem:** `Date.UTC` treats years `00`–`99` as `1900`–`1999`. Consequently, valid proleptic-Gregorian leap date `0000-02-29T00:00:00.000Z` is rejected because it checks February 1900.  
  **Failing scenario:** A valid `Date` can produce this exact string after `setUTCFullYear(0, 1, 29)`. The checkpoint reader drops the stamp and writers refuse to preserve it; settle treats it as absent. This also affects `lastForcedAt`.  
  **Suggested fix:** Use an explicit Gregorian leap-year/month-length calculation, or adjust years 0–99 before calling `Date.UTC`; add a `0000-02-29` acceptance test in both validation paths.

The reported rollover fix otherwise works: it rejects invalid month/day combinations and hour 24, handles normal leap years, validates the calendar date before offset conversion, and preserves the existing fractional-seconds contract. A current `new Date().toISOString()` value is accepted; the low finding applies to a constructed historical `Date`.

The new tests are effective by inspection: without `isCalendarTimestamp`, `Date.parse` normalizes each listed overflow value, so the state-store test would retain/write it and the settle tests would record a bypass. With the helper, those expectations pass. The core tests cover offset rollover; the state tests cover another offset and hour overflow. `git diff --check` is clean.

Other than the year-zero edge shared by both timestamp fields, I found no regression in the phase 368 diff.
## Disposition

No high or medium. The low (years 0-99) is fixed: both validators use explicit Gregorian month lengths instead of `Date.UTC`. Tests in state-store.test.ts accept 0000-02-29, 2024-02-29 and 2000-02-29 (with an offset) and reject 1900-02-29.
