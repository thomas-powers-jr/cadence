# @thomas-powers-jr/cadence-host-toolkit

## 1.82.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.82.0

## 1.81.1

### Patch Changes

- @thomas-powers-jr/cadence-types@1.81.1

## 1.81.0

### Patch Changes

- Updated dependencies [9e49b8a]
  - @thomas-powers-jr/cadence-types@1.81.0

## 1.80.1

### Patch Changes

- @thomas-powers-jr/cadence-types@1.80.1

## 1.80.0

### Patch Changes

- Updated dependencies [254a060]
  - @thomas-powers-jr/cadence-types@1.80.0

## 1.79.0

### Patch Changes

- fbbe486: Hook shims (phase 370) no longer crash when core exits before reading its stdin. The payload write then fails with a closed pipe (`EPIPE`, or `EOF` on Windows); the shims now ignore that and exit with core's own exit code instead of an unhandled-error stack trace and exit 1. Any other stdin write error prints one `hook shim:` line on stderr. The shared helper is `guardChildStdin` in the new `@thomas-powers-jr/cadence-host-toolkit/child-stdin` subpath.
- @thomas-powers-jr/cadence-types@1.79.0

## 1.78.0

### Patch Changes

- 9cd2178: `install --local` now writes hook commands the host's hook shell can run (phase 367). Before, win32 paths were written unquoted with backslashes, so under Git Bash every Cadence hook failed with `MODULE_NOT_FOUND`. The Claude Code adapter writes `node '<shim>' hook --core-cli '<core>'`, single-quoted (forward slashes on Windows), which Git Bash and PowerShell both run, and a path containing a space stays one argument. The Codex adapter writes the same form on Linux and macOS; on Windows, where Codex runs hooks through `cmd.exe`, it writes the paths unquoted with forward slashes and refuses a path containing a space or a `cmd.exe` special character. Both shims gain `--core-cli <path>`, which runs core with the shim's own node and no shell; it overrides `--cadence`. A path the form cannot carry is refused before anything is written. `cadence doctor` warns when a managed hook command in `.claude/settings.json` or `.codex/hooks.json` still holds a backslash path. The `npx` commands and an explicit `--cadence` are unchanged, except that the generated local shim path is now quoted too.
- Updated dependencies [06cced8]
  - @thomas-powers-jr/cadence-types@1.78.0

## 1.77.1

### Patch Changes

- Updated dependencies [b702571]
  - @thomas-powers-jr/cadence-types@1.77.1

## 1.77.0

### Patch Changes

- Updated dependencies [ed1489d]
- Updated dependencies [d9641c4]
- Updated dependencies [5c42c6f]
  - @thomas-powers-jr/cadence-types@1.77.0

## 1.76.0

### Patch Changes

- Updated dependencies [9f04fbe]
- Updated dependencies [075f663]
  - @thomas-powers-jr/cadence-types@1.76.0

## 1.75.0

### Patch Changes

- Updated dependencies [3307bd3]
  - @thomas-powers-jr/cadence-types@1.75.0

## 1.74.0

### Minor Changes

