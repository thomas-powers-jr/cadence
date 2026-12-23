# Milestones

> Version → phase mapping. ROADMAP.md is the substance; this file is the index.

## Shipped

### v0.1.0 — Initial KEEL release
Phases 1–11 under the KEEL name. Host-codex archived to `keel-codex-archive` tag at Phase 11.

### v0.2.0-rc.1 — Rename
- **Phase 12** — KEEL → CADENCE source rename (packages, state dir, CLI).

### v0.3.0 — Behavioral verifier hybrid + anomaly notify (2026-05-14)
- **Phase 13** — Profile system foundation.
- **Phase 14** — Test-coverage proof gate (F5 resolved).
- **Phase 15** — `--deep` independent verifier agent (F6 resolved).
- **Phase 16** — `--interactive` human-verdict walker.
- **Phase 17.1** — Anomaly notify transport (stderr/file/none).
- **Phase 17.2** — Hook-side `files-outside-boundary` + `status anomalies` reader.
- **Phase 17.3** — `AnomalyEvent.ts` + live `--since` filter.
- **Phase 18.1** — F2 physical KEEL → CADENCE rename rollout.
- **Phase 19.1** — F4 webhook transport.
- **Phase 20.1** — F5 + F6 deferred-item strikethrough.
- **Phase 21.1** — auto × complex soft cap (M2 shipped).
- **Phase 22.1** — Release ceremony.

### v0.4.0 — Cheap gates + telemetry truth
- **Phase 23.1** — DRAFT-read mtime gate.
- **Phase 23.2** — coherence-warn anomaly emission.
- **Phase 23.3** — loop-violation anomaly emission.
- **Phase 23.4** — skillAudit wiring (invoked tracking).

### v0.5.0 — Medium gates
- **Phase 24.1** — Manual approve gate (interactive Y/N).
- **Phase 24.2** — Per-task verifier gate.
- **Phase 24.3** — Code-review verifier gate.

### v0.6.0 — Expensive gates
- **Phase 25.1** — plan-review verifier gate.
- **Phase 25.2** — security-audit verifier gate.

### v0.7.0 — Operator ergonomics
- **Phase 26.1** — `cadence init` UX polish.
- **Phase 26.2** — CLAUDE.md scaffold.
- **Phase 26.3** — `status anomalies --tail/--follow`.

### v0.8.0 — CI
- **Phase 27.1** — GitHub Actions tests-on-PR (Node 20 + 22 matrix).

### v1.0.0 — Feature-complete (2026-05-15)
- **Phase 28.1** — Cut v1.0.0 release. DESIGN.md §4.1 gate universe fully shipped.

### v1.1 milestone work (delivered, NOT separately tagged — see v1.1.0 below for the tagged release)
The v1.1 milestone bundle (Phases 29.x → 33.1) shipped reversibly but was never cut as its own tag. See ROADMAP.md §v1.1.0 sections for the substance.
- **Phase 29.x** — Shakedown (foreign-repo dogfood, expensive-gate live exercise, TTY exercise, remediation).
- **Phase 30.1 / 33.1** — Publish pipeline (reversible proof via ephemeral verdaccio; metadata hardened on 3 publishable packages; `@cadence/testkit` → private).
- **Phase 31.1** — User-facing docs (`docs/` guide + CLI-reference drift guard).
- **Phase 32.1** — Test infra (shared `vitest.shared.ts`, `tempRepo` rmdir retry; reverted per-test band-aids).
- **Phase 32.2** — Lint registration.
- **Phase 34.1** — Required-skill gate (resolves the deferred 23.4 question).
- **Phase 35** — Review-convergence primitive.
- **Phase 36** — `spec` stage (pre-DRAFT IDLE→SPEC).
- **Phase 37** — Codereview convergence.
- **Phase 38** — `spec-draft` autoseed.

### v1.1.0 — Praxis: strategic-intelligence layer (2026-05-26)
The first post-v1.0 named tag. 225 commits across 33 numbered slices on `praxis-intelligence-ledger`; merged to main as commit `e34be04`, tagged `v1.1.0`. Praxis sits ABOVE the CADENCE loop — the engine stays Praxis-unaware (no `state.json`/`STATE.md` touch, no phase-side metadata, no loop transition changes). Architecture: Approach A loose coupling, locked in Slice 34's upstream design doc.

Praxis used a different planning surface (`docs/superpowers/specs/`) than the CADENCE-engine `.cadence/phases/` indexed elsewhere in this file. Slice numbering is internal to the Praxis branch.

- **Slices 4–18** — Ledger surfaces: recommendation/assumption/decision/evidence add+list+show; bucket-partitioned MD renders; transition matrices (validate/reject/reopen on assumptions; supersede/rescind/reactivate on decisions); status-annotated link bullets in `RECOMMENDATIONS.md`.
- **Slices 19–22** — Intelligence admin: `cadence intelligence reconcile/stats/audit` with 6 baseline finding kinds (broken-link + orphan-subject).
- **Slices 23–27** — List ergonomics round one: `--filter-status`, `--filter-rec`, `--filter-text`, `--limit`, `--offset`, `--reverse` on all three list commands.
- **Slice 28** — `Decision.supersededBy` FK with cycle detection (`decision supersede --by`).
- **Slice 29** — `cadence decision graph <id>` ASCII viewer.
- **Slice 30** — `intelligence audit` stale-supersededby finding kind.
- **Slice 31** — `Decision.supersedes` derived inverse-link backfill.
- **Slices 32–33** — List ergonomics round two: `--include-untied` (decision only), `--filter-regex`.
- **Slice 34** — Upstream design doc for rec↔phase linkage (no code; design slice).
- **Slice 34.1** — `cadence recommendation convert <recId> --to-phase <phaseId>` transition + `convertedToPhaseId` schema field + detail-render bullet.
- **Slice 34.2** — `intelligence audit` stale-converted-phase finding kind (8th audit kind).

Test count: `@cadence/core` 1034, `@cadence/types` 124 (up from ~620 and 80 at v1.0.0 respectively).

Deferred at v1.1.0 — disposition (reconciled 2026-06-01): Slices 34.3, 34.4, 35 (`--sort-by`), 36 (`--filter-text-exact`), 37 (`--filter-regex-flags`), 38 (`--filter-kind` on audit) **all shipped** (see the v1.1.1 section below). Only graph-viewer optimization (Slice 39) was **not done** — closed as won't-do (`311426a`).

### v1.1.1 — Praxis polish (2026-05-27 tag; Slices 37–38 land just after)
Six post-v1.1.0 Praxis polish slices on the three list commands + the rec→phase promotion flow. **Recorded on the Praxis surface** (`docs/superpowers/{specs,plans}/`) — Praxis slices do not use `.cadence/phases/` (per the v1.1.0 note above). All shipped to `main` with full design + plan + feat + docs commits; folded into the public npm `1.1.1` publish (2026-05-30). The git tag `v1.1.1` (`eed08ec`, 05-27) covers Slices 34.3/34.4/35/36; Slices 37–38 landed 05-27→05-28 just after the tag.

- **Slice 34.3** — `cadence spec/draft new --from-rec <recId>` one-shot rec→phase promotion.
- **Slice 34.4** — `cadence recommendation list --filter-converted-to <phaseId>` reverse-lookup.
- **Slice 35** — `--sort-by <key>[:desc]` on the three list commands (17 sortable keys).
- **Slice 36** — `--filter-text-exact <str>` whole-field equality on the list commands.
- **Slice 37** — `--filter-regex-flags` on the list commands (after the v1.1.1 tag).
- **Slice 38** — `--filter-kind` on `intelligence audit` (after the v1.1.1 tag).
- **Slice 39** (graph-viewer optimization) — **won't-do**, closed `311426a`. (Distinct from CADENCE-engine *Phase* 39 / gate extraction.)

### v1.2.0 — Feature expansion (superpowers-inspired) (2026-05-17; COMPLETE)
Per ROADMAP entry-point note: #6 → #2 → #1 → #4 → #1b shipped; #3/#5 parked (host-agnostic-anchor conflict). v1.2 feature-expansion track has no non-parked work remaining. The constituent phases (34.1, 35, 36, 37, 38) are also indexed in the "v1.1 milestone work" block above; this entry records the v1.2 feature-expansion track as a whole. Never cut as its own npm tag — folded into the 2026-05-30 publish (see v1.4.0 note).

### v1.3.0 — Architecture deepening (2026-05-29; artifacts backfilled 2026-06-01)
**Status: ✓ Delivered.** All twelve phases below shipped on `main` as paired `docs(planning)` + `feat(core)` commits on 2026-05-29 (full turbo gate green at every commit). They were built through the superpowers design→plan→feat workflow and **never run through CADENCE's own settle ceremony** — so the `.cadence/phases/39–44` artifacts were **reconstructed retroactively on 2026-06-01** from the commits (each SUMMARY carries a backfill marker). The code rode into the 2026-05-30 npm `1.1.1` publish. See `.cadence/RECONCILIATION-2026-06-01.md`.

Source: `/tmp/architecture-review-20260525-103233.html` (6-candidate review run on 2026-05-25 against `praxis-intelligence-ledger` branch via the `improve-codebase-architecture` skill); **pressure-tested + revised 2026-05-29** (registry endgame, total enum coverage, `checks/` split, ctx ports — see ROADMAP.md anchor decisions). Theme: pull policy out of CLI commands into reusable deep modules; collapse adapter farms into one generic factory; close half-leaking seams. No new user-facing features.

- **Phase 39.1** — Lift coverage **+ deep-verify** gates out of `settle.ts`; define the registry-ready `SettleContext`/`GateResult`/`GateImpl` shape + verifier/emit ports (shape-defining).
- **Phase 39.2** — Lift the remaining enum gates (`structural-verifier`, `build-test-must-pass`, `draft-read`) for total registry coverage; `anomaly-notify` stays a `ctx.shouldNotify` flag.
- **Phase 39.3** — Lift interactive AC-walker out of `settle.ts`.
- **Phase 39.4** — Lift code-review gate (+ convergence sidecar) out of `settle.ts`; emit via `ctx.emitUnconverged`.
- **Phase 39.5** — Lift security-audit gate out of `settle.ts`.
- **Phase 39.6** — Lift skill-audit **check** into `checks/` (not a `Gate` enum member; outside the registry).
- **Phase 39.7** — Lift draft + build command gates (`approve`, `plan-review`, `coherence`, `per-task-verify`); `draft.ts` is 506 LoC.
- **Phase 40.1** — Verifier factory consolidation (6 factories → 1 generic + 6 thin bindings); behind the `ctx.verifier` port.
- **Phase 41.1** — `StateBackend.commit(state)` seam (closes the ~13-site two-step across ~7 files).
- **Phase 42.1** — `emitUnconverged` notify spine (3 emitters → 1 spine + 3 payloads); pure swap behind the `ctx.emitUnconverged` port.
- **Phase 43.1** — Drain boundary **check** from `handlePreToolEdit` into `checks/` (depends on 39.x).
- **Phase 44.1** — Engine-driven gate registry: settle dispatches by iterating `effectiveGateSet().gates` over an exhaustive `Record<Gate, GateImpl>` (depends on all enum-gate impls).

## Planned

### v1.4.0 — Public release (DELIVERED 2026-06-02; renumbered from v1.2.0 on 2026-05-25)
The first publish happened ahead of plan and out of band on **2026-05-30** (repo public + `@manehorizons/cadence-{core,types,host-claude-code}@1.1.1`; scope renamed `@cadence/*` → `@manehorizons/cadence-*` first, old scope never published so no consumer broke). The version-hygiene remainder closed **2026-06-02** via phase `45-public-release` (DRAFT 45-01). All items done:
- ✓ Real public-npm publish — `@manehorizons/cadence-{core,types,host-claude-code}@1.4.0` published 2026-06-02 via `release.yml` CI.
- ✓ **Version hygiene** — bumped `1.1.1 → 1.4.0` (first published version matching `main`); annotated git tag `v1.4.0` cut at the published commit (`fbbcf91`). The earlier `1.1.1` was left as-is (fix-forward, not churned).
- ✓ npm provenance — published with `--provenance` (OIDC in `release.yml`); `slsa.dev/provenance/v1` attestation confirmed on npm.
- ✓ changesets adoption — `@changesets/cli` + `.changeset/config.json` (access public, testkit ignored) for future releases.
- ✓ `@manehorizons/cadence-testkit` — re-decided: **stays private** (no external demand yet).
- Note: zod `^3 → ^4` shipped as a public-API-affecting dependency change, documented in CHANGELOG `[1.4.0]`.

### v1.5.0 — Session continuity (DELIVERED 2026-06-03)
First feature release after the v1.4.0 version-hygiene publish. `@manehorizons/cadence-{core,types,host-claude-code}@1.5.0` published to npm 2026-06-03 via `release.yml` (provenance); `package.json` bumped `1.4.0 → 1.5.0` via changesets; annotated tag `v1.5.0` cut at the published commit (`60ef475`).
- ✓ **`cadence handoff` / `cadence resume`** — session-continuity commands, built through CADENCE's own loop as phase `46-handoff-resume` (27 ACs). `handoff` scaffolds `.cadence/handoff/SESSION-<date>.md` with loop state, read-only git facts, and the context-handoff packet pre-filled; `resume` is a read-only replay of the freshest handoff + live context. Adds `/cadence-handoff` + `/cadence-resume` host slash commands (host command count 9 → 11). `readGitFacts` is core's first read-only git shell-out.
- ✓ **Boundary-check path normalization** — phase `47-boundary-path-fix`. `runBoundaryCheck` gains an optional `root`; absolute touched paths are relativized before comparison against relative DRAFT `files:` declarations, eliminating `files-outside-boundary` false positives (surfaced dogfooding phase 46).
- PRs #13 (boundary fix) and #14 (handoff/resume) merged 2026-06-03; full gate green; CHANGELOG `[1.5.0]`.

