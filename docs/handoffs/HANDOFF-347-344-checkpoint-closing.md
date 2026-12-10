# HANDOFF — Phase 347 (output-tail redaction), phase 344 (verifier isolation), and the checkpoint closing decisions

**To:** Claude Code
**From:** Thomas, 2026-11-21
**Repo:** `thomas-powers-jr/cadence` @ `main` (`c1db1cc`, PR #610 merged)
**Baseline, verified 2026-11-21:** core `1.75.0`, 0 pending changesets, loop IDLE, latest phase `346`, phase number `344` still reserved and unbuilt. Ledger: 95 candidates, 11 `needs-decision`, 35 ready-for-spec. `packages/checkpoint` is private at `0.0.0`.

Pre-filled: **verify, don't retype.** If the tree disagrees with a fact here, the tree wins; say so in the report.

This supersedes the 2026-11-17 handoff's "next action" (phase 347 from `rec-20261113-001`, the dry-run review). The dry-run review is still wanted; it moves behind the two phases here. Order: **347, then 344.** Section 3 is operator work that runs alongside and gates nothing in sections 1–2.

---

## 1. Phase 347 — output-tail redaction: close the known shapes and give consumers a way to hide the tail

**Sources:** `rec-20261116-001` (high, code-review finding bypassed at the 346 settle) and `rec-20261117-002` (low, the remaining shapes plus the design question).

### 1.1 Verified premises

- `packages/core/src/verify/test-runner.ts:107-110`:
  - `SECRET_FLAG_RE` begins `(\s--?(?:…` and has flags `gi`.
  - `BASIC_AUTH_FLAG_RE` is `/(\s-u\s+)[^\s:]+:\S+/g`.
  - Both require a whitespace character before the flag and neither has a line-start alternative, so `--auth-token secret` or `-u user:pw` at the very start of a captured line is not redacted. The finding is true as filed.
- The other three shapes in `rec-20261117-002` I did **not** reproduce; each needs a failing test before it is believed:
  - a `/`-prefixed env token skipped by the path heuristic in `secretValues`;
  - a quoted JSON header, `{"Authorization":"Bearer x"}`;
  - short words of a multi-word passphrase under the 8-character word-piece minimum.
- **Where the tail goes.** `build-test-must-pass.ts:74,90-93` writes it to stderr. `notify/collect.ts` states the `build-test-bypassed` event never carries it, and the SUMMARY records only a line count (`dec-20261113-002`). So the exposure is stderr only: the operator's terminal, and any consumer that captures settle's stderr. Cadence Studio is such a consumer. This repo's own CI does not run settle.

### 1.2 Decision D-CF (operator; file before BUILD)

Phase 346 spent all three code-review attempts on successive redaction shapes. Pattern redaction cannot be made complete, and the rec says so. Decide how the phase ends that loop:

1. **Fix the four known shapes only.** Smallest change. The next reviewer finds a fifth.
2. **(Recommended) Fix the four shapes and add a way to hide the tail.** An additive config key (name it in the DRAFT; `verification.buildTestOutputTail: "show" | "hide"`, default `"show"`) so a consumer that captures stderr can turn the tail off and keep only `output tail: (hidden by config)` plus the line count. Docs state plainly that redaction is best-effort.
3. **Allowlist instead of denylist.** Show only lines matching a test-failure pattern. Strongest, but it changes what the 346 feature shows and needs its own corpus.

The reason for 2: best-effort is acceptable for a human at a terminal and is not acceptable for an automated consumer, and the hide setting gives that consumer a deterministic answer without redesigning the feature.

### 1.3 Acceptance criteria (numeric ids; adjust to the option taken)

1. Given a captured line that starts with `--auth-token secret`, when the tail is redacted, then the value is `[REDACTED]` and the flag name is kept. Same for `-u user:pw` at line start.
2. Given each of the three other shapes that its failing test proves real, then it is redacted. A shape whose test cannot be made to fail is recorded as "premise false" with the test kept as a regression pin, not silently dropped.
3. Given `--passWithNoTests` and the other existing false-positive fixtures, then output is byte-identical to 1.75.0 (the fix must not widen what is erased).
4. (Option 2) Given the hide setting, when a failing suite is bypassed, then stderr carries the hidden notice and the line count and no line of suite output.
5. (Option 2) Given the setting is absent, then behaviour equals 1.75.0 apart from ACs 1–2.
6. `docs/reference/config.md` and the `--allow-failing-build` rows in `commands.md` / `docs/cli.md` say the redaction is best-effort and name the setting (doc-test pair).

### 1.4 Rules for this phase

- **Tier `complex`**, Codex host, settle on the operator's PC.
- **The convergence trap is known in advance.** If code-review reports a *new* redaction shape beyond the four, stop and report it. Do not chase it inside the phase and do not bypass it on your own authority. Under option 2 the expected disposition is "file it; the hide setting is the answer for consumers who need certainty", but that is my call per finding, not a standing authorization.
- Word the DRAFT's objective so the claim under review is "these named shapes are redacted, redaction is documented as best-effort, and the tail can be hidden", not "secrets cannot leak".
- Promote `rec-20261116-001` to `shipped` in the phase commit. Promote `rec-20261117-002` only if all four shapes and its design question are closed; otherwise amend it to the residue.

## 2. Phase 344 — verifier isolation (`rec-20261030-010`), probe first

### 2.1 Verified premises

- `packages/core/src/verify/host-cli-client.ts:381-387`: the codex family spawns `exec --json --skip-git-repo-check [-m <model>] -`; the claude family spawns `-p --output-format json [--model <model>]`. Neither passes any isolation flag, and nothing sets `CODEX_HOME`.
- Studio measured the consequence for Codex: the verifier loads the user's MCP servers, plugins, hooks and a global `AGENTS.md`. Studio also found `--ignore-user-config` (codex-cli 0.162.1 or later) drops `config.toml` but not the global `AGENTS.md`.
- Unknown, and the reason the rec is `needs-evidence`: whether `CODEX_HOME=<empty dir>` keeps the global `AGENTS.md` out, and whether it breaks the Codex login.

### 2.2 Step 1 is a probe with no product code

Run from the operator's PC, plain terminal, with a canary: a global instruction file that says to print a fixed nonsense word. Record raw output for each cell.

| Family | Variant | Canary reached the child? | Login still works? |
|---|---|---|---|
| codex | as shipped | | |
| codex | `--ignore-user-config` | | |
| codex | `CODEX_HOME=<empty dir>` | | |
| codex | both | | |
| claude | as shipped | | |
| claude | `--setting-sources project` | | |
| claude | `--setting-sources project --strict-mcp-config` | | |

Studio's Phase 0 spike E found OAuth survives `--setting-sources project` for `claude -p`; re-measure rather than cite it. Check the installed CLI versions' `--help` for each flag before relying on its name.

### 2.3 Then build what the table supports

- For each family, pass the strongest variant that keeps login working. If an empty `CODEX_HOME` breaks the Codex login, do not ship it; ship `--ignore-user-config` alone and document the `AGENTS.md` residual in `docs/providers.md`.
- Record what isolation was applied in the SUMMARY's gate entry (an additive optional field), so a reader can tell an isolated review from an ambient one. Decide the field name in the DRAFT.
- `doctor` reports the isolation the configured binary will get.
- The verifier child still runs in the project directory, so project-level hooks still fire in it (the `rec-20260916-004` residual). That is out of scope; state it in the report.

**ACs (shape):**
1. Given the codex family, then the spawn args and env carry the chosen isolation, proven by an argv/env capture test with an injected spawn.
2. Same for the claude family.
3. Given a CLI too old to know the flag, then the verifier fails loudly, or under `verification.fallback: "refuse"` refuses; it never silently drops the isolation.
4. Given a settle with isolation applied, then the gate entry records it.
5. Existing host-cli fixtures stay green; tests still never call a real provider.

**Tier `complex`.** This is the spawn path every `strong` grade depends on. A negative probe result with partial isolation shipped is a complete outcome.

## 3. Checkpoint closing decisions (operator; not phases yet)

The arc has shipped design Phases 0, 0.4a, 1, 1.5, 2 (phase 331) and 3 (phase 336). It is not complete, and three things have drifted from the parent design without a decision saying so. Close each with a decision id.

**3.1 Live capture — do this first; it feeds the next three.** `REPORT-checkpoint-phase-3.md` still lists it as outstanding; the capture in that report was script-driven. In a scratch project with a low `--threshold`, one interactive Claude Code session, record raw: the first block, the synthetic re-block, the ceiling release, `/clear`, the `SessionStart` reset, and what the new session actually knows afterwards. Then let a second session run into **auto-compaction** with the phase-345 hook installed and keep the `PRECOMPACT-*.md` record: an auto-triggered PreCompact has never been observed (gap M10).

**3.2 D-CG — design Phase 4, guard or record.** The design said "block manual compaction unless settled; auto fails open". Phase 345 shipped a record in core that never blocks. `rec-20261101-002` holds the guard, needs-evidence. My recommendation: keep the record as the shipped behaviour, and decide the guard only from 3.1's auto-compaction capture. If the Stop gate reliably fires before auto-compaction, reject the guard; if compaction wins the race, promote it.

**3.3 D-CH — design Phase 5, rehydrate.** `session-start.ts` resets the machine and injects nothing, on the stated ground that core's own SessionStart hook already runs `cadence resume`. Whether that is enough is an empirical question 3.1 answers: after `/clear`, does the new session pick up the handoff it was just made to write? If yes, record Phase 5 as covered by core and close it. If no, the gap is a small phase (the one-shot reinject), not the full design.

**3.4 D-CI — ship path.** Today the only install is a manual `checkpoint hooks-install` from a private package. Options: publish it as a sixth package and keep install opt-in; or fold the install into `doctor --fix --wire-host` behind a flag. My recommendation: publish, opt-in, with `doctor` reporting whether the hooks are present, and no default-on until it has run on your own sessions for a few weeks. Core must still never import it.

**3.5 D-CJ — design Phase 6 (tmux reset, headless outer loop).** Recommend recording it as out of scope for this package: Studio's orchestrator already starts every phase clean from disk, which is the headless loop the design described.

When these five are filed, amend the parent design's roadmap inline ("As built / as decided"), so the document stops describing a plan that is no longer the plan.

---

## Standing rules

- Branch + PR, squash, one phase one commit, changeset on the feature PR.
- No `--allow-code-review-failure` without my explicit yes on the named finding.
- Numeric AC ids only. Tests never call a real provider.
- Settle on the operator's PC with `CADENCE_HOST_CLI_BIN=codex`; confirm `provider: "host-cli"` in the SUMMARY.
- A cloud-built phase will hit skill-audit-miss (`rec-20261117-001`). Expect it, record the bypass with a decision as in 345 and 346, and do not invoke the skill after the fact to satisfy the audit.
- Calendar: the picomatch audit exception (GHSA-fc5q-39xc-vjpf) expires **2026-12-31**. A release after that date fails `security-success` unless a patched picomatch has landed or the row is renewed.
- Session handoff before closing.

## Report back

1. 347: D-CF's option and decision id; each of the four shapes as "proven and fixed" or "premise false"; any new shape code-review raised and what was done with it; `assurance.overall`, providers, `gateBypasses` verbatim.
2. 344: the filled probe table with raw output; the variant shipped per family; the SUMMARY field name.
3. Section 3: the capture, and decision ids for D-CG through D-CJ as I file them.
4. Any premise here the tree contradicted.

## After these

`rec-20261113-001` (dry-run host-cli review that spends no attempt budget), then `rec-20261117-001` (skill-audit in sessions without hooks). Both reduce the bypasses that held 346 at `mixed`.
