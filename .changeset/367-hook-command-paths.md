---
"@thomas-powers-jr/cadence-host-toolkit": patch
"@thomas-powers-jr/cadence-host-claude-code": patch
"@thomas-powers-jr/cadence-host-codex": patch
"@thomas-powers-jr/cadence-core": patch
---

`install --local` now writes hook commands the host's hook shell can run (phase 367). Before, win32 paths were written unquoted with backslashes, so under Git Bash every Cadence hook failed with `MODULE_NOT_FOUND`. The Claude Code adapter writes `node '<shim>' hook --core-cli '<core>'`, single-quoted (forward slashes on Windows), which Git Bash and PowerShell both run, and a path containing a space stays one argument. The Codex adapter writes the same form on Linux and macOS; on Windows, where Codex runs hooks through `cmd.exe`, it writes the paths unquoted with forward slashes and refuses a path containing a space or a `cmd.exe` special character. Both shims gain `--core-cli <path>`, which runs core with the shim's own node and no shell; it overrides `--cadence`. A path the form cannot carry is refused before anything is written. `cadence doctor` warns when a managed hook command in `.claude/settings.json` or `.codex/hooks.json` still holds a backslash path. The `npx` commands and an explicit `--cadence` are unchanged, except that the generated local shim path is now quoted too.