- 177445a: Claude Code compactions now leave a record (phase 345; rec-20261101-001). The Claude Code adapter installs a `PreCompact` hook that routes to a new `pre-compact` abstract event, forwarding the host's trigger (`auto` or `manual`) as `compactTrigger`. `cadence hook pre-compact` writes one machine-facts record to `.cadence/local/precompact/PRECOMPACT-<YYYYMMDDTHHMMSS.mmmZ>.md`: the trigger (JSON-quoted), the loop position and active phase, draft and spec, local git facts (no fetch), and the hook payload's field names, never their values. Only the newest five records are kept. The hook never writes stdout, never changes `state.json`, `STATE.md`, any `SESSION-*.md` handoff doc or any intelligence file, never creates `.cadence/`, and always exits 0 with one stderr line. The Claude Code shim also clamps a non-zero core exit to 0 for this event, through host-toolkit's new `resolveHookShimExit`, so a newer adapter running against an older core cannot block a compaction. When the newest record is newer than the freshest SESSION doc, the SessionStart banner and `cadence resume` print a `Pre-compaction record:` pointer line, and `cadence resume --json` carries an optional `precompactRecord` object `{ path, trigger, generatedAt }`. The types package gains `pre-compact` in `AbstractEventZ`, an optional `compactTrigger` on `HookContextZ` and `ExtractedPayload`, and an optional `precompactRecord` on `ResumeResultZ`; existing data keeps parsing. The Codex adapter keeps `PreCompact` unmapped.

  Upgrade notes:

  - Existing Claude Code installs lack the new `PreCompact` hook entry, so `cadence doctor`'s `host-hooks` check reports an error until you run `cadence doctor --fix --wire-host` (or re-run the Claude Code installer).
  - Projects initialized before phase 341 do not gitignore `.cadence/local/`. Add `.cadence/local/` to `.gitignore` so the records stay out of `git status` and out of commits.

### Patch Changes

- Updated dependencies [177445a]
- Updated dependencies [0613800]
  - @thomas-powers-jr/cadence-types@1.74.0

## 1.73.0

### Patch Changes

- Updated dependencies [c199079]
- Updated dependencies [650a4bd]
  - @thomas-powers-jr/cadence-types@1.73.0

## 1.72.0

### Patch Changes

- Updated dependencies [ec1b545]
  - @thomas-powers-jr/cadence-types@1.72.0

## 1.71.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.71.0

## 1.70.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.70.0

## 1.69.1

### Patch Changes

- @thomas-powers-jr/cadence-types@1.69.1

## 1.69.0

### Patch Changes

- 140815e: Fix Claude Code's subagent task-redundancy chain never receiving agent identity (phase 318). `routeHookEvent` extracted `agent_id`/`agent_type` from the hook payload but forwarded only `files`/`skill` to `cadence hook`, which reads camelCase `agentId`/`agentType` — so the SubagentStart baseline and its "do not redo" context, per-subagent touched-file tracking, and the SubagentStop safety net (both `warn` and `block` mode of `redundantWorkEnforcement`) silently never ran. Claude Code's subagent chain now receives agent identity. The Claude Code adapter's capabilities also now declare `agentIdentification: true`. The edit-time redundancy check was unaffected; Codex's agent identity is unchanged.
  - @thomas-powers-jr/cadence-types@1.69.0

## 1.68.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.68.0

## 1.67.3

### Patch Changes

- @thomas-powers-jr/cadence-types@1.67.3

## 1.67.2

### Patch Changes

- b1a79cc: Fix: `cadence doctor`'s `codex-hooks` check now verifies completeness, not just marker existence, closing the identical gap phase 295 fixed for `checkHostHooks` (Claude Code).

  `.codex/hooks.json` used to report `ok` on any single `_managedBy: "cadence"` marker anywhere in the document. It now checks every managed hook entry Codex's installer actually writes (`SessionStart`, `UserPromptSubmit`, `PreToolUse`/`PostToolUse` matched on `^apply_patch$`, `Stop`, `SubagentStop`) is present, failing with severity `error` and naming every missing entry when it isn't. The expected-hook list moved into `@thomas-powers-jr/cadence-host-toolkit` as `CODEX_EXPECTED_HOOKS` — the new single source of truth `packages/host-codex`'s installer builds its `desired` hook map from (no change to what it actually installs) — with core holding its own independently-duplicated copy (core cannot import host-adapter code), pinned against the toolkit original by a new drift test. Both `@thomas-powers-jr/cadence-core` and `@thomas-powers-jr/cadence-host-toolkit` now export `CODEX_EXPECTED_HOOKS` for that test.

- Updated dependencies [27770af]
  - @thomas-powers-jr/cadence-types@1.67.2

## 1.67.1

### Patch Changes

- @thomas-powers-jr/cadence-types@1.67.1

## 1.67.0

