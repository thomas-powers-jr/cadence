---
"@thomas-powers-jr/cadence-core": minor
"@thomas-powers-jr/cadence-types": minor
---

`cadence settle run` now records a session reset that happened while the checkpoint Stop gate was armed as a gate bypass (phase 368). Such a reset (`startup`, `clear` or `compact`) means the gate was still owed a handoff and none passed it. The checkpoint's SessionStart handler now stamps a sticky `lastResetArmedAt` in `.cadence/checkpoint/state.json` and prints one stderr line; when `lastResetArmedAt` is at or after the draft's open time, `SUMMARY.gateBypasses` gains `{ gate: 'checkpoint-stop', flag: 'session-reset', severity: 'error' }`, so that slice's `assurance.overall` cannot exceed `mixed`. A new `checkpoint-reset-while-armed` anomaly type carries the event; an absent, old or malformed record changes nothing. The Stop gate also no longer passes silently when an invalid handoff doc is left unchanged after a block: it re-checks that doc while the agent keeps stopping, so the block ceiling and its force-release are reached. Core now exports `findNewestPrecompactRecord`, which the reset notice uses to name a pre-compaction record written after the gate armed.
