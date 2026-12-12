# Install the checkpoint

The checkpoint asks a Claude Code session to write a handoff before its
context runs out. It is a separate package,
`@thomas-powers-jr/cadence-checkpoint`, with one binary, `cadence-checkpoint`.
It has three parts:

- **A statusline sensor.** It wraps your `statusLine.command`. Each time
  Claude Code refreshes the status line, the sensor records how full the
  context is in `.cadence/checkpoint/reading.json`, then runs your own status
  line command unchanged.
- **A Stop hook** (`cadence-checkpoint stop-gate`). When the latest reading
  is at or above the threshold (default 70), it blocks the session and
  asks for a `cadence handoff` doc. It lets the session go once a valid
  handoff doc is written. After a few blocks in a row (the ceiling, default
  3) it lets the session go anyway and records that it did.
- **A SessionStart hook** (`cadence-checkpoint session-start`). After
  `/clear`, `/compact` or a fresh start it resets the checkpoint, so the next
  session can be checked again.

## It is opt-in

Nothing installs the checkpoint for you. `cadence init`, `init --wire-host`
and `doctor --fix` never touch it. You install it by hand with the two
commands below, and only in the settings files you choose. Default-on install
is not planned until it has run on the operator's own sessions for a few
weeks (see `DESIGN.md`).

## Install the package

Install it globally or as a devDependency of your project:

```bash
npm install -g @thomas-powers-jr/cadence-checkpoint
# or, per project:
npm install --save-dev @thomas-powers-jr/cadence-checkpoint
```

With a devDependency the binary is not on your PATH, so run it as
`pnpm exec cadence-checkpoint ...` or `./node_modules/.bin/cadence-checkpoint ...`
in the commands below.

Do not run it with `npx` without installing it first. The installers write
the binary's absolute path into your settings file
(`node '<path>/bin/checkpoint.cjs' ...`). An uninstalled `npx` run lives in a
temporary cache, so that path can disappear and the hooks would then fail.

For the same reason, a later upgrade or move of the package can change the
path. After one, run `hooks-install` again (it replaces its old entries;
pass the same `--threshold` and `--ceiling` again, or they return to the
defaults).
`statusline-install` refuses a command it has already wrapped, so fix the
path in `statusLine.command` by hand.

## Wire it into Claude Code

Both installers need `--settings <path>`, and the file must already exist.
Use the project's `.claude/settings.json`, its `.claude/settings.local.json`,
or your user-level `~/.claude/settings.json`. The path the installers write
belongs to your machine, so prefer a file you do not commit:
`.claude/settings.local.json` or `~/.claude/settings.json`.

```bash
cadence-checkpoint hooks-install --settings .claude/settings.local.json
cadence-checkpoint statusline-install --settings .claude/settings.local.json
```

- `hooks-install` adds the Stop and SessionStart entries, tagged
  `_managedBy: "cadence-checkpoint"`. It leaves Cadence's own hook entries
  and your entries alone. Pass `--threshold <pct>` or `--ceiling <n>` to
  change the defaults; they are written into the Stop hook's command. It
  rewrites the file as 2-space JSON; your entries keep their content and
  order.
- `statusline-install` wraps your existing `statusLine.command` (or adds a
  sensor-only one if there is none) and changes nothing else in the file.
  It refuses a command that needs a shell (pipes, redirections and the
  like); move such a command into a script first and point
  `statusLine.command` at that script.

`cadence doctor` has a `checkpoint-hooks` check that reports whether the
Stop hook, the SessionStart hook and the statusline sensor are installed in
any of those three files (the user file is read from `CLAUDE_CONFIG_DIR` when
that is set). If you put the statusline sensor in your user file but the hooks
only in some projects, doctor warns "partly installed" in the other projects;
that is expected.

To remove the checkpoint, delete the `cadence-checkpoint` hook entries and
restore your original `statusLine.command` (the part after
`statusline --`), or delete `statusLine` if the installer added it.

## What the threshold measures

The threshold is compared with `used_percentage`, the number Claude Code
sends to the status line.

- From Claude Code 2.1.336 on, `used_percentage` is the session's input
  tokens as a percentage of the **auto-compact window**: the point where
  Claude Code compacts on its own, not the full context window. A threshold
  of 70 therefore fires at 70% of the way to auto-compact.
- Before 2.1.336, or when auto-compact is off, it is a percentage of the
  full context window.
- Early in a session Claude Code can send no `used_percentage` at all. Only
  then the checkpoint uses a fallback: input tokens divided by the full
  context window size. With auto-compact on, that fallback reads lower than
  the real distance to auto-compact.
- A `used_percentage` of 0, as right after `/compact`, counts as unknown:
  the checkpoint neither uses the fallback nor blocks.
