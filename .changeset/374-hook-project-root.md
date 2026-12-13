---
"@thomas-powers-jr/cadence-core": patch
---

Cadence's hooks now work when the session's current directory is a subdirectory of the project (phase 374, rec-20261212-001). `cadence hook` used the hook payload's `cwd` as the project, found no `.cadence/` there and failed with `CADENCE not initialized here`, so skill-audit stamps went missing and the edit-time boundary checks never saw the active DRAFT. It now walks up to the nearest directory holding `.cadence/config.json` or `.cadence/state.json`, stops at the first directory holding a `.git` entry, and uses that root for the dispatcher and the handlers; with no root found it keeps the working directory. From a subdirectory, relative paths in the edit payload's `files` list (Codex names files relative to the session's directory) are resolved against the working directory before the boundary checks see them. The user-level `~/.cadence/` store is never taken for a project, and a git worktree resolves to its own root.
