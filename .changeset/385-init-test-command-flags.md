---
"@thomas-powers-jr/cadence-core": minor
---

`cadence init` takes two new flags. `--test-command <cmd>` writes its value as `verification.testCommand` in place of the command init derives from the repo, and `--test-glob <glob>` writes `verification.testGlobs` from its values in place of the derived globs, so an automated scaffold no longer needs `cadence config set` calls after init. Repeat `--test-glob` for more than one glob; a value is never split on commas, so a brace glob such as `src/**/*.{test,spec}.ts` stays whole. A command given by flag is stored as typed, and the init summary and the `--dry-run` preview show it by program only. A blank value for either flag, or either flag used with `--claude-md`, `--agents-md` or `--ci` (which never write `config.json`), is refused with exit 2. `cadence onboard` is unchanged: it never writes `config.json`, so set these fields there with `cadence config set`.
