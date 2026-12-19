---
"@thomas-powers-jr/cadence-core": minor
---

`settle run` now records two bypasses that used to leave no trace in `SUMMARY.json.gateBypasses`. When `--allow-stale-draft` lets a DRAFT edited after approve through, settle records a `warn`-severity `draft-read` entry whose reason names the DRAFT's mtime and `draftReadAt`. When `--allow-open-tasks` or bare `--force` lets PENDING or IN_PROGRESS tasks through, the structural-verifier gate now prints a stderr line naming the flag and each open task, and settle records an `error`-severity `structural-verifier` entry whose `flag` names the flag that fired. Because it is `error` severity, that entry caps `assurance.overall` at `mixed`, so a settle that bypassed open tasks can no longer report `strong`. Neither entry is recorded when the gate had nothing to bypass.
