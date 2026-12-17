---
"@thomas-powers-jr/cadence-core": patch
---

`cadence verify phase` now names a failed test command by its program only on stderr, for example `verify phase: test command failed: node [arguments not shown] exited 1` (phase 382, rec-20261121-002). Before, it printed the full `verification.testCommand`, whose arguments can hold secrets. This follows dec-20261116-001, the rule settle's notices already use; the full command stays in `.cadence/config.json`. A failed run with no recorded command prints `<unknown command>` instead of `undefined`. The stdout report, `--json` output and exit codes are unchanged.
