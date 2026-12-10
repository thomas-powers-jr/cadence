---
"@thomas-powers-jr/cadence-core": patch
---

The SessionStart banner now names the freshest SESSION handoff with a `Session handoff: <path> (label: …, generated_at: …) — cadence resume replays it` line, so a session that starts after `/clear` or compaction learns a handoff is waiting. It names the same doc `cadence resume` serves, comes before any `Pre-compaction record:` line, and a failed lookup adds nothing (phase 366).