### Minor Changes

- d8d19ad: Fix: `cadence doctor`'s `host-hooks` check now verifies that every managed hook entry the Claude Code installer writes is actually present — completeness, not just marker existence. It previously passed as soon as any single non-stale `_managedBy: "cadence"` entry existed anywhere in `.claude/settings.json`, which let a genuinely partial install (missing the `PostToolUse` `Skill`-tool matcher, or the entire `SubagentStart` event) report `ok` indefinitely. That gap was measured live in this repo: `state.skillAudit.invoked` never populated because the `Skill`-tool hook never fired, and `runSkillAuditCheck` would hard-refuse any settle declaring a required skill — with `doctor` reporting everything healthy throughout (see phase 294, `rec-20260823-005`).

  `host-hooks` now reports `error` (escalated from `warning`) when one or more expected managed entries are missing, naming every gap specifically — not just the first. A managed entry that is present but references a stale, pre-rename npm scope is unaffected by this change and still reports `warning`, as before.

  The expected hook set is a single source of truth in `@thomas-powers-jr/cadence-host-toolkit` (`CLAUDE_CODE_EXPECTED_HOOKS`), which `install.ts` now builds its installed shape from directly. `@thomas-powers-jr/cadence-core` cannot import host-adapter packages, so it holds its own independent copy for the doctor check; a dedicated test in `@thomas-powers-jr/cadence-host-claude-code` (which depends on both) pins the two against each other so they cannot silently drift apart.

  `checkCodexHooks` (`.codex/hooks.json`) has the identical existence-only gap and is deliberately left unfixed in this change — Codex's expected hook shape differs genuinely (different event names, `apply_patch` matcher) and is out of scope here; the gap is filed as `rec-20260823-006`, its own follow-up recommendation, rather than silently left unaddressed.

  Closes `rec-20260823-005`.

### Patch Changes

- @thomas-powers-jr/cadence-types@1.67.0

## 1.66.0

### Patch Changes

- Updated dependencies [3be42f8]
- Updated dependencies [d295ceb]
  - @thomas-powers-jr/cadence-types@1.66.0

## 1.65.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.65.0

## 1.64.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.64.0

## 1.63.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.63.0

## 1.62.0

### Patch Changes

- Updated dependencies [abbde33]
  - @thomas-powers-jr/cadence-types@1.62.0

## 1.61.1

### Patch Changes

- @thomas-powers-jr/cadence-types@1.61.1

## 1.61.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.61.0

## 1.60.0

### Patch Changes

- Updated dependencies [3d99185]
- Updated dependencies [06d8790]
  - @thomas-powers-jr/cadence-types@1.60.0

## 1.59.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.59.0

## 1.58.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.58.0

## 1.57.0

### Patch Changes

- Updated dependencies [c582da3]
- Updated dependencies [4901a00]
- Updated dependencies [492a388]
  - @thomas-powers-jr/cadence-types@1.57.0

## 1.56.0

### Patch Changes

- Updated dependencies [ca61066]
- Updated dependencies [04a38d0]
  - @thomas-powers-jr/cadence-types@1.56.0

## 1.55.0

### Patch Changes

- @thomas-powers-jr/cadence-types@1.55.0

## 1.54.0

### Minor Changes

- 8b42ff4: Renamed the npm scope to `@thomas-powers-jr` across all five published
  packages, matching the GitHub org rename in #360. This is a rename of
  existing software on its existing 1.x version lineage, not a new product —
  consistent with the standing pre-v2.0.0 semver policy.

  The previously-published packages under the old scope are not deleted —
  they stay resolvable and get `npm deprecate`d with a pointer to the new
  scope, as a separate operator-run step after this release. See
  [docs/migration-npm-scope.md](../docs/migration-npm-scope.md) for the full
  migration path, including the exact `cadence doctor --fix --wire-host`
  command that repairs an existing consumer's host-adapter hook install.

  `cadence doctor`'s host-hooks and `cadence config explain`'s warnings both
  now distinguish a hook entry that's missing entirely from one that's
  present but still pointing at the old scope — previously both cases
  reported the same "not found" message, which was factually wrong for the
  second case.

