---
"@thomas-powers-jr/cadence-core": minor
---

`cadence settle run --json` and the MCP tool `cadence_settle` now say the outcome in plain words. A settle that is not a dry run returns `data.messages` with three wordings (`minimal`, `some` and `full`): the first two avoid CADENCE's terms and never name a bypass flag, so a host AI can show them to a person as they are, and the last is the existing text. "Finished" is used only when each acceptance criterion is proven, each task is done and no bypass is recorded; otherwise the message starts with "Closed". The message also names what is not proven or not done, that no tests were run, or that no independent reviewer looked at the work. A refused settle also returns `data.refusal.causes`, a list of structured causes such as `{ "kind": "test-missing", "acs": ["AC-2"] }`, documented in `docs/reference/commands.md`. Verdicts, exit codes, printed text, the envelope's top-level `refusal`, the dry-run report and the SUMMARY are unchanged.
