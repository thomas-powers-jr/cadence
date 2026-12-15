---
"@thomas-powers-jr/cadence-core": patch
---

`cadence handoff` no longer cuts a branch name at its first dot. The branch was read from `git status --short --branch` with a pattern that stopped at the first `.`, so `release/v1.69.1` was written as `release/v1` in a SESSION doc's `git_branch:` and State block. The new pure `parseStatusBranch` cuts only at the `...` that starts the upstream suffix. (The PreCompact handoff record already read the full name from `git rev-parse` since phase 345; its fallback now matches.) Phase 376; rec-20261009-001.
