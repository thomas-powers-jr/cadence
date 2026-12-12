# @thomas-powers-jr/cadence-checkpoint

A handoff-before-reset checkpoint for [Claude Code](https://claude.com/claude-code),
part of [CADENCE](https://github.com/thomas-powers-jr/cadence).

It adds three opt-in pieces to a Claude Code settings file:

- a **Stop hook** that asks for a CADENCE session handoff once context usage
  passes a threshold, before the context window fills and the session resets;
- a **SessionStart hook** that resets the checkpoint's state when a new session
  starts, and reports a reset that happened before the handoff was written;
- a **statusline sensor** that wraps your existing statusline command (or adds
  one if you have none) and records the context usage Claude Code reports.

Nothing is installed by `cadence init`. You install it yourself:

```bash
npm install -g @thomas-powers-jr/cadence-checkpoint
cadence-checkpoint hooks-install --settings <path>
cadence-checkpoint statusline-install --settings <path>
```

Install the package globally or as a devDependency, not through `npx`: the
installers write the bin's absolute path into the settings file.

See the [install guide](https://github.com/thomas-powers-jr/cadence/blob/main/docs/checkpoint-install.md)
for the full steps and for what the threshold measures.

## License

MIT
