# HANDOFF — Phase 367 (Windows hook paths), 368 (checkpoint Stop-gate silent passes), a release before 2026-12-31, 369 (ship the checkpoint package)

**To:** Claude Code
**From:** Thomas, 2026-12-10
**Repo:** `thomas-powers-jr/cadence` @ `main` (`f179ad8`, PR #650 merged — phase 366)
**Baseline, verified 2026-12-10:** core `1.77.1`; **2 pending changesets**, both `patch` (`skill-stamp-cap-open-slice`, `366-session-start-handoff-pointer`); loop IDLE; latest phase `366`. Checkpoint closing decisions are filed: D-CG `dec-20261210-001`, D-CH `-002`, D-CI `-003`, D-CJ `-004`. Settle rule: `dec-20261203-001`. `packages/checkpoint` is private at `0.0.0`. Ledger: 102 candidates, 5 high.

Pre-filled: **verify, don't retype.** If the tree disagrees with a fact here, the tree wins; say so in the report.

Order: **367 → 368 → release → 369.** After these: `rec-20261203-002` (enforce the settle rule), then `rec-20261030-001` (`--json` for the mutating commands).

---

## 1. Phase 367 — `host install --local` writes hook commands Git Bash cannot run (`rec-20261210-001`)

### 1.1 Verified premises

- `packages/host-claude-code/src/install.ts:47-51`:
  ```ts
  const base = opts.command ?? (local ? `node ${local.shimCli} hook` : 'npx @thomas-powers-jr/cadence-host-claude-code hook');
  const cadenceCommand = opts.cadenceCommand ?? (local ? `node ${local.coreCli}` : undefined);
  const command = cadenceCommand ? `${base} --cadence "${cadenceCommand}"` : base;
  ```
  The paths are interpolated unquoted.
- `packages/host-toolkit/src/locate-self.ts:28-32` builds `shimCli` and `coreCli` with `resolve`, which yields backslashes on win32.
- The rec records the reproduction (operator PC, 2026-12-10): under Git Bash the backslashes are eaten, `node` gets `C:Users…`, and every Cadence hook in that project fails with `MODULE_NOT_FOUND`. A path containing a space breaks the same way on every OS.
- `packages/checkpoint/src/install.ts:316-324` already solves this for its own hooks: `wrapperPrefixFor` converts to forward slashes, refuses a path containing a quote or newline, and emits `node '<path>'`.

**Not verified by me:** whether `packages/host-codex/src/install.ts` has the same interpolation. Check it first; if it does, it is in scope.

### 1.2 Shape

- One shared helper in `host-toolkit` (both adapters depend on it; core never does) that turns an absolute path into a shell-safe token: forward slashes, single-quoted, refusing a path that contains a quote or newline with a named reason. Before writing it, run `deja_find`: `wrapperPrefixFor` is the existing equivalent, but `checkpoint` must not become a dependency of the adapters, so the helper lives in the toolkit and checkpoint may adopt it later (out of scope here).
- The inner `--cadence "<command>"` is a quoted string that itself contains a path. Decide the nesting in the DRAFT and prove it under both shells; do not assume.
- An install that already wrote the broken form is repaired by re-running the install (the managed-marker merge replaces the entry). Add a `doctor` finding that recognises a managed hook command containing a backslash path and names the fix.

### 1.3 Acceptance criteria (numeric ids)

1. Given win32-style resolved paths, when `installHooks` runs with `local`, then the written command contains no backslash and each path is single-quoted.
2. Given a path containing a space, on any OS, then the written command still parses as the intended argv (prove by splitting it the way a POSIX shell does, with an injected splitter or a fixture table).
3. Given a path containing a single quote or newline, then the install refuses with a named reason and writes nothing.
4. Given a `settings.json` holding the old unquoted managed entry, when the install runs again, then the entry is replaced, not duplicated.
5. Given a managed hook command with a backslash path, then `doctor` reports it and suggests re-running the install.
6. The non-`local` (`npx …`) command is byte-identical to today's.

**Tier:** this is installer code, not a gate; standard tier is acceptable under `dec-20261203-001`. It must be **verified on the operator PC** under Git Bash and PowerShell before settle, with the generated command and the hook's real output in the report, because the dev box is where it broke.

## 2. Phase 368 — two silent passes in the checkpoint gate (`rec-20261210-003`, `rec-20261203-001`)

### 2.1 Verified premises

- `packages/checkpoint/src/stop-gate.ts`, `decideArmed`: a block for an invalid doc runs `armed → written → armed`, and re-entering `armed` resets `machine.since`. `newestHandoffAfter` (line 591-594) skips any candidate whose `mtimeMs` is not strictly greater than `since`. So on the next stop an unchanged invalid doc is invisible, the gate takes the no-doc branch, the chain never reaches the ceiling, and `forced` / `lastForcedAt` are never written. Settle's `checkpoint-force-released` anomaly (`dec-20261022-002`) therefore cannot fire for this case.
- `packages/checkpoint/src/session-start.ts`, `walkToIdle`: from `armed` it takes the guarded `armed → idle` edge and prints nothing; `transitionStore` writes stderr only on a refusal. When auto-compaction wins the race against the Stop gate, an owed handoff disappears with no notice. The live capture on 2026-12-10 observed an auto-triggered PreCompact, so this race is real, not hypothetical.

I read the `since` comparison and the reset branch; I did not trace every edge of `decideArmed`. The first task is a failing test for each behaviour.

### 2.2 Shape

- **Ceiling:** an unchanged invalid doc still counts. Either compare against the arming time of the whole chain, or remember the diagnosed doc's path and mtime in the store's extras; choose in the DRAFT and record why. The block count must survive the `written → armed` re-entry.
- **Reset:** when the walk starts from `armed`, print one stderr line naming the source (`compact`, `clear`, `startup`) and that a handoff was owed and not written, pointing at the newest `.cadence/local/precompact/` record when one exists. Record it in the store's extras so a later read can tell a reset-from-armed from a clean one. Never block; never write stdout.
- Decide in the DRAFT whether a reset-from-armed should also feed settle's anomaly seam the way a force-release does. My view: yes, it is the same fact (a handoff was owed and the session moved on without it), but it is your decision; if yes it is one more core touch and must be listed in `files:`.

### 2.3 Acceptance criteria (numeric ids)

1. Given `armed` and an invalid handoff doc left unchanged across N stops (N = ceiling), then the N-th stop releases with the ceiling `systemMessage` and writes `forced`, `forcedAt` and `lastForcedAt`.
2. Given the same doc is edited but still invalid between stops, then behaviour is unchanged from today (regression pin).
3. Given the doc becomes valid on any stop, then the gate settles and no force-release is recorded.
4. Given `SessionStart` with a reset source and the machine at `armed`, then exactly one stderr line is printed naming the source and the owed handoff, stdout is empty, and the extras record the reset-from-armed.
5. Given the same from `settled` or `idle`, then nothing is printed (no new noise on the clean path).
6. Given a precompact record newer than the arming time, then the notice names its path; given none, the notice omits it.
7. Every path still exits 0 when the store cannot be written.

**Tier `complex`, settled on the PC with Codex.** This is a gate; `dec-20261203-001` applies even though `packages/checkpoint/` is not in the rule's path list. Say so in the DRAFT, and file a one-line amendment to `rec-20261203-002` adding `packages/checkpoint/src/` to its default paths.

## 3. Release, before 2026-12-31

- Two `patch` changesets are pending; 367 and 368 add theirs. Cut the release with `.claude/skills/release-cut/SKILL.md`, steps 3 and 6 included. Do not write a version number into docs before the release phase.
- **The picomatch audit exception (GHSA-fc5q-39xc-vjpf) expires 2026-12-31.** Check for a patched picomatch first. If one exists, raise the `pnpm.overrides` floor and retire the row in `docs/security/audit-exceptions.md`. If none exists, renew the row with a new date and the same dev-only reasoning, in its own PR. Either way this is done before the release PR, so `security-success` is green on a date-independent basis.
- Release notes lead with the checkpoint fixes only if 368 is in the cut; otherwise with the handoff pointer (366).

## 4. Phase 369 — ship the checkpoint package (D-CI, `rec-20261210-004`)

Depends on 368: do not publish a gate with a known silent pass.

### 4.1 Decisions for Thomas (file before DRAFT)

- **D-CK: the public package name.** `packages/checkpoint/package.json` says it is not yet publicly named. The scoped pattern suggests `@thomas-powers-jr/cadence-checkpoint`. Check npm for the name before settling it.
- **D-CL: the `used_percentage` unit question** left open in the evidence on PR #647. If the sensor's threshold could be off by a factor of 100, that is a blocker for publishing and gets resolved (with a measured reading) before the DRAFT, not inside it.

### 4.2 Scope

- Flip `private`, set the lockstep version, add the package to the Release workflow, `docs/release.md`, the release-integrity step and CLAUDE.md's package table (five published becomes six; a doc test asserts the count, so fix the pair).
- Install stays opt-in: `checkpoint hooks-install` / `statusline-install`. Nothing in `cadence init` or `--wire-host` installs it.
- `doctor` reports whether the checkpoint Stop hook, SessionStart hook and statusline sensor are present. Core reads `settings.json`; **core never imports the checkpoint package.**
- One install page in the docs, routed in `website/scripts/routes.mjs` (the Docs workflow refuses unrouted links).
- Record in DESIGN.md that default-on is "not yet", with the trigger from D-CI.

### 4.3 Acceptance criteria (shape; numeric ids)

1. `pnpm pack` of the package contains its bin and dist and no test fixtures; `npm publish --dry-run` succeeds.
2. A project with the hooks installed reports all three as present in `doctor --json`; a project without reports them absent, at info severity, never as a failure.
3. A doc test asserts the published-package count and names against `pnpm-workspace.yaml` and each `package.json`.
4. Dependency direction is asserted: no import of the checkpoint package from `packages/core/src`.
5. The Release workflow's integrity step covers six packages.

**Tier `complex`, PC settle.** It changes the release surface.

---

## Standing rules

- Branch + PR, squash, one phase one commit, changeset on the feature PR.
- `dec-20261203-001`: gate-changing phases settle at tier `complex` on the PC with Codex. Cloud settles are for docs and test-only work. Phase 366 settled `mixed` in the cloud; do not repeat that for 368 or 369.
- No `--allow-code-review-failure` without my explicit yes on the named finding. Ask explicitly for each skill-audit bypass, as in 363–365.
- Merge `main` early when two phase branches are open: decision ids have collided across parallel branches.
- Numeric AC ids only. Tests never call a real provider.
- Session handoff before closing.

## Report back

1. 367: whether host-codex was affected; the generated command verbatim; the hook's output under Git Bash and under PowerShell on the operator PC.
2. 368: the ceiling mechanism chosen and why; the anomaly decision; the seven AC results; providers and `assurance.overall`; `gateBypasses` verbatim.
3. Release: the picomatch outcome (patched or renewed, with the PR); `npm view` for every published package; the triage of old-version references.
4. 369: decision ids for D-CK and D-CL; the dry-run publish output; the `doctor --json` checkpoint block.
5. Any premise here the tree contradicted.

## After these

- `rec-20261203-002`: turn the settle rule from a decision into a `draft check` warning and a recorded settle notice. Until it lands the rule is enforced only by review, which is how 349–362 happened.
- `rec-20261030-001`: `--json` for the mutating commands. Studio's refusal classifier is still matched to 1.71.0's stderr wording, and its template is pinned there; this is what lets Studio follow core releases without re-proving regexes each time.
