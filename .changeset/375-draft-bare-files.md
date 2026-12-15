---
"@thomas-powers-jr/cadence-core": minor
"@thomas-powers-jr/cadence-types": minor
---

The DRAFT parser now reads bare comma-separated paths on a task's `- files:` line (`- files: src/a.ts, src/b.ts`), where it used to keep only backticked paths and silently declare no files. A note such as `(none — verification only)`, `n/a` or a dash still declares no files. Other text it cannot read as a path goes on the new optional `Task.filesDropped`, and `cadence draft check` warns `FILES_NOT_PARSED` for it (warning only, exit 0). An empty `- files:` line no longer captures the following line. A DRAFT already in BUILD whose tasks list bare paths now declares those files, so boundary checks (and `STOP_CONDITION_MISSING` when no `stop:` is set) apply to them. Phase 375; rec-20261214-001.
