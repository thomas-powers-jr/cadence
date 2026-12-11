# 367-01 — operator-PC verification (2026-12-10, Windows 11, Git Bash + Windows PowerShell 5.1)

Scratch project: `cadence init --name verify367 --preset solo --skip-host-wire`, then a raw
`node packages/host-claude-code/dist/cli.js install --local --no-commands` (not `setup-cp-live.sh`,
whose backslash rewrite hides this bug). Payload: `{"hook_event_name":"SessionStart","source":"startup"}`.

## Generated command (verbatim, from .claude/settings.json SessionStart)

```
node 'C:/Users/softw/projects/cadence/packages/host-claude-code/dist/cli.js' hook --core-cli 'C:/Users/softw/projects/cadence/packages/core/dist/cli/index.js'
```

## Git Bash (`bash -c "<command>"`) — exit 0

```
CADENCE session resumed.
Project: verify367
Loop position: IDLE
Active phase: (none — loop is IDLE)
Active draft: (none)
```

## PowerShell (`powershell.exe -NoProfile -Command "<command>"`) — exit 0

```
CADENCE session resumed.
Project: verify367
Loop position: IDLE
Active phase: (none — loop is IDLE)
Active draft: (none)
```

## Contrast: the pre-367 form under Git Bash

`node C:\Users\...\host-claude-code\dist\cli.js hook --cadence "node C:\Users\...\core\dist\cli\index.js"`:

```
node:internal/modules/cjs/loader:1568
  throw err;
  ^
```

## Which shell each host uses for hooks on Windows

- Claude Code (probe hook writing its parent process command line, `claude -p`, 2026-12-10):
  `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "node … ; if (-not $?) { … }"`.
  The rec's original failure was under Git Bash, so both shells occur.
- Codex: not observable headlessly — `codex exec` does not run project hooks until they are approved
  in an interactive session (docs/host-adapters.md). The independent Codex review
  (`367-01-CODEX-REVIEW-1.md`) cites Codex's hook runner source: `COMSPEC /C` on Windows, i.e. `cmd.exe`.

## cmd.exe measurements (2026-12-10, node `spawnSync(ComSpec, [...switches, command], { windowsVerbatimArguments: true })`)

Before the amendment, four forms of the Codex command were run with a `SessionStart` payload:

| Form | `cmd.exe /d /s /c` | `cmd.exe /d /c` |
|---|---|---|
| pre-367: `node C:\…\host-codex\dist\cli.js hook --cadence "node C:\…\core\dist\cli\index.js"` | exit 0, banner | exit 0, banner |
| single-quoted: `node 'C:/…/cli.js' hook --core-cli 'C:/…/index.js'` | exit 1, `MODULE_NOT_FOUND` | exit 1, `MODULE_NOT_FOUND` |
| unquoted forward-slash | exit 0, banner | exit 0, banner |
| double-quoted forward-slash | exit 0, banner | exit 0, banner |

So the single-quoted form, first built for Codex too, would have broken Codex hooks on Windows. Operator
decision (2026-12-10): Codex on win32 writes the unquoted forward-slash form.

## After the amendment: the real generated Codex command

`node packages/host-codex/dist/cli.js install --local --no-commands` in the scratch project wrote:

```
node C:/Users/softw/projects/cadence/packages/host-codex/dist/cli.js hook --core-cli C:/Users/softw/projects/cadence/packages/core/dist/cli/index.js
```

Run through `cmd.exe /d /s /c` and `cmd.exe /d /c`: both exit 0 and print

```
CADENCE session resumed.
Project: verify367
Loop position: IDLE
Active phase: (none — loop is IDLE)
Active draft: (none)
```

Not done: an interactive Codex session running the installed hook (needs the operator to approve the
project hooks); the form carries no quotes, so it does not depend on how Codex passes the string to
`cmd.exe`.
