---
"@thomas-powers-jr/cadence-core": minor
---

`--json` on the mutating loop commands (phase 372, rec-20261030-001): `draft new`, `draft set-objective`, `draft add-ac`, `draft add-task`, `draft check`, `draft approve`, `build task`, `settle run` and `spec approve` take `--json` and write one JSON envelope line on stdout, `{ command, ok, exitCode, data, refusal }`, with human text moved to stderr. A refusal carries `{ at, reason }`, where `at` is a stable identifier from a closed list per command. The services behind these commands now return that refusal as `data.refusal`, so the MCP tools gain `refusal` in `structuredContent`. Without `--json` the commands print what they printed before.