### v1.6.0 — Ergonomics + ideation (DELIVERED 2026-06-04)
Bundles the work that landed on `main` after the `1.5.1` onboarding patch. `@manehorizons/cadence-{core,types,host-claude-code}@1.6.0` published to npm 2026-06-04 via `release.yml` (provenance); version bumped `1.5.1 → 1.6.0` (lockstep) via changesets (PR #27, commit `dd3aa93`); annotated tag `v1.6.0` cut at the published commit.
- ✓ **`/cadence-scout`** — twelfth host slash command (count 11 → 12): a divergent→convergent ideation dialogue that lands survivors as Praxis recs via `cadence recommendation add`. Host-side only, zero core change. Phase `53-cadence-scout`, PR #26.
- ✓ **`cadence init --preset`** rename — `--profile` demoted to a deprecated still-working alias. Phase `52-preset-flag-rename`, PR #24.
- ✓ **Cross-platform CI complete** — Ubuntu + macOS + Windows × Node 20/22. Phases `49-cross-platform-ci` / `50-windows-ci-leg`; the residual `windows-latest` timeout-shadowing flake fixed in PR #25.
- ✓ **Documentation portal** — Astro + Starlight site live at <https://manehorizons.github.io/cadence/>. Phase `51-docs-portal`, PRs #22/#23.
- CHANGELOG `[1.6.0]` (and a backfilled `[1.5.1]`).

> **Point releases v1.7.0–v1.12.0** (2026-06-04 → 06-05) shipped without separate
> named-milestone entries here — each cut via changesets + `release.yml` with
> provenance: `1.7.0` (`doctor` + `recommendation promote` + `install --local`
> fix), `1.8.0` (`mcp serve`), `1.9.0` (drift-decided `resume`), `1.10.0`
> (versioned **host-adapter contract** in `cadence-types`, phase 60 — the enabler
> for the milestone below), `1.11.0` (scout-session grouping + `init` first-loop
> nudge), `1.12.0` (`cadence tutorial` + `cadence explain`). Phases 56–64 form a
> de-facto **adoption & onboarding** arc, now complete.

### v1.13.0 — Multi-host reach: Codex adapter (DELIVERED 2026-06-06)
**Outcome:** shipped to npm with provenance (tag `v1.13.0`, `cd775ce`) across phases
65–69, all settled. The contract **held at v1 — no bump needed**: `ExtractedPayload`
expressed Codex's multi-file `apply_patch` paths via `extractPayload`, so the
"second consumer might force v2" risk resolved in v1's favor (the portability
proof). The new package versioned in **lockstep at `1.13.0`** (not independent
`0.1.0`); the other three public packages carried alignment bumps only.

First consumer of the phase-60 host-adapter contract (`ADAPTER_CONTRACT_VERSION = 1`).
Ships a second published package, `@manehorizons/cadence-host-codex`, that
`satisfies HostAdapter` for the OpenAI **Codex CLI**. Codex's hook lifecycle is a
near-structural clone of Claude Code's (same stdin-JSON shape — `tool_name`,
`tool_input`, `hook_event_name`, `cwd`; same exit-`2` / `permissionDecision:"deny"`
blocking; even `CLAUDE_PLUGIN_ROOT` compatibility aliases), so most of the shim's
parsing/blocking carries over. Codex chosen over OpenCode for reach (OpenAI's
official CLI); OpenCode remains the natural third adapter. Aider ruled out — no
hook system.
- **Genuine contract stress-test:** Codex's `apply_patch` bundles a *multi-file*
  patch, so `extractPayload` must parse it to recover edited paths (Claude gives
  `file_path` directly). If `ExtractedPayload` can't express what Codex needs,
  that legitimately forces `ADAPTER_CONTRACT_VERSION → 2` — the intended payoff of
  a second consumer.
- **Tentative phases:** `65` spike (confirm Codex command/slash surface +
  `apply_patch` payload + non-TTY/trust flow → `codexCapabilities`); package
  scaffold + `codexAdapter` + conformance test; install surface
  (`cadence-host-codex install` → `.codex/hooks.json` + command files, relative
  /`--local` discipline); shim wiring (Codex stdin-JSON → core dispatcher); docs
  (`host-adapters.md` second worked example) + release (4th public package).
- **Open:** Codex command-surface shape (main unknown — spike-first); versioning
  start for the new package (lockstep `1.13.0` vs independent `0.1.0`).

### v1.14.0 — Verifier correctness: deep-verify sees the code (DELIVERED 2026-06-06)
**Outcome:** shipped across phases 70 (keystone diff wiring + `capDiff` + `deepVerifyMeta`
provenance) and 71 (banner honesty + diff-aware docs + changeset), both settled. All
four published packages bumped `1.13.0 → 1.14.0` in lockstep. Two favorable deviations:
the `ctx.diff()` memo already existed (Phase 39.4, shared with code-review) so the
keystone was a wiring change, not new infra; and the `per-task` verifier was already
diff-aware (no blind spot). DESIGN.md **D12** records the decision.

Decided 2026-06-06. **Keystone correctness fix:** the `deep-verify` gate
sent `diff: ''` to the AI verifier (`packages/core/src/gates/deep-verify.ts:28`),
so "deep verification" judges ACs on test-linkage + filenames only — it is
structurally blind to the implementation, even with a real `anthropic`/`local`
provider whose own prompt demands it judge "the supplied diff." This milestone
makes the gate actually verify code. Sharp scope; tied directly to the product's
"refuses to settle unverified work" promise. The `anthropic`/`local` providers
themselves are already fully implemented — this is a **wiring** fix, not a provider
rewrite.
- **Keystone:** add a lazy `ctx.diff()` memo to the gate context (mirrors
  `ctx.coverage()`), running `git diff HEAD -- <files>` **once** and shared by
  `code-review` (which collects its own diff today) + `deep-verify`; wire it into
  the `VerifyInput.diff`.
- **Cap + honest truncation:** pure helper `capDiff(raw, capBytes) →
  { diff, truncated, originalBytes }` with a literal `[diff truncated: N of M bytes]`
  marker; new config field `verifier.diffCapBytes` (Zod positive int, default
  `262144` = 256KB).
- **Provenance:** new run-level `deepVerifyMeta` on the settle summary
  (`{ diffProvided, diffBytes, truncated, filesCount, provider, model }`, new type
  in `cadence-types`) so every verdict is auditable — did the verifier see code,
  how much, was it clipped.
- **Banner honesty:** re-gate the mock-fallback banner (`settle.ts:107`) on the
  gate's real firing condition (`opts.deep || gateSet.includes('deep-verify')`) so
  a `standard×complex` settle no longer runs mock verification silently.
- **Scope guards.** *In:* the `deep-verify` gate only. *Out (deferred to a later
  robustness milestone):* Anthropic repair-retries/timeouts, local auth headers, a
  CLI `--verifier` flag, token/cost instrumentation. *Verify during planning:*
  whether the `per-task` verifier shares the same empty-diff blind spot — fold in
  only if it reuses `ctx.diff()` trivially, else follow-up.
