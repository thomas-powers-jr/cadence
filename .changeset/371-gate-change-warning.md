---
"@thomas-powers-jr/cadence-core": minor
"@thomas-powers-jr/cadence-types": minor
---

Gate-changing phases now get two warnings (phase 371). A new config list, `verification.gateChangingPaths` (glob patterns, default `[]`, which turns both warnings off), names the paths whose changes alter what a gate does. `cadence draft check` reports a warn-severity `GATE_CHANGE_TIER` coherence issue when a task's `files:` match a pattern and the draft's tier is `quick-fix` or `standard`. `cadence settle run` emits a `gate-change-unreviewed` anomaly and records a `{ gate: 'gate-change-review', flag: 'unreviewed', severity: 'warn' }` entry in `SUMMARY.gateBypasses`, printed on the `settle bypass [warn]` stderr line, when such a phase settles with `code-review` or `deep-verify` missing, skipped or served by the mock provider (or, for `code-review`, a fallback, an empty diff or no recorded provider; for `deep-verify`, no recorded provider or a verifier failure bypassed via `--allow-verifier-failure`). Neither warning blocks or changes an exit code, and the warn bypass does not cap `assurance.overall`.
