---
"@thomas-powers-jr/cadence-core": patch
---

Docs sync text fixes (phase 361; rec-20261201-002). `cadence explain gates` and the `cadence explain` index now give the gate total as 15: 3 always-fire gates, 11 delta gates, and `boundary-scan`, which sits outside the profile × tier matrix and runs at settle only when `boundaryEnforcement` resolves to `block` (the text used to say 14). The `settle run --allow-boundary-scan-failure` help text now names the merge-base refusal and says the bypass is recorded in `SUMMARY.gateBypasses` and caps assurance at `mixed`. No behavior changes.