- **Tentative phases:** `70` diff wiring + `capDiff` + config field + `deepVerifyMeta`
  provenance + tests (core + types + config); `71` banner honesty + docs
  (`concepts.md`, `config.md`, DESIGN.md decision note) + release (v1.14.0, lockstep
  bumps — operator's call at release time).
- **Open:** one-vs-two phase split (settle during planning); `diffCapBytes` default
  size; whether to record a DESIGN.md decision (D-number) for "deep-verify reads the
  diff."

### v1.15.0 — Verifier robustness (real providers, production-ready) (DELIVERED 2026-06-06)
**Outcome:** shipped across phases 72 (provider hardening — `anthropic`
`verifier.timeoutMs`/`maxRetries` via the pure `buildAnthropicClientConfig` seam;
`local` bearer auth from `CADENCE_LOCAL_API_KEY` + `verifier.localHeaders`) and 73
(verifier selection + cost — `settle run --verifier <mock|anthropic|local>` with
precedence flag > config > default `mock`, honest mock-fallback banner interaction, and
optional token usage `{ inputTokens, outputTokens }` on `VerifyResult` →
`deepVerifyMeta` → SUMMARY), both settled. All four published packages bumped
`1.14.0 → 1.15.0` in lockstep. **Open questions resolved:** config fields named
`timeoutMs`/`maxRetries` (mirroring `diffCapBytes`); `--verifier` lives on `settle run`
only (no standalone `verify` command exists); **no new DESIGN.md D-number** — this is
provider hardening + ergonomics around unchanged verdict logic, not a behavioral-contract
change (D12 covered the meaning-changing diff-wiring). `maxRetries` left optional (SDK
default holds when unset; explicit `0` disables). Dollar cost intentionally not derived
(no price table). `cadence-types` carries the token-usage field; the host adapters are
version-aligned only.

Decided 2026-06-06, the natural follow-on to v1.14: now that `deep-verify` actually
sends the diff, make the **real** providers (`anthropic`, `local`) dependable enough to
trust in a settle gate, give the operator a way to pick one at the command line, and
make every verifier run's token/cost auditable. These are the items explicitly deferred
from v1.14's scope guard. **This is provider hardening + ergonomics, not a verifier
rewrite** — the verdict logic is unchanged; we add resilience, auth, selection, and
visibility around it. Three phases (operator-chosen grouped shape).

- **Phase 72 — Provider hardening (config-driven).**
  - `anthropic`: surface a request **`timeout`** and **`maxRetries`** on
    `AnthropicVerifier` (today `anthropic-verifier.ts` sets neither — it relies on the
    SDK default and rethrows wrapped `APIError`s), wired from new `verifier.*` config
    fields (Zod). A transient 429/5xx/network blip in a settle gate should retry, then
    fail loud, not fail fast.
  - `local`: support an **`Authorization`/bearer header + arbitrary custom headers**
    (today `local-client.ts` sends only `content-type` — no auth), so OpenAI-compatible
    local proxies / gateways that require a token work. Sourced from config + env
    (`CADENCE_LOCAL_API_KEY`-style), never logged.
  - Tests via the existing injected-`client` (anthropic) and `transport` (local) seams;
    no live network. Mirror the `verifier.diffCapBytes` config pattern from v1.14.
- **Phase 73 — Verifier selection + cost visibility.**
  - A CLI **`--verifier <mock|anthropic|local>`** flag overriding the config-only
    provider selection (resolved today in `verifier-factory.ts`), on the settle/verify
    surface; precedence flag > config > default `mock`. Honest interaction with the
    v1.14 mock-fallback banner.
  - **Token/cost instrumentation:** capture usage from the provider response
    (Anthropic's `.usage` carries input/output tokens; `local` if the endpoint returns
    it) into `VerifyResult` and surface it on `deepVerifyMeta`/SUMMARY
    (`{ inputTokens, outputTokens, ... }`, extend the v1.14 type in `cadence-types`).
    Cost is derived/optional — don't hardcode a price table that rots.
- **Phase 74 — Release v1.15.0.** Docs (`config.md` new fields, `concepts.md`/provider
  notes, DESIGN.md decision note if one is warranted), changeset, lockstep
  `1.14.0 → 1.15.0` bump across all four published packages, tag + provenance.

- **Scope guards.** *In:* `anthropic` + `local` provider resilience/auth, `--verifier`
  selection, token/cost surfacing. *Out (later / not scheduled):* a price table for $
  cost, structured-logging/OTel export (lives in Post-v1.0 observability), per-gate
  verifier overrides, streaming. *Verify during planning:* whether the Anthropic SDK's
  built-in retry already covers the transient case (if so, Phase 72's anthropic half is
  just exposing `timeout`/`maxRetries` config, not new retry logic).
- **Open:** config field names (`verifier.timeout` vs `verifier.requestTimeoutMs`);
  whether `--verifier` belongs on `settle` only or also `verify`; whether token capture
  warrants a DESIGN.md D-number; default `maxRetries` value.

> **Doc note (2026-06-08):** detailed milestone scopes were not hand-maintained
> in this file for **v1.16–v1.19** — those were tracked in CLAUDE.md prose +
> per-phase DRAFT artifacts + DESIGN.md sections. The v1.20 entry below revives
> the v1.15-style pre-ship scope; back-filling v1.16–v1.19 here is out of scope.

### v1.20.0 — Handoff retention (PLANNED 2026-06-08)
**Source:** rec-20260608-001 (filed 2026-06-08; 30 `SESSION-*.md` docs piled up
by v1.19, manually pruned to 1, then to 0 on 2026-06-08). The only scored item in
the live recommendation backlog, and a self-demonstrated need. Chosen as the v1.20
milestone 2026-06-08 over OTel export / gate benchmarks / continuity-runtime — it
fits the tight, additive v1.17–v1.19 polish cadence.

**Thesis:** `cadence handoff` writes dated `SESSION-*.md` docs into `.cadence/handoff/`
and never reaps them. Add an **opt-in, count-based** retention policy that prunes
stale handoffs at **handoff-write time** (not settle — settle fires per-phase and
would race the `lastHandoff` pointer mid-session). Deterministic + offline (no git
introspection); **never silently destructive** (opt-in, keep-N, reported).

**Locked decisions (rec notes + scoping dialogue 2026-06-08):**
- **Trigger:** handoff-write time, after the existing write + `lastHandoff` stamp.
- **Policy:** retention-by-count — `handoff.retain: N` keeps the N most-recent docs.
- **Default:** **unset = no pruning** (opt-in; safest for a destructive feature —
  unlike `phaseGuard` which defaults on but is non-destructive).
- **Prune action:** **hard-delete** the oldest beyond N (the just-written
  `lastHandoff` is always newest, so never deleted), **reported** on stdout.
- **Pairing:** a read-only `cadence doctor` `handoff-retention` check (mirrors the
  v1.18/v1.19 "active behavior + doctor visibility" house pattern).

- **Phase 88 — Retention core + wiring.**
  - `handoff` config block in `cadence-types` (`config.ts`): `retain?: z.number().int().min(1)`,
    unset = disabled. No `enabled` flag — presence of `retain` is the opt-in. Mirror
    the `phaseGuard`/`logging` schema shape.
  - New pure `selectPrunable(filenames, keep, current)` (`handoff/retention.ts`) —
    sorts `SESSION-*.md` lexicographic-descending (ISO date prefix ⇒ chronological at
    day granularity; intra-day label ties alphabetical — deterministic), keeps newest
    `keep`, **always** force-excludes `current` (= `lastHandoff`) as a belt-and-suspenders
    invariant, returns the rest. I/O-free, unit-tested first (TDD).
  - Wire into `run-handoff.ts`: after `atomicWriteText` + stamp, if resolved
    `config.handoff.retain` set → list docs, `selectPrunable`, `unlink`. **Best-effort**
    (any failure caught → soft note, never fails the handoff; same posture as
    `gatherOccupancy`). `HandoffResult` gains `pruned: string[]`; CLI/service prints
    `handoff: pruned N stale doc(s): …`.
- **Phase 89 — Doctor check.** Read-only, best-effort `handoff-retention` check in
  `doctor/run.ts` (registered in `runDoctor`). Counts `SESSION-*.md` vs `config.handoff.retain`:
  retain set & count ≤ retain → **pass**; retain set & count > retain → **pass** w/ note
  ("next handoff write prunes N−retain" — self-heals); retain **unset** & count ≥ **10**
  (threshold) → **warning** suggesting `handoff.retain` (suggested 10); else **pass**.
- **Phase 90 — Release v1.20.0.** Docs (`config.md` new `handoff.retain` field,
  handoff/session-continuity note in `concepts.md`/commands), changeset, lockstep
  `1.19.0 → 1.20.0` across all four published packages, tag + provenance.

- **Scope guards.** *In:* count-based prune-on-write + config knob + reporting + the
  doctor check. *Out (YAGNI):* manual `cadence handoff prune` command; age-based or
  merged-to-main retention; archive-instead-of-delete (just relocates the pile-up).
- **Open (resolve when each phase starts):** lexicographic-by-filename ordering vs
  mtime for "most recent" (chose filename — deterministic, day-granular); doctor
  warning threshold (10); whether DESIGN.md gets a note under session-continuity (no
  new D-number expected — additive, like v1.19 deepening §13).

> **Point releases v1.21.0–v1.23.0** (2026-06-10 → 06-11) shipped without separate
> named-milestone entries here — each cut via changesets + `release.yml` with
> provenance: `1.21.0` (**quickstart-onboarding** — `config explain` / `config edit`
> / `quickstart`), `1.22.0` (**verification-activation** — `cadence activate` +
> doctor `verification-readiness`), `1.22.1` (phase-id ceiling fix, phases ≥ 100
> representable), `1.23.0` (**phase 100** — `shipped` terminal rec status). Phases
> 93–100 form a de-facto **adoption / lifecycle-hardening** arc.

### v1.24.0 — Recommendation retention (DELIVERED 2026-06-11)
**Outcome:** all three phases settled through CADENCE's own loop and merged to `main`;
all four published packages bumped `1.23.0 → 1.24.0` in lockstep (changeset consumed,
CLAUDE.md narrative leads with 1.24.0). PRs #77 (101) / #78 (102) / #79 (103), CI green
on all 6 OS×Node legs. npm publish is the operator-triggered manual `Release` workflow
(tag `v1.24.0` + provenance). Dogfood note: phase 102 went CI-red on first push — a
`promote → shipped` now auto-archives, breaking the existing `recommendation show` test;
masked locally by a stale `dist/` (CLI tests spawn the built binary). Fixed by making
`show` archive-aware (no vanish).

**Thesis:** `.cadence/intelligence/recommendations.json` is append-only — terminal
recs (`rejected`/`converted`/`shipped`) already drop out of the **active** `cadence
recommend` surface but accumulate in the file forever, with no way to remove one and
no automatic reaping when a rec's work is truly done. Add **manual + automatic
soft-archival**: move a finished rec aside (recoverable), keeping the working ledger
lean while honoring phase 100's *retain-as-provenance* choice. Direct follow-on to
phase 100; **no new DESIGN.md D-number expected** (additive to the
recommendation-lifecycle model). Design:
`docs/superpowers/specs/2026-06-11-recommendation-retention-design.md` (in-repo).

**Locked decisions (brainstorm 2026-06-11):**
- **"Remove" = soft-archive, not hard-delete.** Recoverable; honors retain-as-provenance.
- **Storage:** a second array in the *same* file — `{ schemaVersion, recommendations,
  archived }`. One atomic write moves a rec between arrays (no two-file half-fail).
- **Command name:** `archive` / `unarchive` (the honest verb; not literally `remove`).
- **Auto-archive trigger:** `shipped`/`rejected` → archived immediately (same write
  that sets the status); `converted` → archived when its phase completes **SETTLE**
  (in-flight until done; settle→rec hook on `convertedToPhaseId`).
- **Config:** `recommendations.autoArchive` (boolean, **default `true`** — recoverable,
  so default-on is safe here, unlike `handoff.retain`'s hard-delete which defaults off).
- **Manual `archive` works on any status** (covers junk/duplicate cleanup); auto-archive
  only fires on the terminal events above.

- **Phase 101 — Archive core + manual commands.** ✓ (PR #77) `archived` array +
  `archivedAt` / `archiveReason` optional rec fields (`cadence-types`, `.default([])`
  keeps existing files valid); pure `archiveRecommendation` / `unarchiveRecommendation`
  (move semantics, typed errors); `runRecommendation{Archive,Unarchive}`; CLI
  `recommendation archive <id>` / `unarchive <id>` / `list --archived`. TDD. (Deviation:
  dropped the planned `--reason` flag — `archiveReason` is an enum with no free-text
  note field, so the flag would be a no-op; manual archive records `manual`.)
- **Phase 102 — Auto-archive + config.** ✓ (PR #78) `recommendations.autoArchive` config
  block; compose archival into the `shipped`/`rejected` status writes (same atomic
  write); best-effort settle→rec hook in `services/settle.ts` archiving a `converted` rec
  when its phase settles (never blocks settle, reported); `autoArchive` added to the
  `config edit` catalog; `recommendation show` made archive-aware (no vanish). TDD.
- **Phase 103 — Release v1.24.0.** ✓ (PR #79) Docs (`commands.md` archive/unarchive +
  `--archived`; `config.md` `recommendations` section), changeset, lockstep
  `1.23.0 → 1.24.0` across all four published packages, tag + npm provenance via the
  manual `Release` workflow.

- **Scope guards.** *In:* soft-archive (manual + auto) + the `archived` array + the
  config knob + `list --archived` + reporting. *Out (YAGNI):* hard-delete/purge;
  age-based archival; a separate archive *file*; auto-archiving live recs; a `doctor`
  archive check (defer unless a real need appears).

### v1.26.0 — Guided onboarding: `cadence start` (DELIVERED 2026-06-13)
**Outcome:** all three phases settled through CADENCE's own loop on branch
`feat/v1.26-cadence-start`; all four published packages bumped `1.25.0 → 1.26.0`
in lockstep (changeset consumed, CLAUDE.md narrative leads with 1.26.0). npm
publish is the operator-triggered manual `Release` workflow. Built subagent-driven
(implementer + two-stage spec/quality review per phase); the quality review caught
a Windows-CI portability bug pre-merge (npx via `spawn` needs `shell:true` on win32).

**Thesis:** a newcomer who installs CADENCE faces several setup commands (`init`,
`tutorial`, the two host installs, `mcp install`, `doctor`) and must know which fits.
The read-only `cadence quickstart` prints a *map* but doesn't route or run anything.
**`cadence start`** is the interactive sibling: it asks "What are you doing?", takes a
numbered pick, confirms, and runs the matching command. **No new DESIGN.md D-number**
(additive onboarding/legibility over existing commands, same lane as `quickstart`/`activate`).
Design: `docs/superpowers/specs/2026-06-13-cadence-start-onboarding-design.md` (in-repo).

**Locked decisions (brainstorm 2026-06-13):**
- **New command *alongside* `quickstart`**, not replacing it — one prints the map,
  one drives you into it. `quickstart` is untouched behaviorally.
- **Name `start`** (most discoverable; the menu immediately disambiguates from "start the loop").
- **Flat six-option menu** giving both hosts first-class billing (multi-host story).
- **Confirm-then-run**: pick → show command + `[Y/n]` → run, or print the command on decline.
- **Uniform subprocess-spawn dispatch** (discovered during planning): re-spawn the
  `cadence` binary for core routes, `npx` for the two host packages. The targets have
  no uniform `run*` contract, so importing internals would be brittle; spawning keeps
  `start` a pure launcher, trivially testable via an injected `spawn` dep.
- **Scriptable everywhere**: `--pick`/`--yes`/`--json`; non-TTY prints the menu and exits 0.

- **Phase 105 — Pure core.** menu catalog (`START_OPTIONS` → runner + args) + text/JSON/confirm
  renderers + `resolvePick`. No I/O. TDD (AC-1..AC-4).
- **Phase 106 — CLI shell + wiring.** `runStart` (pick/confirm/spawn, json/non-tty, errors),
  `registerStartCommand`, `start` entry in the `quickstart` command map, a `cadence start`
  pointer in `init`'s next-steps. TDD (AC-5..AC-13). Windows npx fix folded in.
- **Phase 107 — Release v1.26.0.** docs (`commands.md` `start` entry + README pointer),
  this milestone narrative, changeset, lockstep `1.25.0 → 1.26.0`.

- **Scope guards.** *In:* the six-route interactive menu + confirm-then-run +
  `--pick`/`--yes`/`--json` + non-TTY menu + the bounded `init`-already-set-up annotation +
  discoverability pointers. *Out (YAGNI):* nested sub-menus; profile/tier selection inside
  `start`; remembering past choices; a TUI/arrow-key framework; deprecating `quickstart`.

## v1.27.0 — Onboarding breeze: `init` is the front door — STARTED 2026-06-17

v1.26 made setup *routable* (`cadence start` points a newcomer at the right command);
v1.27 makes the command it points at *just work*. Sourced from an onboarding assessment
(2026-06-17) that walked install → first successful loop and clocked ~8 typed steps + 1
hand-edit + a separate `activate` hop. **No new DESIGN.md D-number** (additive
onboarding/legibility, same lane as `quickstart`/`start`/`activate`).

**Thesis:** three recommendations cohere because each lands on `init.ts` and together they
collapse "install → working real-verification loop" to `cadence init` (auto-wired, demo
phase, real verifier when a key is present) → 3 paste-ready commands — the biggest
breeze-per-effort of the five assessment findings.

**Recs (Praxis ledger, 2026-06-17):** rec-20260617-001 (zero-prompt init + auto-wire
host), rec-20260617-002 (`init --demo` pre-filled phase), rec-20260617-004 (fold
activation into init) — all **accepted** and clustered into accepted milestone candidates.
rec-20260617-003 (auto-derive phase id + `--ac` shorthands) and rec-20260617-005
(agent/non-TTY mode) **deferred** to a v1.28 follow-on.

**Scope decision (2026-06-17):** init-hub trio only. The two CLI-ergonomics recs are
separable (they touch `draft-new`/`settle`/`progress`/`approve`, not the init front door)
and were deliberately split out to keep v1.27 tight and coherent.

- **Phase 108 — Zero-prompt init that auto-wires the host (rec-001).** Derive name
  (package.json/dir) + gate profile (`suggestGateProfile` git heuristic); when `.claude/`
  is present, offer/auto-run the host install via a spawn seam (core never imports host
  code, mirroring `start`'s launcher discipline). `--name`/`--preset`/`--gate-profile`
  remain overrides.
- **Phase 109 — `init --demo`: pre-filled first phase in the real repo (rec-002).** Scaffold
  a real phase carrying objective + AC-1 + task T1 (shared toy template with `tutorial`),
  so the user runs `approve → done → settle` and sees a real gate in their own repo —
  killing the README's "fill the DRAFT" cliff.
- **Phase 110 — Fold activation into init when a key is present (rec-004).** If
  `ANTHROPIC_API_KEY` is in the env, `init --activate` writes `verifier.provider = anthropic`
  (deep-verify seam) via the existing `activate` plan/assess seam, key never persisted;
  suppress the mock-NOT-real notice when real verification was just wired.
- **Phase 111 — Release v1.27.0.** README quickstart collapsed to the new flow;
  `commands.md` init flags; changeset; lockstep `1.26.0 → 1.27.0` across all four published
  packages; CLAUDE.md narrative leads with `1.27.0`.

- **Scope guards.** *In:* the init-hub trio + docs + release. *Out (v1.28):* rec-003
  (phase-id auto-derive + `--ac` shorthands), rec-005 (agent/non-TTY `--preset agent`).
  *Out (YAGNI):* a full interactive init wizard; remembering host choices; non-Anthropic
  key detection at init.

## v1.28.0 — Coverage depth + onboarding completion (DELIVERED 2026-06-18)

Three phases bundled into one release; closes the onboarding arc.

- **Phase 112 — coverage-gate assertion mode (rec-20260611-004).** Opt-in
  `verification.coverageMode: 'assertion'` counts an `AC-N` token only inside an
  asserting `it()`/`test()` block (pure, dependency-free, string/comment-aware
  `findTestSpans` + `weaklyLinkedAcs`); a comment-only mention becomes a *weak link*
  with a distinct refusal hint. Default `mention` mode byte-for-byte unchanged.
- **Phase 113 — one onboarding front door + guided Next: rail (rec-20260617-007).**
  `cadence start` is the single front door (README leads with it; `quickstart`
  reframed as the post-init map); `cadence doctor` ends with a `Next:` line (pure
  `doctorNextStep`); `docs/quickstart.md` opens with a terminal/Claude Code/MCP
  driver fork.
- **Phase 114 — onboarding papercuts (rec-20260617-009 scoped + rec-20260618-001).**
  `cadence init` warns when a young repo's *derived* `auto` profile will flip
  `approve` to interactive past ~20 commits; `cadence handoff` honors a `CADENCE_NOW`
  clock override (pure `resolveNow`), closing a UTC-midnight flake in the
  clobber-refusal test.
- **Phase 115 — Release v1.28.0.** Changeset consumed; lockstep `1.27.0 → 1.28.0`
  across all four published packages; CLAUDE.md narrative leads with `1.28.0`.

**Outcome.** The onboarding arc is complete — recs 006/007/008/009 all shipped (006/008
via v1.27, 007/009 here). No new DESIGN.md D-number. Remaining backlog is non-onboarding
(rec-003 arg-syntax, rec-005 agent/non-TTY, rec-611-005 gate-bypass audit,
rec-611-007 COMPETITIVE.md, rec-611-006 codex test-parity).

### v1.29.0 — Non-TTY gate auto-bypass (DELIVERED 2026-06-18)
- **Phase 116 — non-TTY auto-bypass for the two interactive loop gates** (rec-20260617-005,
  top backlog). `approve` and `interactive-verdict` no longer hard-fail in a non-TTY with
  `StdinPrompter: stdin is not a TTY`. A pure `resolveInteractivity(env, isTTY) →
  'interactive' | 'bypass' | 'require-tty'` drives both: `approve` auto-passes loudly
  (stderr audit trail); `interactive-verdict` skips its walker, passes, and records
  `interactiveVerifySkipped: "non-tty"` in the SUMMARY (no fabricated human verdicts — the
  other verification gates still decide). Env controls `CADENCE_REQUIRE_TTY=1` (strict
  restore, wins), `CADENCE_NONINTERACTIVE=1` (force bypass under a pseudo-TTY), and the
  always-honored `CADENCE_PROMPTER_SCRIPT`. Env-only — no config knob; `init` and the
  explicitly-interactive commands untouched. TDD (5 ACs), two adversarial reviews PASS.
- **Phase 117 — Release v1.29.0.** Changeset consumed; lockstep `1.28.0 → 1.29.0` across all
  four published packages; CLAUDE.md narrative leads with `1.29.0`.

**Outcome.** The top non-onboarding backlog item shipped; CADENCE is now safe to drive
end-to-end from an AI agent or CI on the default profile. No new DESIGN.md D-number
(additive legibility over the existing gate model).

*Backfilled 2026-07-27: phases 118–230 closed a ~6-week gap where this index went stale
while `.cadence/phases/` kept advancing. See ROADMAP.md for full detail; sections below
follow the same convention already used above.*

### v1.30.0 – v1.32.0 — Hardening pass, draft/settle ergonomics, and release integrity (DELIVERED 2026-06-18 → 06-23)
*Backfilled 2026-07-27. None of these tags has a dedicated release phase, so the phase→version
mapping below is **date-derived** (settle date vs tag date) and approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.30.0 | 2026-06-18 | 118–122 |
| v1.31.0 | 2026-06-19 | 123 |
| v1.32.0 | 2026-06-23 | 124, 129 |

- **Phase 118** — hardening review: fail-closed config, phase-slug path safety, `execFile`-based
  git diffs, Codex docs reconciliation.
- **Phase 119** — `draft new` auto-derived phase/task id; `--pass-all`/`--ac-pass` settle
  shorthands.
- **Phase 120** — durable settle bypass audit trail (`SUMMARY.json` `gateBypasses`, loud stderr
  warning).
- **Phase 121** — local-only, sourced competitive-positioning + objection FAQ (`COMPETITIVE.md`,
  gitignored).
- **Phase 122** — Codex host-adapter test parity: local hook roundtrip, shared
  `COMMAND_GUIDANCE` prompts.
- **Phase 123** — `draft new --template <bugfix|feature|refactor>` first-real-DRAFT scaffolds.
- **Phase 124** — `scripts/release-integrity.mjs`; Release workflow verifies npm+tag+GitHub
  Release agreement.
- **Phase 129** — `cadence tutorial` rebuilt around a genuine refuse→fix→pass arc.

**Outcome.** No new DESIGN.md D-number resulted from this arc — all eight phases are additive to
existing models (path/config safety, the draft/settle CLI surface, the Codex adapter, the
release pipeline, the tutorial demo). Phase 120's bypass audit trail (`gateBypasses` in
`SUMMARY.json`, loud stderr warning) and phase 124's release-integrity script both introduced
durable "done" definitions — bypass visibility at settle time, npm+tag+GitHub-Release+latest
agreement at release time — that the repo's release workflow and summary schema still carry
today. Nothing recorded as deferred in these phases' SUMMARYs is still outstanding: every
118–129 SUMMARY lists no deferred scope.

### v1.33.0 – v1.36.0 — Onboarding trust: agent-prompt, doctor repairs, dry-run preview, and the onboarding-honesty wave (DELIVERED 2026-06-25 → 07-01)
*Backfilled 2026-07-27. Phase→version mapping is **date-derived** (no dedicated release phase
inside this arc).*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.33.0 | 2026-06-25 | 130 |
| v1.34.0 | 2026-06-26 | 131 |
| v1.35.0 | 2026-06-26 | 132 |
| v1.36.0 | 2026-07-01 | 133–139 |

- **Phase 130** — `cadence agent-prompt` + init "hand it to your AI agent" block, one shared
  pure renderer.
- **Phase 131** — `doctor --fix`/`--wire-host`/`--dry-run` best-effort onboarding repairs
  (rec-20260619-004).
- **Phase 132** — `init --dry-run` fit-check preview via pure `planInit` (rec-20260619-005).
- **Phase 133** — doctor git-hooks check: missing dir → not-applicable, never overwrite custom
  hooksPath (rec-20260701-002).
- **Phase 134** — `cadence progress --json` structured payload (rec-20260701-004).
- **Phase 135** — `init --demo` suppresses conflicting/refusing next-step blocks
  (rec-20260701-005).
- **Phase 136** — README real-phase walkthrough: inline `--no-approve` pointer
  (rec-20260701-006).
- **Phase 137** — Refusal trio: BUILD progress names real task id, clean `draft approve`
  refusal, `settle run` next-step (rec-20260701-007).
- **Phase 138** — Slash-command count reconciled to 12 across 3 docs; `cadence start` gains
  "activate" option (rec-20260701-011).
- **Phase 139** — Default install flips `coverageMode` to `assertion`, derives real
  `testCommand`, adds `NO_TEST_COMMAND_NOTICE` (rec-20260701-001).

**Outcome.** Two campaigns closed this window: first-run trust surfaces (agent-prompt,
doctor auto-repair, init dry-run preview) that let an adopter see and fix onboarding state
before committing to it, then a full audit-driven sweep (phases 133–139, shipped together as
v1.36.0 "onboarding-honesty wave 1") that closed six named findings (F2/F4/F5/F6/F9/F10) from
the `rec-20260701-00x` series plus the larger rec-20260701-001 enforcement-default flip. That
last change is the substantive one: new inits now default to `assertion`-mode coverage with a
real derived test command, closing the gap between what `cadence tutorial` demonstrated and
what a fresh `init` actually enforced — existing `.cadence/config.json` files are untouched.
No new DESIGN.md D-number in this window. Two items were explicitly deferred out of this arc
rather than dropped: rec-003 (SUMMARY provenance) and rec-009 (sealed gates), both flagged in
phase 139's DRAFT as separate, later phases — not verified here as still outstanding, just
recorded as the arc's own stated deferral.

### v1.37.0 – v1.38.0 — SUMMARY gate provenance + sealed production gates (DELIVERED 2026-07-02 → 07-03)
*Backfilled 2026-07-27. Phase 140 → v1.37.0 is **evidenced** (named in the v1.37.0 release
commit/CHANGELOG). Phase 141 → v1.38.0 is **date-derived** — its commit merged after the
v1.37.0 tag and before the v1.38.0 tag, but shipped without its own changeset, so it's absent
from that release's CHANGELOG text.*

| tag | tagged | phases attributed |
|---|---|---|
| v1.37.0 | 2026-07-02 | 140 (evidenced) |
| v1.38.0 | 2026-07-03 | 141 (date-derived; undocumented in changelog) |

- **Phase 140** — `SUMMARY.json` per-gate ran/skipped provenance + per-AC evidence class
  (`ai-verified`/`executed`/`assertion`/`mention`/`unverified`) (rec-20260701-003).
- **Phase 141** — `gates.sealed` config; `production` preset seals `test-coverage` +
  `build-test-must-pass` against `--force`/`--allow-*` (rec-20260701-009).

**Outcome.** Closes the three-recommendation "enforcement-wedge wave 2" trio
(rec-20260701-001/-003/-009) that v1.37.0's own release commit called "partial" because phase
141 hadn't landed yet. Phase 141 merged after the v1.37.0 tag with no dedicated changeset, so
`gates.sealed` shipped silently inside v1.38.0's minor bump — that release's CHANGELOG entry
names only phases 142–144, not 141. No new DESIGN.md D-number from either phase. Nothing
deferred out of this arc's two phases is called out as still outstanding in their DRAFT/SUMMARY
records.

### v1.38.0 – v1.39.0 — Cross-worktree handoff picker + intelligence-ledger lifecycle (DELIVERED 2026-07-03)
*Backfilled 2026-07-27.*

| tag | tagged | phases attributed |
|---|---|---|
| v1.38.0 | 2026-07-03 | 142–144 (**evidenced** — phase 144 is the release phase) |
| v1.39.0 | 2026-07-03 | 145–149 (date-derived) |

- **Phase 142** — worktree-discovery extraction + `gatherHandoffCandidates` core primitive.
- **Phase 143** — `cadence resume` picker: `--list`/`--pick`/`--path`/`--local` + read-only sibling resume.
- **Phase 144** — docs + v1.38.0 lockstep release; DESIGN.md §13 addendum, no new D-number.
- **Phase 145** — `settle-pending` recommendation status (replaces silent archive on settle).
- **Phase 146** — `cadence recommend --top <n>` + `/cadence-recommend` slash command (12→13 commands).
- **Phase 147** — upstream self-authorship exemption for the phase-collision guard (issue #129).
- **Phase 148** — `settle run --ship-ref <text>` shortcut to `shipped` (issue #134).
- **Phase 149** — `cadence milestone close <id>` verb, `--ref`/`closedRef`, advisory warning (issue #135).

**Outcome.** Two independent gaps closed on the same day: `cadence resume` gained cross-worktree
awareness built on the same live-scan, no-cached-index philosophy the phase-collision guard already
used (DESIGN.md §13 addendum, no new D-number), and the recommendation/milestone ledger gained a
full lifecycle — a settled phase's recommendation now visibly waits in `settle-pending` instead of
disappearing, with a fast path to `shipped` via `--ship-ref`, and an `exported` milestone can finally
reach a terminal `closed` state. Phase 147's fix also closed a real operational trap: a phase's own
already-pushed SPEC/DRAFT could reflect back from `origin` and refuse a later `draft new`/`settle
run` as a false collision. No new DESIGN.md D-number resulted from either version. One item is still
outstanding today: phase 149's DRAFT left its `docs/reference/commands.md` update as optional
("if time allows"), and as of 2026-07-27 `milestone close` is still undocumented there — no later
phase closed this gap.

### v1.40.0 – v1.41.0 — AC-ref parser fix, structured draft editing, MCP intelligence-lifecycle parity (DELIVERED 2026-07-04)
*Backfilled 2026-07-27. Phase→version mapping **evidenced** — phase 152 is v1.40.0's release
phase, phase 154 is v1.41.0's; both tags shipped the same day.*

| tag | tagged | phases attributed |
|---|---|---|
| v1.40.0 | 2026-07-04 | 150–152 (**evidenced** — phase 152 is the release phase) |
| v1.41.0 | 2026-07-04 | 153–154 (**evidenced** — phase 154 is the release phase) |

- **Phase 150** — deduplicated `parseAcRefs` into a shared prefix-matching helper; fixes silent
  AC-id drops after trailing annotation text.
- **Phase 151** — `cadence draft set-objective` / `add-ac` / `add-task`: additive structured
  DRAFT.md write path alongside hand-editing.
- **Phase 152** — Release v1.40.0; docs for phase 151's subcommands; lockstep `1.39.0 → 1.40.0`.
- **Phase 153** — MCP tools `recommendation_convert` / `milestone_propose` /
  `recommendation_archive` + `summary.json` resource; fixed promote tool's dead-end description.
- **Phase 154** — Release v1.41.0; docs for phase 153's additions (MCP tool count 15 → 18);
  lockstep `1.40.0 → 1.41.0`.

**Outcome.** Both releases were additive, no-D-number changes: phase 150-151 hardened the
draft-authoring path (a silent parser bug fixed, then a structured write path added to prevent
the class of hand-edit typo that caused it), and phase 153 closed the MCP surface's remaining
gap in the scout→phase→milestone lifecycle so an MCP-only client can now complete the same
recommendation workflow the CLI supports. Phase 153 explicitly deferred
`cadence_recommendation_unarchive` and `cadence_milestone_accept/defer/export` as MCP tools
(out of scope per rec-20260701-010); whether that gap is still open would need a check against
the current recommendations ledger. No new DESIGN.md D-number in either version.

### v1.42.0 — Boundary enforcement + subagent dispatch (DELIVERED 2026-07-06)
*Backfilled 2026-07-27. Phase→version mapping **evidenced** — phase 160 is this tag's
release phase.*

- **Phase 155** — edit-time `boundaryEnforcement: 'block'` mode (rec-20260704-001).
- **Phase 156** — settle-time boundary diff scan (follow-on to 155).
- **Phase 157** — `parseSpecMd` multi-line Objective truncation fix (rec-20260704-002).
- **Phase 158** — subagent task-redundancy monitoring (post-DONE file touches, live).
- **Phase 159** — `cadence dispatch plan` wave-based subagent dispatch groups.
- **Phase 160** — Release v1.42.0; lockstep `1.41.0 → 1.42.0`.

**Outcome.** Boundary enforcement went from advisory to enforcing at both ends of the
loop — an opt-in edit-time refusal plus a settle-time re-derivation from the diff —
closing the gap where a violation could be observed but never refused. Phase 159's wave
grouping became the mechanism the repo's own subagent-driven phases have run on since.
No new DESIGN.md D-number (additive to the boundary + dispatch models). Nothing deferred
out of this milestone is still outstanding.

### v1.43.0 – v1.44.1 — Trustworthy verification, gate/settle audit-trail integrity, onboarding polish (DELIVERED 2026-07-10 → 07-12)
*Backfilled 2026-07-27. None of these tags has a dedicated release phase; phase→version mapping
is **date-derived** (settle date vs tag date), approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.43.0 | 2026-07-10 | 161–164 |
| v1.44.0 | 2026-07-11 | 165–169 |
| v1.44.1 | 2026-07-12 | 170, 171, 173, 174, 176, 177 |

- **Phase 161** — portfolio readiness doc sync: surface-model vocabulary, stale-claim cleanup,
  README technical-reviewer section + architecture diagram.
- **Phase 162** — Codex one-command first-run bootstrap (rec-20260708-001).
- **Phase 163** — handoff/resume freshness gates: fetch-backed git facts, origin-ahead banner,
  unfilled-section detection, `handoff --check`.
- **Phase 164** — trustworthy verifier activation: broader key discovery, non-skippable
  activation smoke test, committed-provider-config inheritance.
- **Phase 165** — `host-cli` headless verifier provider, wired end-to-end for `per-task-verify`
  (rec-20260710-002).
- **Phase 166** — language-aware `coverageMode`/test-glob defaults at `cadence init`.
- **Phase 167** — shared-lexer multi-language assertion-coverage engine (python/go/rust/php) +
  `verify coverage --explain`.
- **Phase 168** — test-gutting demo landed as a committed, deterministic `examples/` package.
- **Phase 169** — assertion-mode coverage refuses the `.skip`/`.todo`/`.failing` dodge.
- **Phase 170** — refused settle now persists gate provenance + SUMMARY (was silently dropped).
- **Phase 171** — installer refuses on malformed `settings.json` instead of wiping it; backup +
  atomic writes.
- **Phase 173** — optimistic-concurrency `revision` check on `SimpleStateBackend.commit()`.
- **Phase 174** — post-settle retro artifact + optional `gh issue` offer (rec-20260712-001).
- **Phase 175** — README hero repositioned to lead with the test-gutting demo (no phase
  directory — see numbering ledger).
- **Phase 176** — gate-throw exceptions now normalize to an audited SUMMARY, not a silent crash
  out (rec-20260712-007).
- **Phase 177** — README hero restored (post-revert) with an animated `gutting.svg` recording.

**Outcome.** This window closed the "mock-default undercuts the enforcement wedge" competitive
risk from two directions at once — real verifier key discovery/activation (164) and a
zero-extra-key `host-cli` provider (165) — while phases 166–167 took assertion-mode coverage from
JS/TS-only to a shared four-language engine and phase 169 closed a documented dodge in that same
gate. In parallel, the settle/gate audit trail was hardened end to end: a refusing gate (170), a
throwing gate (176), and a racing state write (173) all now leave a durable, auditable record
instead of silently vanishing or corrupting state — closing the gap the project's own thesis
("an AI agent's self-report of done is not proof") depends on. No new DESIGN.md D-number (D12
predates this window). Per the live recommendations ledger, rec-20260710-003 (the MCP-driven
inversion alternative to the host-cli provider) remains status `deferred` and is still
outstanding as of this backfill.

### v1.45.0 – v1.46.0 — Verifier/security hardening + onboarding ergonomics (DELIVERED 2026-07-15 → 07-17)
*Backfilled 2026-07-27. Phase→version mapping is **date-derived** (settle date vs tag date);
neither tag has a dedicated release phase.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.45.0 | 2026-07-15 | 178–185 |
| v1.46.0 | 2026-07-17 | 186–191 |

- **Phase 178** — headless-CLI verifier: quota notice, self-invocation guard, spawn timeout (rec-20260710-006).
- **Phase 179** — `cadence milestone status`: read-only worktree fan-in reconciliation.
- **Phase 180** — `redactSecrets()` for evidence summaries + security-audit findings; ledger files `0o600`.
- **Phase 181** — MCP tool-trust envelope (capability class, def-hash, expiry) for `draft_approve`/`spec_approve`.
- **Phase 182** — CI security automation: CodeQL, gitleaks, npm-audit exceptions, SBOM (rec-20260712-013).
- **Phase 183** — generated-docs drift checks extended to flags, config keys, exit-code taxonomy (rec-20260712-012).
- **Phase 184** — `AbortSignal`/`traceId` plumbing through `Verifier` + `SecurityAuditVerifier` (rec-20260712-010).
- **Phase 185** — `publish-proof.mjs` smoke-tests the real init→draft→settle loop, not just `--help`.
- **Phase 186** — `cadence retro`: cross-phase gate-bypass/finding-category rollup (rec-20260712-002).
- **Phase 187** — fix: `--allow-auto-complex` overrides now land in `SUMMARY.json`'s `gateBypasses`.
- **Phase 188** — `cadence init --full`: one flag composing `--wire-host --demo --activate`.
- **Phase 189** — `cadence onboard`: per-machine setup for a teammate cloning an initialized repo.
- **Phase 190** — `doctor --fix` auto-remediates handoff-retention (narrowed slice of rec-20260709-002).
- **Phase 191** — host-cli builders wired for spec/plan/code-review, security-audit, deep-verify.

**Outcome.** The first half of this arc turned CADENCE's own security posture from ad hoc into
systematic — a redaction choke point for two known secret-leak vectors, an MCP trust envelope
replacing an unconditional "the tool call IS the approval," and CI-level CodeQL/secret-scan/
audit/SBOM coverage that previously didn't exist at all. The second half closed a real
production gap: a downstream project's `host-cli`-configured spec-review gate had been silently
mock-falling-back and rubber-stamping since phase 165 left 5 of 6 verifier families unwired
(191) — now all six route through the real headless CLI when configured to. No new DESIGN.md
D-number resulted from either version. Two items remain deliberately out of scope going forward,
not just deferred within this arc: `cadence_settle` staying ungated under the MCP trust envelope
(181), and retro-friction feeding back into Praxis recommendation scoring (rec-20260712-003,
tracked separately from 186's rollup) — neither has been independently verified as still
outstanding today beyond what the phase artifacts themselves state.

### v1.47.0 – v1.48.0 — Dispatch-safety hardening, worktree-safe state tracking, and intelligence-ledger fixes (DELIVERED 2026-07-18 → 07-19)
*Backfilled 2026-07-27. Phase→version mapping **evidenced** — the v1.47.0 (`1923f6bb`) and
v1.48.0 (`0bec56bb`) release commits each enumerate their bundled phases explicitly, superseding
a pure date-derived guess (which would have misplaced the 194/195 boundary at 195/196).*

| tag | tagged | phases attributed (evidenced via release-commit body) |
|---|---|---|
| v1.47.0 | 2026-07-18 | 192–194 |
| v1.48.0 | 2026-07-19 | 195–200 (of the release's 195–201; 201 is outside this arc) |

- **Phase 192** — mandatory dispatch-packet prohibition on self-recording outcomes
  (rec-20260718-001).
- **Phase 193** — `recommendIsolation` per-task worktree-isolation signal in `dispatch plan`
  (rec-20260718-002).
- **Phase 194** — `bumpSessionCounter` exempts telemetry-only session counters from the
  revision-guarded commit, fixing issue #234.
- **Phase 195** — `task-verify-required` settle gate refuses bare `TN: DONE` with no verify
  evidence (issue #206, rec-20260712-001); gate count 13→14.
- **Phase 196** — `state.json`/`STATE.md`/`mcp-trust.json`/`intelligence/context/` gitignored by
  default + `doctor --fix` migration + `stateAtSettle` audit snapshot + conflict repair (issue
  #177).
- **Phase 197** — `cadence onboard` bootstraps a missing `state.json` for fresh
  worktrees/clones (196 fallout).
- **Phase 198** — `--filter-regex` length bound closes a CodeQL ReDoS finding (issue #249).
- **Phase 199** — `cadence recommendation evidence add` CLI writer + store function.
- **Phase 200** — `nextRecommendationId` scans archived IDs too, fixing a same-day collision
  (issue #248).

**Outcome.** This arc converts three previously-advisory or previously-silent failure modes into
enforced or repaired ones: dispatch packets now refuse self-recording rather than merely lacking
support for it (post-incident, same-day fix); settle refuses a bare DONE claim instead of writing
one; and cross-worktree `state.json` conflicts (issue #177) are closed by removing the tracked
file from git entirely rather than patching the merge behavior, with phase 197 catching the
onboarding regression that fix created within 24 hours. No new DESIGN.md D-number — D12 remains
the latest entry; all nine phases are additive to the existing state-backend, gate-matrix, and
dispatch-packet models. Both releases needed the same manual lockstep lockstep-version lift
(changesets' `fixed`/`linked` config is intentionally left empty) — a known, recurring, non-defect
step per the v1.48.0 release commit, not something newly discovered here.

### v1.49.0 – v1.50.0 — Praxis lifecycle UX + consumer-repo CI verification (DELIVERED 2026-07-20 → 07-22)
*Backfilled 2026-07-27. Neither tag has a dedicated release phase; phase→version mapping below is **date-derived** (settle date vs tag date), approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.49.0 | 2026-07-20 | 201–203 |
| v1.50.0 | 2026-07-22 | 204–211 |

- **Phase 201** — `cadence milestone premortem` writer flags for operator-authored fields, survives refreshes (rec-20260714-001).
- **Phase 202** — `cadence summary render <phase> <num>` + team rollout docs; PR-visible gate/settle output.
- **Phase 203** — `cadence milestone reopen <id>`: `deferred → proposed` transition, collision-guarded.
- **Phase 204** — `cadence verify phase` + `cadence init --ci`: phase-scoped coverage re-derivation + CI scaffold (rec-20260709-003).
- **Phase 205** — UI-SPEC gate: `spec new --ui` + convergent `ui-spec-review` (rec-20260711-004).
- **Phase 206** — `cadence next`: ranked legal moves from `nextAction()`, versioned `--json` (rec-20260721-002).
- **Phase 207** — empty/refusal messages name precondition + nearest candidate + unblocking command (rec-20260721-001).
- **Phase 208** — `doctor` `phase-freshness` check + concurrent-session guidance in CLAUDE.md/skills (rec-20260722-001).
- **Phase 209** — anthropic mock-fallback warning names Claude-Code-login insufficiency (rec-20260723-001).
- **Phase 210** — `docs/providers.md` anthropic-section auth-distinction callout (rec-20260723-002).
- **Phase 211** — CLAUDECODE-aware `doctor`/`activate` messaging suggests `host-cli` (rec-20260723-003).

**Outcome.** This window closed the "Claude Code login ≠ API key" confusion end-to-end across three deliberately split phases (runtime warning, docs, doctor/activate) and closed the loop on 202's own deferred scope — the CI-gate generator it explicitly punted landed two phases later as 204's `cadence init --ci`, and 206's deferred empty-state footer integration landed the very next phase as 207. No new DESIGN.md D-number resulted from either tag (204's `cadence verify phase`, 205's UI-SPEC gate, and 206's `cadence next` are all additive to the existing gate matrix / CLI surface — 205 is recorded as a §4 gate-matrix delta, not a locked decision). Phase 208 is the first appearance of what CLAUDE.md now calls the "Zombie Session" failure mode. Nothing deferred out of this window is still outstanding as of 2026-07-27: `rec-20260709-003`, `rec-20260721-001`, and all others cited above show `status: shipped` in the live `.cadence/intelligence/recommendations.json` ledger.


### v1.51.0 – v1.51.1 — Evidence-floor + trust-envelope gates, Praxis ledger unification (DELIVERED 2026-07-24 → 07-25)
*Backfilled 2026-07-27. Phase→version mapping **date-derived**, cross-checked against `CHANGELOG.md`'s `[1.51.0]`/`[1.51.1]` sections, which name every phase below explicitly.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.51.0 | 2026-07-24 | 212–218 |
| v1.51.1 | 2026-07-25 | 219–221 |

- **Phase 212** — `cadence retro feedback`: recurring retro friction scores into Praxis via a new `frictionPts` term (rec-20260712-003).
- **Phase 213** — Real per-package coverage thresholds enforced in CI, dead root coverage block removed (rec-20260712-014).
- **Phase 214** — `gates.evidenceFloor`: settle refuses PASS verdicts below a configured evidence-ladder floor (rec-20260724-001).
- **Phase 215** — "The Unlogged Audit Finding" ledger-diff step added to CLAUDE.md's audit protocol (rec-20260724-002, dec-20260724-001).
- **Phase 216** — `cadence_settle` MCP tool gated by the trust envelope; helper renamed `enforceGatedToolGrant` (rec-20260724-005).
- **Phase 217** — CHANGELOG.md currency gated at commit/push time, mirroring the CLAUDE.md version check (rec-20260724-003).
- **Phase 218** — Post-publish npm verification retry budget raised to 10 attempts, fixing a real Release-workflow false-red (rec-20260725-001).
- **Phase 219** — `nextRecommendationId` cross-checks `evidence.json`; `cadence doctor` flags orphaned evidence rows (rec-20260724-013).
- **Phase 220** — Five Praxis subject ledgers unified onto one shared read/write/id-mint module; milestones reach audit/reconcile/stats parity (rec-20260725-002).
- **Phase 221** — MCP/CLI parity: promote `ref` provenance, deduped milestone predicate, next/verify/explain as MCP tools (rec-20260725-003).

**Outcome.** This pair of releases closed the enforcement gap at both ends of a settle claim — an evidence-quality floor on the AC verdicts themselves (214) and a trust-envelope check on the MCP surface that can trigger settle (216) — plus a matching gap on the release process's own record (CHANGELOG currency, 217) and a hardening of the audit protocol that produced those recommendations in the first place (215's ledger-diff step, closing `dec-20260724-001`). v1.51.1 then consolidated: phase 219's one-off id-collision fix generalized into phase 220's shared ledger module the very next day, so the same safeguard now covers all four minting subjects instead of needing separate patches. No new DESIGN.md D-number resulted from either release (both gates and the ledger unification are additive to existing models). One explicit descope carried in this window: phase 217 scoped CHANGELOG-currency enforcement gate-only per `dec-20260724-002`, deferring changelog-generation-from-`SUMMARY.json`; the recommendation it came from (`rec-20260724-003`) is nonetheless recorded `shipped` for the gate-only scope actually delivered.


### Unreleased — dogfooding-driven hardening: adapter dedup, attestation, doctor coverage, convergent-review consolidation
*Backfilled 2026-07-27. Phases 222–230, confirmed on `main` via `git log` but **not yet
published** — `npm view @manehorizons/cadence-core version` still reports `1.51.1` (the last
tag), 9 commits behind `main`'s tip. This is a previously-invisible fact this backfill surfaces:
the work is done and settled, but nobody has cut a release for it yet.*

- **Phase 222** — new `@manehorizons/cadence-host-toolkit` package dedupes hook-routing,
  slash-command catalog, install-merge, and locate-self logic shared by both host adapters.
- **Phase 223** — settle-time SUMMARY sha256 content hash + `cadence summary verify` command
  (rec-20260724-006); detection only, signing deferred (dec-20260726-001).
- **Phase 224** — `cadence doctor` `ledger-remote-collision` check: catches cross-session
  `mintId` id collisions against the tracked upstream before push (rec-20260726-003).
- **Phase 225** — shared `runConvergentReview` primitive replaces 4 copy-pasted convergence
  sequences (rec-20260725-008); byte-identical sidecar JSON and branch behavior.
- **Phase 226** — centralizes `gates.sealed` bypass/seal documentation and provenance;
  fixes doc undercounts and adds missing skip-reason recording.
- **Phase 227** — `NotInitializedError`/`cadence init` refusal now points fresh worktrees
  missing `state.json` at `cadence onboard` (rec-20260726-002).
- **Phase 228** — mechanical split of the ~555-line `settleService` into 10 named,
  behavior-preserving step functions (rec-20260725-007).
- **Phase 229** — doc-content test guards README's mermaid architecture diagram against
  code drift (rec-20260726-004).
- **Phase 230** — python coverage opener regex now recognizes `-> <type>:` return-type
  annotations, fixing silent zero-coverage on annotated test functions.

**Outcome.** Nine phases spanning the tail of the `v1.51.1` gap, none yet released — the
clearest single fact this backfill surfaces is that `main` is 9 commits ahead of the latest
npm-published version with no release phase queued in this window. Thematically the arc splits
into mechanical dedup (222 host-toolkit extraction, 225 convergent-review runner, 228 settle
step-function split — all behavior-preserving refactors proven via characterization tests or
zero test-file edits) and verification-honesty hardening that follows directly from this repo's
own thesis (223 makes a hand-edited SUMMARY detectable, 224 makes a cross-session ledger-id
collision detectable before push, 226 closes doc/provenance drift around which gates the
`sealed` policy actually covers). No new DESIGN.md D-number resulted from any of the nine
phases (checked against DESIGN.md's D1–D12 table and phase-list section directly — everything
here is additive to existing models). Nothing in this window was explicitly deferred except
223's signing scope, which already has a tracking rec (rec-20260726-001, parked behind a
threat-model rec per dec-20260726-001) — not newly discovered here.

### v1.52.0 — pre-Phase-0 staging (DELIVERED 2026-07-31)
*Backfilled 2026-08-11. Phase→version mapping date-derived (each phase's `completedAt`
falls before the `v1.52.0` git tag's timestamp and after `v1.51.1`'s) — same methodology
as the v1.51.0/v1.51.1 section above. Phase 256's ROADMAP.md entry already flags that the
adjacent 231/232–236/242 phases do NOT belong to this tag despite an earlier stale
document claiming otherwise; 238/239/240 below are not among the phases that note calls
out, and their dates cleanly precede the tag, but this mapping has not been independently
cross-checked against the `v1.52.0` release PR's own changeset list the way v1.51.0/
v1.51.1 was — flag if a future reader finds a discrepancy.*

- **Phase 238** — drop Node 20 support, raise engine floor to Node >=22 across all
  published packages (rec-20260727-013).
- **Phase 239** — phase-qualified AC coverage tokens (`239-01/AC-3`) close a cross-phase
  false-pass where any past phase's bare `AC-3` satisfied every future phase's `AC-3`
  (#338).
- **Phase 240** — `cadence doctor`'s `verification-readiness` check now checks every
  verifier seam, not just deep-verify (closes #331, #332).

### v1.53.0 — Kernel-assurance-v2 arc merge (DELIVERED 2026-08-01, PR #355)

- **Phase 232** — gate provenance persists verifier family/model; `SummaryZ.schemaVersion`
  1→1|2, additive (rec-20260727-001).
- **Phase 233** — per-settle assurance record derived from gate provenance + AC evidence
  classes; reported, never gating (rec-20260728-001).
- **Phase 234** — kernel/verifier/consumer boundary named as published contracts,
  lint-enforced (rec-20260727-003).
- **Phase 235** — criteria-anchored review verifier: `CodeReviewInput` extended with
  ACs/boundaries, four-tier anchor ladder implemented (rec-20260727-004, -005).
- **Phase 236** — finding identity (content-hash id), disposition, and waiver fields on
  `FindingZ`; ledger routing schema-only, deferred to phase 242 (rec-20260727-006, -011).
- **Phase 241** — threads in-flight gate provenance into the code-review gate so the
  anchor ladder's `executable` tier is reachable in a live settle, not just injected test
  doubles (rec-20260729-002, -007, #334).
- **Phase 244** — settle-time guard detects a globally-installed `cadence` binary shadowing
  the repo's own build (rec-20260729-001, #348).
- **Phase 245** — finding-identity hash drops `anchor.kind`/`anchor.ref`/`severity`
  (both can legitimately change for the same defect); narrows to `(file, message)`
  (rec-20260801-009, #352).

### v1.54.0 — npm scope rename + post-gate refusal durability (DELIVERED 2026-08-02, PR #363)

- **Phase 242** — findings-to-ledger auto-routing: code-review findings become
  `Recommendation`/`Evidence` entries at settle time, keyed on `Finding.id`
  (rec-20260731-003).
- **Phase 243** — loud banner on every verifier seam's credential-missing downgrade, not
  just deep-verify's (rec-20260731-002, #344).
- **Phase 246** — decision-only: 0/257 SUMMARYs had ever carried a persisted code-review
  finding, so finding-identity dedup under real-provider message drift is deferred to an
  offline analyzer, not in-loop telemetry (dec-20260801-003, #356).
- **Phase 247** — refused settles now persist the findings that caused the refusal, plus
  an immutable per-attempt SUMMARY snapshot sibling (rec-20260801-011, -005, #357).
- **Phase 248** — a bypassed code-review/security-audit verifier *throw* now records
  honest `status: skipped`, not a false `status: ran` (rec-20260801-004, #358).
- **Phase 249** — extends phase 247's refused-SUMMARY writer to 3 more post-gate refusal
  families; finding-durability ledger closeout (rec-20260731-010, -20260712-006, #361).
- **Phase 250** — rename npm scope `@manehorizons` → `@thomas-powers-jr` across source,
  config, docs, tooling (178 source files); largest of this era's phases (#362).

### v1.55.0 — conduction visibility + coverage-scanner correctness (DELIVERED 2026-08-07)
*Backfilled 2026-08-11. Phases 251, 257–260 verified via changeset consumption — none of
their changesets remain pending as of this backfill, and each phase's `completedAt`
precedes the `v1.55.0` git tag's timestamp (2026-08-07T20:12Z); the 8 currently-pending
changesets (phases 261–268, listed below) confirm the boundary from the other side.*

- **Phase 251** — `cadence doctor`'s `conduction-reachability` check reports per-gate
  whether this repo's config can produce a real-provider finding at all; closes the
  finding-durability arc's ledger bookkeeping (rec-20260801-012, #366).
- **Phase 252** — repo's own `gates.evidenceFloor` raised `mention`→`assertion`; baseline
  `profile` question deferred to v1.56 (rec-20260804-005, #372).
- **Phase 253** — corrected a false "pnpm overrides are broken" narrative; refreshed stale
  override targets, added a missing one, added a CI drift detector (#373).
- **Phase 254** — retired a dead security exception, re-justified 3 exceptions ahead of
  their 2026-08-13 expiry (#374).
- **Phase 255** — `security-success`/`codeql-success` aggregator checks make a red
  Security/CodeQL run actually merge-blocking (rec-20260804-006, #376).
- **Phase 257** — `codeReview`/`securityAudit` findings render in both Markdown summary
  surfaces, not JSON-only (#379).
- **Phase 258** — JS/TS coverage scanner models regex literals in the span mask, fixing a
  silent-undercount bug affecting 20 of this repo's own test files (#380).
- **Phase 259** — `cadence doctor` `roadmap-currency` check: warns past a 10-phase drift
  between on-disk phases and ROADMAP.md/MILESTONES.md's highest referenced phase
  (rec-20260727-012, #381).
- **Phase 260** — vitest `2.1.9` → `^4.1.10` major upgrade across all workspaces, closing
  3 deferred audit exceptions (#382).

### Unreleased — phases 261–270 (backfilled 2026-08-11)
*8 pending changesets as of this backfill map exactly to phases 261–268 (verified by
filename); phase 269 does not exist (a mis-scoped `draft new` briefly created it with no
real content, re-scoped to 270 before anything shipped under 269); phase 270 added no
changeset (example/test-only change, no published-package surface).*

- **Phase 261** — historical audit: how many of 255 pre-phase-239 settled SUMMARYs would
  change verdict under the phase-qualified coverage-token scheme vs. the old bare-token
  one (#385).
- **Phase 262** — `cadence doctor` `release-currency` check: detects when local
  published-package content has drifted from what's actually on npm (#386).
- **Phase 263** — gate provenance gains `providerSelection`: distinguishes configured vs.
  fallback vs. empty-diff-so-nothing-to-judge, across all 7 verifier seams (#388).
- **Phase 264** — rendered provider label for `mock` is now precise about
  configured-vs-fallback, through one single-sourced formatter (#389).
- **Phase 265** — `cadence init` presents the verifier provider choice explicitly and
  records it as a retrievable ledger decision (#391).
- **Phase 266** — root-caused two Windows CI timeout failures rather than raising
  timeouts (`summary-verify-sweep`'s per-record subprocess spawn; the skill-invoke
  FIFO-cap test's 105 serial dispatcher round-trips) (dec-20260809-001, #392).
- **Phase 267** — mock verifier structurally cannot record a review-gate pass anymore;
  `code-review`/`security-audit`/`plan-review`/`spec-review`/`ui-spec-review` abstain
  instead. Repo's own gate profile moved off `auto` to `standard` (#393).
- **Phase 268** — read-only conduction-drift-streak counter over the SUMMARY corpus,
  surfaced in `cadence doctor`/`status`, escalating severity by streak length (#394).
- **Phase 270** — fixed `examples/demo-test-gutting/run-demo.sh`'s coverage-scheme
  regression (bare AC tokens vs. phase-239's phase-qualified default), which had silently
  broken the demo's documented "Settled" end state since phase 239 (rec-20260810-001,
  #396).
- **Phase 271** — backfilled ROADMAP.md/MILESTONES.md phase currency and closed the
  roadmap-currency doctor warning ahead of v1.56.0, per
  `HANDOFF-v1.56-release-closeout.md`'s Phase Q (#397).
- **Phase 272** — fixed a raw NUL byte that made `assurance-record.ts` grep-classify
  as binary, added a regression guard, corrected the `deriveAssuranceRecord`
  weak-classification docstring/code mismatch, and recorded a decision on
  rec-20260808-007's provenance exclusion (#399).
- **Phase 273** — `cadence resume` now warns when `state.json`'s
  `session.lastHandoff` pointer is dangling and a fallback doc is served instead,
  closing the missing-signal gap investigated via rec-20260811-009 (#403).
- **Phase 274** — added a settle-time `unobservable` verdict state for ACs whose
  satisfaction condition falls outside deep-verify's observable surface (most
  commonly a circular SUMMARY self-reference), reported but never rolled up as
  pass and never blocking settle alone (dec-20260812-004, #405).
- **Phase 275** — `deep-verify`/`per-task-verify` now persist verifier-provider
  identity (`observedProvider`/`observedModel`/`taskId`) into `GateProvenanceZ`,
  closing rec-20260808-007's provenance gap without feeding into the assurance
  rollup (#407).
- **Phase 276** — backfilled pre-phase-102 recommendations already carrying
  terminal status into the archived bucket via the existing CLI, zero new code
  (#418).
- **Phase 277** — added `cadence doctor`'s `recommendation-archive-currency`
  check, a warning-only signal that no ledger recommendation carries terminal
  status without being archived (#419).
- **Phase 278** — shipped a non-interactive `cadence demo` command reachable from
  a bare `npx` invocation plus a progressive-disclosure onboarding-stage system
  gating `cadence help`/`start` visibility, keeping `cadence tutorial` working via
  a redirect (#421).
- **Phase 279** — gave `config.subagentPolicy`/`config.modelPerClass` their first
  reader: a pure classifier surfaced read-only/advisory through
  `cadence dispatch plan`'s JSON output and the dispatch packet (#428).
- **Phase 280** — made the dispatch contract enforceable at record time:
  machine-readable stop-conditions and a real boundary+redundancy block path
  (not just at settle), closing rec-20260718-003/-004/-005 (#429).
- **Phase 281** — `cadence done <id>` routed through `buildTaskService` to close a
  documented-but-unenforced shortcut: it bypassed the per-task-verify gate, phase 280's
  record-time boundary/redundancy check, and the pre-existing unknown-task-id guard
  (Phase 29.8, carried into `buildTaskService` by phase 58's MCP-surface extraction).
  Now a true alias for `build task <id> --status=DONE` with identical guarantees
  (rec-20260815-002, dec-20260815-005).
- **Phase 282** — fixed the coverage scanner's dedup ordering and walk-order
  non-determinism so `verify coverage --explain` agrees with the gate it explains
  (#435).
- **Phase 283** — `deriveAssuranceRecord` now reads gate bypasses and
  `--force`-overridden verifier failures, so a bypassed or forced settle can no
  longer grade `assurance.overall: 'strong'` (#437).
- **Phase 284** — reconciled phase 282's AC-2/AC-4 host-cli deep-verify `--force`
  overrides against independent-reviewer evidence, amended the record without
  rewriting `282-01-SUMMARY.json`, and filed the amendment-vs-verifier gap as a
  recommendation (#444).
- **Phase 285** — fixed `verify coverage --explain` double-qualifying an
  already-qualified AC id into an unmatchable token; also caught and fixed the
  opposite-direction empty-string false-SATISFIED failure during review
  (rec-20260816-001, #450).
- **Phase 286** — `runBoundaryCheck` now glob-expands `files:` wildcard patterns
  instead of comparing via exact `Set` membership, in both warn and block mode
  (rec-20260815-005, #453).
- **Phase 287** — `deriveAssuranceRecord` no longer lets a settle whose only
  non-mock signal is `providerSelection: 'empty-diff'` earn
  `assurance.overall: 'strong'` alone (#457).
- **Phase 288** — a DRAFT whose Acceptance Criteria section yields zero parsed
  `### AC-N` blocks now fails loud instead of silently passing every gate
  vacuously (#460).
- **Phase 289** — `CADENCE_READ_ONLY` is now structurally enforced at the
  intelligence store's write entry points, leaving read-only investigation
  commands untouched (rec-20260822-003, rec-20260822-004, #463).
- **Phase 290** — Packs slice 1: added a `PackManifest` schema, `resolvePacks()`,
  and a `cadence doctor` pack-resolution check, with zero behavioral effect on
  gate computation (#467).
- **Phase 291** — Packs slice 2: a pack's `skillAudit.required` became a real
  behavioral contributor to `runSkillAuditCheck`'s effective-required set with
  per-requirement provenance, and unresolvable enabled packs now hard-refuse at
  settle (rec-20260822-010, #468).
- **Phase 292** — Packs slice 3: union pack-contributed
  `gates[].add` deltas into `effectiveGateSet()`'s output at every real call
  site, reflect enabled packs in `cadence config explain`'s current-tier row, and
  reject non-additive manifest shapes at parse time (rec-20260822-011, #469).
- **Phase 303** — Fixed two coverage-token tests (phases 300, 301) that hard-
  asserted a specific `.changeset/*.md` file exists, which a release's
  `changeset version` step would have permanently broken; extracted a shared
  helper that falls back to a pinned, verified CHANGELOG.md discriminator
  after consumption (rec-20260916-002).
- **Phase 304** — `doctor`'s `profileRemediationHint` now enumerates
  reachable profile×tier cells via `effectiveGateSet`, packs-aware,
  replacing the old hardcoded two-branch text (#498).
- **Phase 305** — fixed `settle run --deep` never committing in a project
  with CADENCE's own hooks installed: the host-cli verifier child's
  `UserPromptSubmit` hook no longer advances the state revision (issue
  #500, #503).
- **Phase 306** — `cadence tutorial`/`cadence demo` now read Node 24's
  spec-reporter `node --test` summary instead of only TAP, fixing a false
  "no test files found" on Node 24 (#502).
- **Phase 307** — settle's `ctx.diff()` now covers the phase's
  committed-since-divergence range, not just uncommitted changes, fixing
  `deep-verify`/`code-review`/`security-audit` rejecting fully-committed
  phases (issue #501, #504).
- **Phase 308** — `doctor`'s Codex hooks check verifies every expected hook
  entry is present instead of inferring completeness from one marker
  (#510).
- **Phase 309** — `cadence resume` no longer silently serves a stale
  handoff when a newer session doc lands without the local pointer being
  rewritten (rec-20260917-001, #511).
- **Phase 310** — `parseDraftMd` normalizes CRLF line endings so a
  DRAFT.md saved on Windows no longer fails with a misleading "missing
  frontmatter" error (#512).
- **Phase 311** — `--allow-skill-audit-miss` now records the bypass in
  `SUMMARY.gateBypasses`, not just stderr (rec-20260917-004, #515).
- **Phase 312** — `cadence/core-skills` declares `phase-build` as a
  required skill, the pack's first behavioral contribution and the
  corpus's first non-empty `skillAudit.provenance` (rec-20260917-007,
  #516).
- **Phase 313** — shipped the `systematic-debugging` skill, gated on the
  assumption ledger via `cadence assumption`, giving the ledger its first
  consumer (rec-20260918-002, #519).
- **Phase 314** — both host adapters' hook shims now pass the hook
  payload's `cwd` to the `cadence hook` subprocess, falling back to the
  shim's own cwd when absent or missing, so hooks fired inside a worktree
  land in that worktree's `.cadence/state.json` (rec-20260918-003, #524).
- **Phase 316** — checkpoint handoff schema reconcile: `cadence handoff`
  emits `cadence_handoff: 2` with a required `Open decisions` section, the
  checkpoint validator selects its section schema by that version, and two
  drift tests pin generator and validator together (#531).
- **Phase 317** — hook blocks are delivered as per-event JSON decisions on
  stdout with exit 0 instead of exit 2, which collapsed to a non-blocking 1
  under `powershell.exe` on Windows; adds `doctor`'s `hook-transport` check
  (rec-20260925-001, #541).
- **Phase 318** — Claude Code hook routing now forwards subagent
  `agentId`/`agentType`, making the subagent baseline, per-subagent edit
  tracking, and the `SubagentStop` safety net reachable through the real
  hook path (rec-20260926-001, #540).
- **Phase 319** — the host-cli provider launches npm-installed host CLIs on
  Windows without a shell, resolving the configured bin native-first
  (`.com`/`.exe`, then npm `.cmd` launchers run with Node), so
  `CADENCE_HOST_CLI_BIN=codex` no longer falls back to mock
  (rec-20260926-005, #543).
- **Phase 320** — successful settle prints a best-effort stderr notice when
  the settled phase has no ROADMAP/MILESTONES entry, the `phase-build` and
  `release-cut` checklists name both entries, and a record-integrity test
  requires them for every settled phase from 314 on (rec-20261004-001, #546).
- **Phase 321** — retargeted the stale `brace-expansion` 5.x override to
  the range key `brace-expansion@^5.0.0` → `^5.0.11` (resolving 5.0.12) and
  time-boxed an operator-approved exception for the unpatched `braces`
  advisory until 2026-11-18, unblocked by a patched `braces` or
  `@changesets/cli` 3.x (GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p,
  GHSA-vfj7-8cjw-p6xm, #547).
- **Phase 322** — on an IDLE checkout, `cadence status`, `.cadence/STATE.md`
  and the SessionStart banner stop presenting the checkout-local
  `activePhase` as current: STATE.md relabels it "last phase in this
  checkout", and `status` and the banner name the latest settled phase
  (derived from working-tree SUMMARY files carrying `stateAtSettle`), falling
  back to that label; `status --json` keeps `activePhase` and adds
  `lastSettledPhase` (rec-20261004-002).
- **Phase 323** — the Release workflow's post-publish npm verification now
  polls on a flat 15 s interval for up to 40 attempts (at least about 10
  minutes) instead of about 45 s, outlasting the registry edge's
  `max-age=300` packument cache, and logs one stderr progress line per miss;
  the `release-cut` skill now treats a red verify step as a real signal and
  names all five published packages (rec-20260802-005).
- **Phase 324** — fixed, rather than excepted, the three advisories that
  turned the required `security-success` check red: cadence-core's
  `@modelcontextprotocol/sdk` range moved to `^1.31.0` (resolving 1.32.1) and
  range-keyed overrides pin `proxy-addr` to `^2.0.8` and `source-map-js` to
  `^1.2.2` in this repository's lockfile (GHSA-6qxp-vccf-f47h,
  GHSA-jqcg-44mw-7w3h, GHSA-68fv-2mgg-jv7q, rec-20261007-001).
- **Phase 325** — phase 324's changeset test no longer breaks on release
  day: once `changeset version` consumes the changeset, its "only
  cadence-core, as a patch" and body assertions read the same facts back
  from the published packages' CHANGELOGs through two new pure test helpers,
  `findChangelogEntries` and `synthesizeConsumedChangeset`
  (rec-20261008-006).
- **Phase 326** — the operator docs now name all three required status
  checks on `main` (`ci-success`, `security-success`, `codeql-success`):
  CLAUDE.md, the `pr-land` and `release-cut` skills, `docs/release.md` and
  the two workflow aggregator comments no longer say only `ci-success` is
  required, and a doc-content test parses the recorded list from
  `docs/security/audit-exceptions.md` and guards the six files against the
  drift (rec-20261007-002).
- **Phase 327** — new read-only `cadence assurance report` rolls every
  `SUMMARY.json` up into un-gradable, gradable-but-never-graded and graded
  records (plus refused and unreadable), stored vs re-derived grades with
  the per-record delta, per-gate ran / skipped / not-recorded counts, the
  provider mix, bypasses and the evidence tally, as text or `--json`, with
  `--since <phase>`; at `7d96650` that is 155 / 96 / 86 of 337 records, and
  `272-01` and `282-01` re-derive strong → mixed (rec-20261010-002).
- **Phase 328** — fixed, rather than excepted, the docs site's dependency
  advisories (1 critical, 12 high, 11 moderate and 2 low in
  `website/pnpm-lock.yaml`, now 0 / 0 / 1 / 0) with an in-range refresh and
  five per-major-line overrides, and both audit scripts now take an optional
  project directory so the `audit` job also checks `website/`'s lockfile
  against the one exceptions table, with no new install or job; the one
  remaining moderate (`GHSA-rj75-hqrm-r3gf`) needs a cross-major bump and is
  left (rec-20260802-006).
- **Phase 329** — adopted `@changesets/cli` 3.x (Dependabot #474's
  substance, on a fresh branch), deleted the two override keys it left dead
  (`read-yaml-file`, `js-yaml`), and retired the `braces` audit exception
  before its 2026-11-18 expiry now that 3.x drops `braces` from the tree,
  leaving the exceptions table empty; `changeset version` was proven to keep
  the five-package lockstep bump (rec-20261010-007).
- **Phase 330** — cleared the root lockfile's 13 moderate advisories (11 of
  them — hono, qs, ip-address, fast-uri — on cadence-core's production path
  via the MCP SDK, plus the dev-only vitest pair) with caret `pnpm.overrides` floors at each
  advisory's strictest patched version in the private root manifest, taking
  root `pnpm audit` from 13 moderate to 0 with no published package change;
  the gate-severity question split out as rec-20261015-001
  (rec-20261008-002).
- **Phase 331** — checkpoint Arc A Phase 2: a byte-transparent
  `checkpoint statusline` wrapper records context usage (both units, raw,
  null/0 as unknown) to the nearest project's `.cadence/checkpoint/`, a
  transition table accepts CMD-C's 7 edges and rejects the other 29 pairs,
  and `checkpoint statusline-install` wraps a settings file's statusLine
  without touching anything else; byte transparency proven through Git Bash
  and `powershell.exe -Command`, core exports `atomicWriteText` (D-BR), and
  nothing blocks, injects, or registers a hook. Slice 331-02 fixed its red
  CI legs and code-review finding 7: a 1500 ms recording hold ceiling with a documented
  `CHECKPOINT_RECORD_DEADLINE_MS` override, one Node process instead of two,
  streamed inner stdout, and no crash when the statusline reader closes the
  pipe mid-run.
- **Phase 332** — a code-review HIGH or security-audit CRITICAL findings
  bypass (`--allow-code-review-failure`, `--allow-security-audit-failure` or
  `--force`) now leaves one `error`-severity `SUMMARY.json.gateBypasses`
  entry naming the flag the gate printed, so phase 283's cap holds the grade
  below `strong`; previously the bypass left no entry and could grade
  `strong`, as 331-01 did (rec-20261016-002).
- **Phase 333** — the shared vitest config now sizes the worker pool to the
  machine's cores, capped at 12 (`resolveMaxWorkers`). The old flat
  `maxWorkers: 12` oversubscribed the 3-vCPU macOS runner, so CLI-spawning
  tests there hit the 20 s timeout. Once fixed, `milestone.test.ts:124`
  went from 20.1 s to 1.85 s on macOS (rec-20261008-005, rec-20260918-004).
- **Phase 334** — cleared the two high advisories that failed
  `security-success` on every PR from 2026-10-21. The root fix raised the
  existing vite override to `^7.3.7` (GHSA-587h-7wmj-h5pm plus two moderate
  siblings against the dev-only vite 7.3.6) and added a launch-editor
  floor. The website fix added a markdown-it `^14.3.3` floor
  (GHSA-gfr2-rv44-r23c, which the root failure had masked). No published
  package changed.
- **Phase 335** — the handoff retention prune never deletes a git-tracked
  `SESSION-*.md` doc, in `cadence handoff` and in the `doctor --fix`
  handoff-retention repair alike. A best-effort `git ls-files` decides what
  is tracked; a failed lookup protects nothing, as before. When the budget
  would have pruned committed docs, one stderr notice names how many were
  kept (rec-20261016-004).
- **Phase 336** — checkpoint arc Phase 3: the `Stop` gate. It blocks once
  at the usage threshold and settles only on a SESSION doc that validates
  at `cadence_handoff: 2` with no unfilled sections. At the re-block ceiling
  it force-releases instead. A single-winner `SessionStart` reset and a
  managed-hook installer ship with it. A force-release inside a draft's
  window reaches `SUMMARY.gateBypasses` as `checkpoint-stop` /
  `ceiling-release`, so that slice can't grade `strong` (D-CE,
  `dec-20261022-002`).
- **Phase 337** — `cadence doctor` and `cadence onboard` no longer call a
  `host-cli` verifier ready when its binary is not installed. Readiness
  looks up `CADENCE_HOST_CLI_BIN` (default `claude`) the way the review
  spawn will; doctor's `verification-readiness` warns, naming the binary
  and every host-cli seam that will fall back to mock, and onboard's
  `--json` payload gains `seamsUnresolvable`. Login, reachability and the
  self-invocation guard are still checked only when a review runs
  (rec-20261027-001).
- **Phase 338** — cleared the three high advisories that failed
  `security-success` on every PR from about 2026-10-26: zod 4.4.3
  (GHSA-mrhx-c7xc-m3w5, root and website), body-parser 2.3.0
  (GHSA-27r3-jxmh-p828, root) and undici 8.11.2 (GHSA-xjj6-f33q-929c,
  website). Major-scoped caret override floors in the two private manifests
  resolve zod 4.6.7, body-parser 2.4.0 and undici 8.12.3. No published
  package changed (rec-20261027-002).
- **Phase 339** — DRAFT, SPEC and UI-SPEC files saved on Windows parse
  and edit correctly. A UTF-8 BOM, CRLF or lone-CR line endings no longer
  cause "missing frontmatter" or "status unknown" errors. `cadence draft
  set-objective/add-ac/add-task` keep a file's CRLF and BOM when they write
  it back (rec-20260918-005, rec-20260918-006, rec-20260918-007).
- **Phase 340** — `settle run`'s `draft-read` gate no longer refuses a
  DRAFT whose mtime changed but whose content did not, such as after a
  `git checkout`, pull or copy to another machine. `draft approve` stamps a
  normalized content hash, and a newer mtime refuses only when that hash
  differs; a match passes with a stderr notice. State approved before the
  stamp keeps the mtime-only check (dec-20261029-001; follow-ups
  rec-20261029-001, rec-20261029-002).
- **Phase 341** — new `cadence state save | load | list` carries the loop
  position between machines through snapshots committed in
  `.cadence/snapshots/` (the newest 3 are kept). `load` is a separate,
  refuse-first restore, so `cadence resume` stays read-only: it refuses
  unsafe path fields (never overridable), unknown state keys, another
  project, a missing phase directory, or local work since this machine's
  last sync, resets session counters, and backs up the replaced state to
  the new gitignored `.cadence/local/` (dec-20261029-001).
- **Phase 342** — decisions only. Files Cadence Studio's upstream asks
  in this ledger (rec-20261030-001..013) and retires the `needs-decision`
  backlog: 59 recs each get one recorded disposition
  (dec-20261030-001..059: 11 promote, 2 shipped, 22 reject, 24 defer),
  leaving 5 undecided, all new Studio asks. No product code changed.
- **Phase 343** — new `verification.fallback` config setting: under
  `"refuse"`, a verifier seam that cannot reach its configured real provider
  fails with an error naming the seam and the cause instead of silently
  continuing on mock, so settle (or `build task`, `draft approve`,
  `spec approve`) exits non-zero. Absent or `"mock"` keeps today's behaviour.
  `doctor` reports the effective value (rec-20261030-004).
- **Phase 345** — Claude Code's `PreCompact` hook now writes a
  machine-facts record to the gitignored `.cadence/local/precompact/`
  (newest five kept) before a compaction, with the trigger, loop and git
  facts, and the payload's field names only. It never blocks: core always
  exits 0 and the shim clamps a failed core exit to 0. The SessionStart
  banner and `cadence resume` point at a record newer than the last
  handoff. Codex stays unmapped (rec-20261101-001).
- **Phase 346** — bypass honesty: a failing suite let through by
  `--allow-failing-build` or `--force` now prints one stderr notice with the
  run's output tail (last 40 lines / 8 KiB, redacted) and is recorded as an
  `error` `SUMMARY.gateBypasses` entry, capping assurance at `mixed`; the
  tail itself is never recorded and never reaches notifier transports. A bare `--force` over
  assertion-mode coverage gaps is recorded as a `warn` bypass
  (rec-20260806-006, rec-20260726-005).
- **Phase 347** — `cadence settle run --dry-run` runs settle's
  preconditions, gates and post-gate checks with the same providers and
  bypass flags, stops before finalize, and reports what settle would decide
  (per-gate outcomes, findings, `would be attempt N of M`, `would notify:`);
  cadence writes and notifies nothing and spends no convergence attempt.
  Exit 0/1, or 2 with `--interactive` or `--ship-ref` (rec-20261113-001).
- **Phase 348** — output-tail redaction: four known secret shapes are now
  redacted from a failing suite's output tail (a credential flag or `-u` at
  the start of the text, a `/`-prefixed credential value holding `+` or `=`,
  a quoted auth header value, runs of passphrase words). Redaction is
  documented as best-effort, and `verification.buildTestOutputTail: "hide"`
  replaces the tail with a hidden notice and a line count; absent means
  show (rec-20261116-001, rec-20261117-002).
- **Phase 344** — host-cli review agents are spawned with isolation flags:
  `--ignore-user-config` for codex, `--setting-sources project
  --strict-mcp-config` for claude, chosen from a probe on the operator's PC.
  The flags are recorded on the SUMMARY's gate entry (`hostCliIsolation`),
  reported by `cadence doctor`, and turned off with
  `verification.hostCliIsolation: "off"`. The global `AGENTS.md`/`CLAUDE.md`
  and project-level files still reach the reviewer (rec-20261030-010).
- **Phase 349** — skill-audit names unobserved host hooks: the hook
  dispatcher stamps `session.lastHookEventAt` on every handled event
  (revision-exempt, throttled to about once a minute, cleared by
  `state load`). `build task` writes `hooksObserved` on the task row and,
  where host hooks are installed, prints a stderr notice when no hook fired
  in the last 30 minutes; `doctor` gains `host-hooks-liveness`; and settle's
  skill-audit refusal, dry-run reason and bypass reason name the tasks
  recorded without live hooks. The requirement and its refusal are
  unchanged (rec-20261117-001).
- **Phase 350** — bounded ACs and the literal AC pass: `draft check` warns
  with `UNBOUNDED_AC_THEN` when an AC's Then-text, up to its first
  `Not covered:` line, uses `any`, `every`, `each`, `same` or `unchanged`
  (whole words, case-insensitive); the warning never blocks and a
  warning-only check exits 0. The `bugfix` and `refactor` templates no
  longer trip it; the `phase-build` skill adds a literal DRAFT review, a
  literal AC pass after the whole-branch review and a `--dry-run` first
  settle; CLAUDE.md states the AC-authoring rules (rec-20261121-005).
- **Phase 351** — boundary-scan names its diff base: the settle-time gate
  retries the `origin/<integrationRef>` merge-base once, refuses when the
  remote-tracking ref resolves but its merge-base still cannot be computed
  (naming a shallow clone when that is the cause, bypassable unsealed with
  `--allow-boundary-scan-failure` or `--force`), and prints a stderr notice
  with the merge-base sha when it falls back to the local ref because
  `origin/<integrationRef>` did not resolve; `config.md` documents the four
  base sources (rec-20261125-001).
- **Phase 352** — boundary-scan bypasses are recorded: an unsealed
  `--allow-boundary-scan-failure` or `--force` past a `boundary-scan`
  refusal now emits one error-severity `boundary-scan-bypassed` anomaly per
  cause (files outside the boundary, or an `upstream-failed` merge-base)
  and records each as a `boundary-scan` entry in `SUMMARY.json.gateBypasses`,
  capping a `strong` `assurance.overall` at `mixed`; the gate's stderr line
  and provenance name the flag by one rule, `--allow-boundary-scan-failure`
  when it is set, else `--force` (rec-20261125-002).
- **Phase 353** — test files are type-checked: every package's `typecheck`
  script also compiles `src` and `tests` through a `tsconfig.test.json`, so
  a type error in a test file fails CI; types' five test errors are fixed,
  and core's 62 erroring test files are excluded as a baseline that a
  ratchet doc test lets shrink but not grow (rec-20261125-004).
- **Phase 354** — AC clause capture skips the heading: `parseDraftMd` and
  `parseSpecMd` share one clause rule that never searches the `### AC-N:`
  heading and finds Given, When and Then in order, each at a line start
  when one carries it, so a `Then ` in a heading or a Given no longer starts
  the Then-text early; one-line ACs parse as before, and over phases up to
  353 only two fields change (rec-20261124-001).
- **Phase 355** — build task names an upstream-failed base: when the
  merge-base of `origin/<integrationRef>` and `HEAD` cannot be computed,
  the record-time boundary/redundancy check says so (naming the
  `git fetch --unshallow origin` fix in a shallow clone) instead of
  printing `git unavailable`, and says when it sees working-tree changes
  only; what it records and refuses is unchanged (rec-20261125-003).
- **Phase 356** — MCP tool results keep stderr notices: when a tool writes
  to both stdout and stderr, its stderr notices now follow as a second text
  item instead of being dropped; the first item is unchanged, so `json: true`
  reports still parse and refusals keep their single item
  (rec-20260822-002).
- **Phase 357** — typecheck burn-down, batch 1: the four repo-root
  `scripts/*.mjs` modules core's tests import gained hand-written `.d.mts`
  declarations with an export-parity test, and the 14 test files they had
  kept out of the test typecheck now compile, shrinking core's ratchet
  baseline from 62 to 48 files (rec-20261127-001).
- **Phase 358** — typecheck burn-down, batch 2: a generic `findCheck` in
  the doctor test and the schema-defaulted `supersedes` / `archived` fields
  written out in 11 intelligence fixtures let 12 more test files compile,
  shrinking core's ratchet baseline from 48 to 36 files (rec-20261129-001).
- **Phase 359** — typecheck burn-down, batch 3: the schema-defaulted
  acceptance-criterion `name` and verifier `diffCapBytes` written out in
  11 test fixtures let those files compile, shrinking core's ratchet
  baseline from 36 to 25 files (rec-20261130-001).
- **Phase 360** — clear the cross-spawn critical advisory: a root
  `pnpm.overrides` floor (`cross-spawn@^7.0.0` → `^7.1.0`) moves the
  lockfile to 7.1.2 and turns `security-success` green again after
  GHSA-ghv9-86vm-4v8m blocked every merge; no published package changes
  (rec-20261201-001).
- **Phase 361** — docs sync: README, the guides, AGENTS.md, CONTRIBUTING.md,
  CLAUDE.md and `cadence explain` corrected against the code (MCP tool count,
  the 15-gate universe with `boundary-scan` outside the matrix, the caught
  `.skip` dodge, the verify-first Release re-run rule) and the guide gaps
  from phases 349–360 filled (rec-20261201-002).
- **Phase 362** — phase-scoped skill audit: the skill-invoke hook stamps
  each invocation's time and settle counts a required skill only when it ran
  at or after the active draft's open time, so skill-audit proves the skill
  ran during the slice, not sometime in the checkout (rec-20260917-006).
- **Phase 363** — skill stamps leave state.json: the stamps move to a
  per-machine, append-only `.cadence/local/skill-stamps/` read at audit time, fixing
  the lost-update, erased-stamp and stale-audit defects the Codex review of
  v1.77.0 found in phase 362 (rec-20261203-003).
- **Phase 364** — skill-audit slices counted by key, not clock: each draft
  records a random slice key, the skill-invoke hook writes it on every stamp
  (`"none"` outside a keyed slice), and settle counts a keyed slice's skills
  by key, so a backward clock or a skewed second machine cannot admit an
  invocation from before the slice (rec-20261203-004).
- **Phase 365** — skill-stamp cap never evicts an open slice's skill: a skill
  with a stamp in an open slice is exempt from the 100-skill cap, so a
  required skill invoked early in a slice keeps its stamp however many other
  skills run afterwards (rec-20261203-005).
- **Phase 366** — SessionStart names the freshest SESSION handoff: the banner
  carries a `Session handoff:` line pointing at the doc `cadence resume`
  resolves, so a session that starts after `/clear` or compaction knows a
  handoff is waiting (rec-20261210-002, D-CH).
- **Phase 367** — local hook commands the host's hook shell can run:
  `install --local` writes forward-slash paths, single-quoted for Claude Code
  (Git Bash, PowerShell) and Codex on Linux/macOS, unquoted for Codex on
  Windows (`cmd.exe`), with a new shim flag `--core-cli` so the core path
  reaches node as one argument; doctor warns on old backslash commands
  (rec-20261210-001).
- **Phase 368** — checkpoint silent passes: an invalid handoff doc left
  unchanged after a block now reaches the block ceiling and its force-release
  instead of passing silently, and a session reset while the checkpoint was
  armed prints one stderr line and is recorded by settle as a
  `checkpoint-stop` `session-reset` gate bypass (rec-20261210-003,
  rec-20261203-001).
- **Phase 369** — publish the checkpoint package: `packages/checkpoint`
  becomes the sixth lockstep package, `@thomas-powers-jr/cadence-checkpoint`
  with the `cadence-checkpoint` bin, install still opt-in; a
  `checkpoint-hooks` doctor check reports whether its Stop hook, SessionStart
  hook and statusline sensor are installed, and an install page explains what
  the threshold measures (rec-20261210-004).
- **Phase 370** — hook shims survive a core that exits before reading stdin:
  a shared host-toolkit guard ignores the closed-pipe error, so the shim
  exits with core's own code instead of crashing with exit 1; the likely
  cause of the macOS-only `shim-core-cli.test.ts` flake (rec-20261211-001).
- **Phase 371** — warn on unreviewed gate-changing phases: a new
  `verification.gateChangingPaths` list (default `[]`, off) makes
  `cadence draft check` warn `GATE_CHANGE_TIER` when a matching draft is
  declared below tier `complex`, and makes settle record a warn-severity
  `gate-change-review` entry in `gateBypasses` when `code-review` or
  `deep-verify` was missing, skipped or served by mock; neither blocks
  (rec-20261203-002, dec-20261203-001).
- **Phase 372** — `--json` on the nine mutating loop commands (`draft
  new/set-objective/add-ac/add-task/check/approve`, `build task`, `settle
  run`, `spec approve`): one `{ command, ok, exitCode, data, refusal }`
  envelope line on stdout with human text on stderr, and every refusal
  carries a stable `at` identifier and a reason (rec-20261030-001).
- **Phase 373** — a local branch named `origin/<integrationRef>` no longer
  stands in for the remote-tracking ref: the boundary-scan base, the
  review-diff base and the upstream phase-occupancy read pass
  `refs/remotes/origin/<integrationRef>` to git (rec-20261203-006).
- **Phase 374** — Cadence's hooks work from a project subdirectory: `cadence
  hook` walks up to the nearest `.cadence/config.json` or `.cadence/state.json`,
  stopping at the git top level, and this repository's own hook commands find
  their scripts through `git rev-parse --show-toplevel` (rec-20261212-001).
- **Phase 375** — the DRAFT parser reads bare comma-separated `files:` paths,
  treats `(none …)`, `n/a` and a dash as "no files", and `draft check` warns
  `FILES_NOT_PARSED` on other text it cannot read as a path; an empty
  `files:` line no longer captures the next line (rec-20261214-001).
- **Phase 376** — `cadence handoff` keeps a dotted branch name whole
  (`release/v1.69.1`, not `release/v1`) in a SESSION doc's `git_branch:` and
  State block (rec-20261009-001).
- **Phase 377** — clear the open Dependabot advisories: override floors and
  dependency bumps fix the root and website alerts (hono, @hono/node-server,
  fast-uri, minimatch via eslint, astro, i18next, semver,
  postcss-selector-parser, css-what across a major, and @vitest/mocker via
  vitest `^4.1.12` everywhere); the withdrawn picomatch exception row is
  removed; website minimatch stays on 10.x for typedoc (rec-20261216-001,
  rec-20261216-002).
- **Phase 378** — `@anthropic-ai/sdk` `^0.116.0` -> `^1.22.0` in
  cadence-core, superseding Dependabot #476: requests now send API version
  2026-10-21, which the providers' request shapes satisfy, and the API key
  as `Authorization: Bearer` (changeset `minor`); the SDK adds
  `@opentelemetry/api` as a transitive dependency; a real SDK client with an
  injected `fetch` now characterizes what the providers rely on
  (rec-20261216-003).
- **Phase 379** — clear the critical vite advisory GHSA-p4f5-76q4-ffq7:
  the root override key that holds vitest's dev-only vite peer on 7.x is
  raised in place from `^7.3.7` to `^7.3.8`, and the root lockfile resolves
  vite 7.3.8 (rec-20261216-004).
- **Phase 380** — `cadence doctor`'s `conduction-reachability` check reports
  the session axis only when the configured host CLI binary
  (`CADENCE_HOST_CLI_BIN`, from env or the project `.env`) is in the `claude`
  family, so a `codex` binary inside a Claude Code session is no longer shown
  as `blocked by session` (rec-20260927-001).
- **Phase 381** — `cadence doctor`'s `verification-readiness` check warns
  when deep-verify's `host-cli` binary is in the `claude` family and doctor
  runs inside a Claude Code session (`CLAUDECODE=1`), where the
  self-invocation guard forces every deep-verify review to mock (or refuse);
  a `codex` binary is not flagged (rec-20261030-005).
- **Phase 382** — `cadence verify phase` names a failed test command by its
  program only on stderr (`node [arguments not shown]`), following
  dec-20261116-001 like settle's notices, so arguments that may hold secrets
  are no longer printed (rec-20261121-002).
- **Phase 383** — a doc-content test scans every `.ts` file under
  `packages/*/tests/` for a raw read of a specific `.changeset/*.md` with no
  `existsSync` guard, so a test that
  would break once the release consumes its changeset fails in CI first
  (rec-20261008-007).
- **Phase 384** — `boundary-scan` and `build task` read git's file lists
  with `-z`, so a file name with non-ASCII letters or spaces is matched
  against the DRAFT and reported as written, not quoted and octal-escaped
  (rec-20261203-007).
- **Phase 385** — `cadence init` takes `--test-command <cmd>` and a
  repeatable `--test-glob <glob>`, which replace the derived
  `verification.testCommand` and `verification.testGlobs` in init's one config
  write; a flag command is shown by program only (rec-20261030-008).
- **Phase 386** — `--allow-stale-draft` and `--allow-open-tasks` (or bare
  `--force` over open tasks) are now recorded in `SUMMARY.json.gateBypasses`,
  as `warn` and `error` entries; the open-tasks bypass also prints a stderr
  line and caps `assurance.overall` at `mixed` (rec-20260917-005).
- **Phase 387** — each failing `code-review` now prints a
  `convergence attempt N of M` stderr line naming the draft's
  `<id>-CODE-REVIEW.json` budget, which persists across settle runs and counts
  bypassed reviews; `config.md`, `concepts.md` and the
  `--allow-code-review-failure` docs say so (rec-20260806-007).
- **Phase 388** — on an IDLE checkout, the context packet, `cadence inspect`
  and the `cadence handoff` doc (and the MCP handoff and resume tools) name
  the latest settled phase instead of the checkout-local `activePhase`; JSON
  adds `lastSettledPhase`, and the handoff `active_phase:` key stays raw
  (rec-20261004-007).
- **Phase 389** — the website lockfile resolves parse5 8.1.1 through two
  dependent floors (`hast-util-raw` ^9.2.2, `hast-util-from-html` ^2.1.0),
  clearing GHSA-wp8c-jm64-5g84 (high), which had turned `security-success`
  red on every PR.
- **Phase 390** — AI-first onboarding, step 1: `cadence init` writes test
  globs that match JavaScript test files, the `/cadence-build` and
  `/cadence-check` hints show arguments the CLI accepts, the draft templates
  declare `stop:` conditions so CADENCE no longer warns about its own
  template, and the docs and CLI text say that a non-TTY `draft approve`
  auto-passes unless `CADENCE_REQUIRE_TTY=1` is set.
- **Phase 391** — the quickstart walkthrough, the `cadence init --demo` route
  and the README's first real phase settle under init's defaults instead of
  ending in a refusal, and tests run the docs' own commands.
- **Phase 392** — a test's `git commit` no longer starts git's background
  maintenance, the likely cause of a random macOS CI failure on
  `.git/objects/maintenance.lock`.
- **Phase 393** — the website lockfile resolves domutils 4.1.2 through a
  css-select ^7.0.0 override, clearing GHSA-42h4-gpjh-8xhf and
  GHSA-67qx-9g9r-35qr (both high), which had turned `security-success` red.
- **Phase 394** — the settle result says in plain words whether the work is
  finished and why not (`data.messages`), and gives the cause of a refusal as
  structured facts (`data.refusal.causes`).



## Post-v1.0 (not scheduled)

- Multi-host adapter re-introduction — **Codex shipped as v1.13.0 (above, 2026-06-06)**. **OpenCode evaluated and REJECTED as the third adapter (2026-06-06)** — its gating cannot be made airtight, which breaks CADENCE's core "refuses to settle unverified work" guarantee: (a) the `tool.execute.before` pre-tool hook does **not** fire for subagent or MCP tool calls (sst/opencode #5894, #2319), so edits leak past the gate; (b) there is **no clean per-turn Stop** hook — only `session.idle`/`session.deleted` — so the session-stop/settle gate maps poorly; (c) the plugin API is young/moving with no stability promise. Also a structural mismatch: OpenCode plugins are **in-process Bun TS modules** (`.opencode/plugin/`), not external stdin-JSON hook subprocesses, so the shim would have to be a generated plugin module shelling back to the `cadence` CLI. Building it would force overclaiming the gate (against the project's verifiable-claims bar) or shipping a visibly hollow gate. Revisit only if OpenCode closes the subagent/MCP hook gaps. Aider remains ruled out (no hook system). No clear fourth-host candidate today.
- Continuity-runtime direct integration (currently abstract via webhook).
- DESIGN.md §4.4 softCap tightening (notification-target cap once continuity-runtime ships).
- Performance benchmarks of the gate stack.
- Structured logging / OpenTelemetry export.
- ~~Server-side CI enforcement (currently client-side only via `.githooks/pre-push`).~~
  Shipped: the `ci-success` check has been required + `enforce_admins`-protected on `main`
  since phases 49–50 (confirmed live throughout this session's own PRs).
- Backlog parking lot file (`.cadence/BACKLOG.md` or similar).
- Deferred open questions: 23.1 follow-ups, 24.3 timing, 26.2 CLAUDE.md content.
- Intelligence module internal seams (architecture review 2026-05-25 candidate #6 — *speculative*). Trigger: first markdown-render change touching ≥ 4 files in `packages/core/src/intelligence/`.
