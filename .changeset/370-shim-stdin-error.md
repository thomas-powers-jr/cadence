---
"@thomas-powers-jr/cadence-host-toolkit": patch
"@thomas-powers-jr/cadence-host-codex": patch
"@thomas-powers-jr/cadence-host-claude-code": patch
---

Hook shims (phase 370) no longer crash when core exits before reading its stdin. The payload write then fails with a closed pipe (`EPIPE`, or `EOF` on Windows); the shims now ignore that and exit with core's own exit code instead of an unhandled-error stack trace and exit 1. Any other stdin write error prints one `hook shim:` line on stderr. The shared helper is `guardChildStdin` in the new `@thomas-powers-jr/cadence-host-toolkit/child-stdin` subpath.
