---
"@thomas-powers-jr/cadence-core": patch
---

`cadence doctor`'s `conduction-reachability` check no longer reports `code-review: blocked by session` inside a headless Claude Code session when `CADENCE_HOST_CLI_BIN` (from env or the project `.env`) names a `codex` binary (phase 380, rec-20260927-001). The session axis now applies only to the `claude` host-CLI family, matching the runtime self-invocation guard it mirrors; a `claude` binary, or no binary set, is reported as before.