### Patch Changes

- Updated dependencies [8b42ff4]
  - @thomas-powers-jr/cadence-types@1.54.0

## 1.53.0

### Patch Changes

- Updated dependencies [c27bcb0]
- Updated dependencies [5cc4085]
- Updated dependencies [7ddc72a]
- Updated dependencies [3b95218]
- Updated dependencies [cfe582a]
- Updated dependencies [bff35bf]
  - @manehorizons/cadence-types@1.53.0

## 1.52.0

### Minor Changes

- 127a06b: **BREAKING (engine floor): minimum supported Node.js raised from `>=20` to
  `>=22`.** Node 20 reaches its scheduled end-of-life in April 2026, and Phase
  238 retires the Node 20 CI/test leg across the monorepo (see
  `.cadence/phases/238-drop-node20-support/`) — these packages are no longer
  tested against, or guaranteed to work on, Node 20 or 21. Shipped as a minor
  bump rather than major, matching the precedent set by the Zod v3→v4 upgrade
  (`[1.4.0]`): no external adopters are affected at release time, and CADENCE
  is reserving its first major/2.0.0 release for when the full coupling of
  Cadence is complete.

  Every published package's `package.json` now declares
  `"engines": { "node": ">=22" }`. Consumers still on Node 20 or 21 should
  upgrade their Node.js runtime before installing or running any package at
  this version or later — by default, npm and pnpm only _warn_ on an
  `engines` mismatch (this repo does not set `engine-strict`), but CI
  pipelines or environments with `engine-strict` enabled will fail outright,
  and pipelines pinned to Node 20 should bump their Node version to keep
  using the `cadence` CLI, either host adapter, or
  `@manehorizons/cadence-types`.

### Patch Changes

- Updated dependencies [90e3ed9]
- Updated dependencies [127a06b]
- Updated dependencies [d7d4239]
  - @manehorizons/cadence-types@1.52.0

## 1.51.1

### Patch Changes

- 1f70e66: Extracts the logic host-claude-code and host-codex duplicated into a new
  shared package, `@manehorizons/cadence-host-toolkit`:

  - The hook-event routing algorithm's shape and the slash-command catalog
    (`COMMANDS`) now live in `host-toolkit/src/routing.ts`. Both adapters
    render their slash commands from this one catalog, which fixes a real
    drift bug: host-codex's local copy had silently lost `cadence-dispatch`'s
    `DISPATCH_DIALOGUE` body. Host-codex's own `mapEvent`/`extractPayload`/
    `routeHookEvent` stay local — its `apply_patch`-based extraction is
    genuinely different from host-claude-code's `file_path`-based extraction,
    not just duplicated; only the structurally-identical `RouteResult` type is
    shared.
  - `install.ts`'s managed-marker merge logic and `locate-self.ts` are also
    extracted into the toolkit, with one shared test suite; both adapters'
    own `install.ts`/`locate-self.ts` are now thin wrappers.
  - Core now enforces a new `HostCapabilities.agentIdentification` flag: a
    host that declares it cannot supply `agentId`/`agentType` (Codex, whose
    hook payload shape doesn't document one) causes core to notice loudly on
    stderr instead of silently behaving as if no subagent were involved.
    Codex's CLI now embeds its declared capabilities into the real hook
    payload it sends to `cadence hook`, so the check is live end-to-end, not
    just testable in isolation.

  No CLI-facing behavior, flags, or exit codes changed for either adapter —
  this is an internal dedup/extraction plus one new loud-notice-on-a-capability-
  gap fix, not a rewrite. `HostAdapter`'s public contract is unchanged.

- Updated dependencies [655663e]
- Updated dependencies [e05922e]
- Updated dependencies [1f70e66]
  - @manehorizons/cadence-types@1.51.1
