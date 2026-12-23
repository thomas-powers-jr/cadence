# Roadmap

> Locked direction for **v0.3.0 → v1.0**. Single source of truth for what's left. Each phase below gets its own DRAFT.md under `.cadence/phases/<phase-id>/` when work begins; this file stays at the strategic level.

**Anchor decisions** (set 2026-05-14 in `/superpowers:write-plan` session):

- **v1.0 = feature-complete.** Every gate in DESIGN.md §4.1 fires. The matrix in §4.2 is no longer decorative.
- **Single-host v1.0.** Claude Code only. Codex / Aider / OpenCode are post-v1.0.
- **continuity-runtime stays abstract.** Webhook (Phase 19.1) is the seam. No direct integration.
- **CI-only, no publish automation.** GitHub Actions runs tests on PR. Releases stay hand-cut until v1.x.
- **Cost-tiered milestone breakdown.** v0.4 cheap → v0.5 medium → v0.6 expensive → v0.7 ergonomics → v0.8 CI → v1.0 ceremony.
- **Verifier-agent gates reuse `--deep` shape.** Each new agent gate (code-review, plan-review, security-audit, per-task-verify) gets a `Verifier`-style interface with `mock` + `anthropic` providers. Phase 15 patterns are the template.
- **Manual approve = interactive Y/N.** `cadence draft approve` on strict profile prompts before BUILD transition.
- **Per-task-verify = verifier agent.** Per-task verifier runs on each `cadence build task` outcome (LLM cost; opt-in via gate set).

---

## v0.4.0 — Cheap gates + telemetry truth

**Theme:** Close the no-LLM gaps. Make telemetry mean something. Wire the cheap gates that ship decoratively.

### Phase 23.1 — DRAFT-read mtime gate

**Objective.** DESIGN.md §4.1 lists `draft-read` as a cheap gate; it appears in every cell from `standard × standard` rightward. Today nothing reads the DRAFT.md or records its mtime. Add a state field `state.draftReadAt: ISO8601` recorded when `cadence draft approve` succeeds; `cadence settle run` refuses if the DRAFT.md mtime is newer than `draftReadAt` (the human edited the DRAFT after approving but before settling — read it again). `--allow-stale-draft` bypasses per-invocation.

**Files.**
- `packages/types/src/state.ts` — add `draftReadAt?: string` to `CadenceStateZ`.
- `packages/core/src/cli/commands/draft.ts` — `approve` writes `state.draftReadAt = new Date().toISOString()`.
- `packages/core/src/cli/commands/settle.ts` — gate check + `--allow-stale-draft` flag.
- `packages/core/tests/cli/settle.test.ts` (or new `tests/cli/draft-read-gate.test.ts`).
- DESIGN.md §4.1 — note `draft-read` shipped Phase 23.1.

**ACs.** (1) `draftReadAt` recorded on approve. (2) Settle refuses on mtime-newer-than-draftReadAt. (3) `--allow-stale-draft` bypasses. (4) Gate only fires when `'draft-read' ∈ gateSet.gates`. (5) Backwards-compat: existing state.json without `draftReadAt` treats the gate as never-fired (no refusal).

### Phase 23.2 — coherence-warn anomaly emission

**Objective.** §3.3 enumerates `coherence-warn` as a §3.3 anomaly trigger but `collectAnomalies` doesn't emit one. Wire emission at `cadence draft check` AND `cadence draft approve` per `severity: 'warn'` coherence issue (blockers already refuse; warns flow through). Source field `coherence.check` vs `coherence.approve`.

**Files.**
- `packages/types/src/anomaly.ts` — extend `AnomalyTypeZ` to include `'coherence-warn'`. **Schema breakage acceptable**: legacy log entries are operational state, not durable data.
- `packages/core/src/cli/commands/draft.ts` — emit warn events through `selectNotifier`.
- `packages/core/src/notify/collect.ts` — leave settle-side untouched (no settle-time coherence check today).
- `packages/core/tests/cli/draft-check.test.ts` + `draft-approve.test.ts` — extend with anomaly assertions.
- DESIGN.md §3.3 row for `coherence-warn`.

**ACs.** (1) New `coherence-warn` event type accepted by schema. (2) `draft check` emits one event per warn issue. (3) `draft approve` emits one event per warn issue before transitioning. (4) Gate-aware: `'anomaly-notify' ∉ gateSet.gates` ⇒ no emission. (5) Schema bump documented in CHANGELOG.

### Phase 23.3 — loop-violation anomaly emission

**Objective.** §3.3 enumerates `loop-violation` as an anomaly trigger. `LoopViolationError` is thrown at multiple sites (settle, build/record, draft commands) — none emit. Wire emission in the dispatcher / catch sites with `severity: 'error'`, `source: 'loop'`, `context: { expected, actual }`.

**Files.**
- `packages/types/src/anomaly.ts` — extend `AnomalyTypeZ` to include `'loop-violation'`.
- `packages/core/src/errors.ts` — `LoopViolationError` may grow `expected` + `actual` fields if not already there.
- `packages/core/src/cli/commands/settle.ts` + `build.ts` + `draft.ts` — catch-and-emit at the top-level try/catch where `LoopViolationError` is currently caught.
- New `packages/core/tests/notify/loop-violation.test.ts`.
- DESIGN.md §3.3 row for `loop-violation`.

**ACs.** (1) New `loop-violation` event type accepted by schema. (2) Each catch site emits exactly one event before exiting with code 1. (3) Event carries the `expected` and `actual` loop positions in context. (4) Gate-aware. (5) Existing settle/build/draft refusal exit codes unchanged.

### Phase 23.4 — `skillAudit` wiring + real `tokenUtilization`

**Objective.** `config.telemetry.skillInvocations: true` and `config.telemetry.tokenUtilization: true` both exist as boolean knobs but neither populates anything real. `state.skillAudit.invoked[]` is always empty; `tokenUtilization` increments by `+0.01` per user-prompt event (proxy, not a real signal). Wire both from real signals.

**Files.**
- `packages/types/src/state.ts` — `SkillInvocation` record shape if not already there.
- `packages/core/src/hooks/handlers.ts` — `handleUserPrompt` reads tool invocations from `ctx.raw` and appends to `state.skillAudit.invoked[]` when the tool name matches a known cadence skill set (or a configurable matcher). `tokenUtilization` switches to a heuristic that reads the actual token count from `ctx.raw` if the host provides it (Claude Code does in some hook payloads); falls back to the existing `+0.01` proxy with a one-time stderr note.
- `packages/host-claude-code/src/event-map.ts` — extend `extractPayload` to pull skill-invocation + token-count signals from raw payloads when present.
- `packages/core/tests/hooks/handlers.test.ts` — extend.
- DESIGN.md note: telemetry signals now load-bearing.

**ACs.** (1) `state.skillAudit.invoked` grows with each tool invocation that matches a skill name. (2) `state.skillAudit.required[]` semantics defined (a config-set list of skills the user expects to invoke at least once per session — if missing at SessionStop, emit a `skill-audit-miss` anomaly). Actually, defer the `required` part to a follow-up phase; 23.4 just wires `invoked`. (3) `tokenUtilization` reads real token counts when the host provides them; documents the fallback path. (4) `cadence status --json` exposes the populated `skillAudit.invoked` array. (5) Backwards compatible with state.json files lacking these fields.

---

## v0.5.0 — Medium gates

**Theme:** Confirmation gates and the first verifier-agent rollout on a non-AC dimension (code review).

### Phase 24.1 — Manual approve gate (interactive Y/N)

**Objective.** DESIGN.md §4.1 lists `approve` under medium-cost gates. Today `cadence draft approve` is non-interactive (just transitions state). Wire an interactive Y/N prompt when `'approve' ∈ gateSet.gates` (all strict cells + `standard × standard`+). Reuse the Phase 16 prompter abstraction.

**Files.**
- `packages/core/src/cli/commands/draft.ts` — approve action gains a prompter call when gated. Reuses `StdinPrompter` / `ScriptedPrompter` (Phase 16).
- New: `tests/cli/draft-approve-gate.test.ts` using `CADENCE_PROMPTER_SCRIPT` env-var seam.
- DESIGN.md §4.1 — `approve` shipped Phase 24.1.

**ACs.** (1) `cadence draft approve` prompts `Approve and enter BUILD? [y/n]` when gated. (2) `y` proceeds; `n` exits 1 cleanly with no state change. (3) Optional `--no-approve` bypasses the gate per-invocation. (4) Non-TTY refusal unless `--no-approve` (mirrors Phase 16 walker). (5) Gate-aware: outside the gate set, behavior unchanged.

### Phase 24.2 — Per-task verifier agent

**Objective.** DESIGN.md §4.1 lists `per-task-verify` under medium-cost gates (strict × standard+). Each `cadence build task <id> --status=DONE` outcome runs a per-task verifier on just that task's files. Reuses the `Verifier` interface from Phase 15 with a new `PerTaskVerifier` shape (input = `{task, files, diffSinceLastTask}`; output = `pass | concerns | refuse`). Refuse blocks the DONE recording.

**Files.**
- `packages/core/src/verify/per-task.ts` (new) — `PerTaskVerifier` interface + `MockPerTaskVerifier` + `AnthropicPerTaskVerifier`.
- `packages/types/src/config.ts` — `config.perTaskVerifier.provider: 'mock' | 'anthropic'`.
- `packages/core/src/cli/commands/build.ts` — gate-check before `recordTaskOutcome`.
- New: `tests/verify/per-task.test.ts`.
- DESIGN.md §4.1 — `per-task-verify` shipped Phase 24.2.

**ACs.** (1) `Verifier`-style interface for per-task. (2) `Mock` passes iff `files` non-empty and `diff` non-empty (deterministic). (3) `Anthropic` LLM call with prompt-cached system prompt. (4) Gate-aware. (5) `--allow-per-task-failure` bypass. (6) Failures recorded into PROGRESS.json + emit `per-task-fail` anomaly (new event type — `AnomalyTypeZ` schema bump; document in CHANGELOG).

### Phase 24.3 — code-review verifier agent

**Objective.** DESIGN.md §4.1 lists `code-review` under medium-cost. Strict-profile cells reference it. Runs on settle (or maybe at task close — pick one). Same shape as `--deep` verifier from Phase 15. Output: per-file findings (HIGH / MEDIUM / LOW severity). HIGH findings emit a `code-review-high` anomaly (new `AnomalyTypeZ` member — schema bump; shipped 17.1 schema has six types only). HIGH refuses settle unless `--allow-code-review-failure`.

**Files.**
- `packages/core/src/verify/code-review.ts` (new).
- `packages/core/src/cli/commands/settle.ts` — wire gate.
- `packages/types/src/config.ts` — `config.codeReview.provider`.
- `packages/types/src/summary.ts` — `Summary.codeReview?: Record<file, Finding[]>`.
- New: `tests/verify/code-review.test.ts`.
- DESIGN.md §4.1 — `code-review` shipped Phase 24.3.

**ACs.** (1) `CodeReviewVerifier` interface with mock + anthropic. (2) Mock: passes empty diff; flags any `console.log` left in source (deterministic heuristic). (3) Anthropic: per-file review with Zod-typed findings. (4) HIGH findings emit `code-review-high` anomaly via existing event type. (5) HIGH refuses settle unless `--force` or `--allow-code-review-failure`. (6) Summary records findings.

---

## v0.6.0 — Expensive gates

**Theme:** The strict-profile-only gates that round out the matrix.

### Phase 25.1 — plan-review verifier agent

**Objective.** DESIGN.md §4.1 lists `plan-review` as an expensive gate (strict × complex). Runs at DRAFT time — verifies the proposed plan (DRAFT.md content) is coherent, decomposes the right way, and has the right ACs for the goal. Same shape as `--deep` but input is the DRAFT.md text itself, not the diff.

**Files.**
- `packages/core/src/verify/plan-review.ts` (new).
- `packages/core/src/cli/commands/draft.ts` — gate-check at `draft approve` time (before transition to BUILD).
- `packages/types/src/config.ts` — `config.planReview.provider`.
- New: `tests/verify/plan-review.test.ts`.
- DESIGN.md §4.1 — `plan-review` shipped Phase 25.1.

**ACs.** (1) `PlanReviewVerifier` interface, mock + anthropic. (2) Mock: passes iff `acceptanceCriteria.length >= 1` and every AC has non-empty `given/when/then` (deterministic). (3) Anthropic: holistic review with structured output (severity + findings + suggested-edits). (4) Gate-aware. (5) Refuses approve on `pass=false` unless `--allow-plan-review-failure`.

### Phase 25.2 — security-audit verifier agent

**Objective.** Strict × complex only. Final gate before settle. LLM-driven security pass on the diff. Heavy and expensive — only fires on complex+strict, which is the rarest cell.

**Files.**
- `packages/core/src/verify/security-audit.ts` (new).
- `packages/core/src/cli/commands/settle.ts` — wire gate (after code-review, before SUMMARY write).
- `packages/types/src/config.ts` — `config.securityAudit.provider`.
- `packages/types/src/summary.ts` — `Summary.securityAudit?: Finding[]`.
- New: `tests/verify/security-audit.test.ts`.
- DESIGN.md §4.1 — `security-audit` shipped Phase 25.2.

**ACs.** (1) `SecurityAuditVerifier` interface, mock + anthropic. (2) Mock: scans for hardcoded `Authorization:` headers and JWT-shaped strings; deterministic. (3) Anthropic: full prompt with OWASP awareness. (4) CRITICAL severity refuses settle unless `--allow-security-audit-failure`. (5) Findings recorded into SUMMARY.

---

## v0.7.0 — Operator ergonomics

**Theme:** Friction reduction for new + existing users. No new gates.

### Phase 26.1 — `cadence init` UX polish

**Objective.** Today's `cadence init` writes `.cadence/config.json` + skeleton files. Polish: prompt for project name interactively (if no `--name`), suggest a profile based on git history (lots of commits → standard; bare repo → auto), show a one-screen summary of what was scaffolded, link to README.

**Files.**
- `packages/core/src/cli/commands/init.ts`.
- Refresh `tests/cli/init.test.ts`.
- README — update the "Try it" block to match new flow.

**ACs.** (1) Interactive name prompt when `--name` absent. (2) Profile suggestion heuristic + override. (3) Post-init summary on stdout. (4) Non-TTY skips prompts, defaults applied. (5) Existing tests pass + new TTY-mode test.

### Phase 26.2 — `CLAUDE.md` scaffold

**Objective.** Cadence users running through Claude Code get a `CLAUDE.md` written by `cadence init` (or a separate `cadence init --claude-md` flag) that primes Claude on the project's loop, profile, and where state lives. Reduces orientation-tax per session.

**Files.**
- `packages/core/src/cli/commands/init.ts` — add `--claude-md` flag (or always-write).
- `packages/core/src/init/claude-md-template.ts` (new) — template generator.
- New: `tests/cli/init-claude-md.test.ts`.
- README — note the new file.

**ACs.** (1) `cadence init` (or `--claude-md`) writes a `CLAUDE.md` at repo root. (2) Template names the active profile, points at DESIGN.md, lists key commands. (3) Idempotent: re-init preserves user edits if file has no managed marker. (4) Honored by Claude Code on next session start. (5) Documented in README.

### Phase 26.3 — `status anomalies` polish: `--tail` follow mode

**Objective.** `cadence status anomalies` currently does one-shot read. Add `--tail [--follow]` for live-tailing the NDJSON log as new events arrive. Useful when running `cadence settle` in a background terminal and watching events stream into another.

**Files.**
- `packages/core/src/cli/commands/status.ts` — extend the `anomalies` subcommand.
- New: `tests/cli/status-anomalies-tail.test.ts`.
- README — extend the reader section.

**ACs.** (1) `--tail` prints the last N (default 20). (2) `--follow` keeps the file open and streams new events. (3) Ctrl-C exits cleanly. (4) Combines with `--type` filter. (5) Non-TTY falls back to non-follow mode.

---

## v0.8.0 — CI

### Phase 27.1 — GitHub Actions tests-on-PR

**Objective.** `.github/workflows/ci.yml` runs `pnpm install && pnpm turbo run lint typecheck test build` on every PR + push to main. Matrix: Node 20 + Node 22. No publish automation.

**Files.**
- `.github/workflows/ci.yml` (new).
- Possibly `.github/dependabot.yml` for dep hygiene.
- README — add a CI badge.

**ACs.** (1) CI runs on PR + push to main. (2) Matrix Node 20 + 22. (3) Tests + lint + typecheck + build all green. (4) Failed CI blocks merge (branch protection — manual GitHub setup, documented). (5) README badge.

---

## v1.0.0 — Release ceremony

### Phase 28.1 — Cut v1.0.0

**Objective.** Final release. All §4.1 gates ship. CHANGELOG updated with the v0.4–v0.8 spread. README v1.0 banner. Tag created locally, push gated on user.

**Files.**
- `packages/{core,types,testkit,host-claude-code}/package.json` — `0.8.0` → `1.0.0`.
- `CHANGELOG.md` — `[1.0.0] - YYYY-MM-DD` entry.
- README — banner refresh.
- DESIGN.md §10 — tick `Phase 28.1 — v1.0.0 release`.

**ACs.** (1) All four packages at `1.0.0`. (2) CHANGELOG fully populated. (3) Annotated tag `v1.0.0` created locally. (4) Push gated on user approval. (5) Full suite green.

---

## Open questions (resolve when each phase starts)

- **23.1** — Should `draftReadAt` also be bumped by `cadence draft check`? (Probably not — check is read-only.)
- **23.4** — ✓ **RESOLVED (Phase 34.1):** `required[]` = DRAFT frontmatter `requiredSkills` ∪ `config.skillAudit.required`, enforced at `settle run` (declaration = opt-in; unconditional `skill-audit-miss` anomaly; `--allow-skill-audit-miss` bypass). 23.4's AC-2 SessionStop-anomaly idea superseded by the settle-time check.
- **24.2** — Should `per-task-verify` fire at `--status=DONE` only, or also at `BLOCKED` / `NEEDS_CONTEXT`? (Probably DONE only — others are explicit human escalations.)
- **24.3** — Code review runs at settle or per-task close? (Plan says settle; revisit if per-task gives better feedback loop.)
- **25.1** — `plan-review` at `draft new` (before approve) or at `draft approve` (gates BUILD entry)? (Plan says approve-time; consider draft-new for stricter profiles.)
- **25.2** — Security-audit triggers on every settle, or only on strict×complex per matrix? (Per matrix — keep it expensive-by-default.)
- **26.2** — CLAUDE.md content: should it embed `cadence status` output as a section the agent re-reads each session? Or just a static project blurb? (Brainstorm at phase start.)
- **29.1** — Foreign project: **RESOLVED — `~/Documents/Projects/continuity-runtime`** (temporarily abandoned, usable as a test target). Real 75-commit history not shaped for cadence; **npm single-package** (`package-lock.json`, `src/`+`tests/`, no `packages/`) so the default `testGlobs=packages/**/*.test.ts(x)` *should* miss its tests — the highest-value pre-publish finding. biome (≠ cadence eslint), vitest, TypeScript; clean tree, no `.cadence/`. **Two caveats to carry into 29.1-DRAFT:** (a) pre-existing `.claude/` + `.planning/` — `.planning/` is harmless GSD residue, but `.claude/` means host-install must *merge into* a non-empty `.claude/settings.json` (in-scope whether wanted or not — and a realistic user condition). (b) Same TS+vitest family → stresses layout/tooling foreignness, **not** language foreignness; "are gates JS-tuned" stays an explicit out-of-scope boundary (documented, or a later phase).
- **29.2** — `anthropic` providers cost real API spend per run. Cap to one strict×complex phase, or sweep every anthropic gate at least once? (Plan: one representative phase that trips all five gates; widen only if findings warrant.)
- **30.1** — changesets vs hand-rolled release workflow; public npm vs private registry; npm provenance on/off. (Brainstorm at 30.1-DRAFT — this is the irreversible-once-published decision.)

---

## Process decision — stay on the CADENCE loop, do not migrate to GSD (2026-05-15)

**Decided:** development process stays on the dogfooded CADENCE `DRAFT → BUILD → SETTLE` loop with `.cadence/` as the single system of record. We will **not** move the meta-process onto GSD (`.planning/`, `gsd-*` skills). Settled — do not re-litigate without a material change in the reasons below.

**Why:**
1. **Dogfooding is the validation strategy, not a habit.** v1.1's entire thesis is that CADENCE needs more real-loop miles. Running phases through GSD instead would zero out the very coverage this milestone exists to add — self-undermining.
2. **Two planning systems = split brain.** ROADMAP/state live in `.cadence/`; GSD wants its own `.planning/` roadmap + state machine. No clean "GSD owns process, CADENCE owns code" seam — both *are* the process. Dual systems mean drift + import/conflict tax.
3. **Process maturity already present.** Two-commit-per-phase, annotated milestone tags, conventions doc, handoffs, green dogfood loop. GSD's heavy machinery (research / plan-check / verify subagents, parallel waves, convergence) solves problems a solo, well-scoped, full-context project does not have.

**Escape hatch (the only sanctioned GSD/superpowers use):** borrow individual skills as point tools at irreversible / high-ambiguity junctures only — system of record stays `.cadence/`. Pre-approved:
- `brainstorming` / `grill-me` before **Phase 30.1** (publish is irreversible — Open question 30.1 already flags it).
- `grill-with-docs` to pressure-test the **Phase 29.1** foreign-project pick.

Revisit only if: a second host returns (multi-host coordination), the team grows past solo, or a phase genuinely needs parallel-wave execution the CADENCE loop can't express.

---

## v1.1.0 — Battle-test shakedown + publish pipeline

**Status:** v0.4 → v1.0 fully shipped (Phases 13–28.1), tagged through `v1.0.0`, pushed. Loop IDLE. v1.1 thesis: **CADENCE has only ever run its own happy path (`auto × standard`, `mock` providers, one host, one OS, one project — itself). Self-dogfood validated the spine; it cannot validate "works because the project IS cadence."** Phases 29.x close the validation gap; 30.1 ships publish — and is **gated on 29.4** so we never publish an untested loop. Server-side CI enforcement, the backlog parking lot, and the deferred open questions (23.1 / 23.4 / 24.3 / 26.2) move to **v1.2+** to keep this milestone tight. (23.4 resolved — Phase 34.1; see v1.2 feature-expansion.)

### Phase 29.1 — Real-project shakedown (foreign repo)

**Objective.** Run CADENCE end-to-end on a **non-cadence** project. `cadence init` a real codebase (greenfield or small existing project with ≥1 real feature), then drive ≥2 real phases through `DRAFT → BUILD → SETTLE` at the default `auto × standard`. Goal is the blind-spot catch: assumptions that only hold because the dogfood target is cadence itself (path layout, monorepo shape, test-glob defaults, git-history heuristics in `init`).

**Files.**
- `.cadence/shakedown/29-01-FOREIGN.md` (new) — the foreign project chosen, commands run, every friction point / bug / surprising default, verbatim error text.
- No `packages/**` changes in this phase — observation only; fixes land in 29.4.

**ACs.** (1) A non-cadence project initialized via `cadence init` (record the `--gate-profile` suggestion vs. what was correct). (2) ≥2 phases taken full-loop to a written SUMMARY on that project. (3) Friction log captures every deviation from documented behavior with verbatim output. (4) Each finding tagged `bug | docs | ux | works-as-designed`.

---

### Phase 29.2 — Expensive-gate live exercise (strict×complex, `anthropic` providers)

**Objective.** Exercise the matrix surface that has **never run through a real loop** — only unit tests (handoff convention: 25.x gates tested, not dogfooded). Run ≥1 phase at `strict × complex` with `verifier/codeReview/perTaskVerifier/planReview/securityAudit` provider = `anthropic` and a live `ANTHROPIC_API_KEY`, so plan-review (`draft approve`), per-task-verify, code-review, deep verifier, and security-audit (`settle run`) all fire against real input.

**Files.**
- `.cadence/shakedown/29-02-EXPENSIVE.md` (new) — per-gate: did it fire, real verdict, false-positive/negative assessment, latency, rough token cost.
- Config diffs (provider/profile) recorded in the report; no committed config flip (the dogfood loop must stay `auto × standard` per handoff convention — use a scratch config or env override).

**ACs.** (1) One phase reaches BUILD through a live `anthropic` plan-review at `draft approve`. (2) per-task-verify + code-review + deep verifier produce real (non-mock) verdicts on real diff. (3) security-audit runs on a real `git diff` at settle. (4) Each gate's real-world precision assessed (false positive / false negative / sane) with the model's actual output quoted. (5) `--allow-*-failure` and `--force` bypasses confirmed to behave as documented when a real gate refuses.

---

### Phase 29.3 — Interactive / approve TTY exercise

**Objective.** The manual `approve` prompt and `--interactive` AC walker are only ever driven by `CADENCE_PROMPTER_SCRIPT` in tests — never a real TTY. Exercise both interactively by a human and confirm the non-TTY refusal paths (CI, piped stdin) match the README.

**Files.**
- `.cadence/shakedown/29-03-TTY.md` (new) — transcript notes: prompt clarity, retry behavior, the `n`/empty/3-retry refusal, `--no-approve`/`--no-interactive` bypass, non-TTY stderr message wording.

**ACs.** (1) `draft approve` y/n prompt driven on a real TTY incl. the refuse-and-leave-state-untouched path. (2) `settle run --interactive` walked per-AC on a real TTY with pass/fail/skip + note. (3) Non-TTY refusal verified for both gates (clear stderr, exit 1). (4) Any wording/UX friction logged for 29.4.

---

### Phase 29.4 — Shakedown remediation

**Objective.** Fold every `bug`/`docs`/`ux` finding from 29.1–29.3 into real fixes. This is the gate before publish: if the shakedown found nothing, that itself is the (verified) result. `works-as-designed` items are closed with a one-line rationale, not changed.

**Files.**
- `packages/**` — fixes per finding (scoped by the reports).
- `README.md` / `DESIGN.md` — doc corrections for any behavior the shakedown proved misdocumented.
- `.cadence/shakedown/29-04-REMEDIATION.md` (new) — finding → disposition (fixed-commit / doc-fixed / wontfix-rationale) table.

**Depends on.** 29.1, 29.2, 29.3.

**ACs.** (1) Every `bug` finding either fixed (with test) or explicitly deferred to v1.2 with rationale. (2) Every `docs` finding corrected in README/DESIGN. (3) Remediation table maps each finding to disposition. (4) Full suite green after fixes. (5) No open `bug`-tagged finding remains undispositioned.

---

## v1.1.0 — Publish pipeline

### Phase 30.1 — Publish pipeline

**Status: ✓ Delivered v1.1 via the reversible proof path** (dogfood phase `33-publish-pipeline`/`33-01`). Metadata hardened on the 3 publishable packages (`@cadence/testkit` → `private`, dev-only); `scripts/publish-proof.mjs` proves real `pnpm publish` → clean-install → no `workspace:` leak → both bins run against an ephemeral local verdaccio with Windows-safe teardown; public `pnpm publish --dry-run` + `npm pack` confirm the public shape (tarballs = dist/bin/package.json/LICENSE/README only). ACs 1–6 met **by the reversible variant** (AC-6's "scoped-test publish … private registry" path). The irreversible remainder — real public publish, provenance, `release.yml`, changesets — is the **v1.2 "Public release"** milestone below. Spec/plan: `docs/superpowers/{specs,plans}/2026-05-16-publish-pipeline*`.

**Objective.** Real release automation — the deliberate Phase 28.1 boundary. changesets (or hand-rolled), a release workflow, npm provenance, public-npm vs private-registry decision. **Must include a dry-run publish** of all four packages and verify the published tarball contents (no source leak, correct `files`/`exports`, `bin` resolves).

**Files.**
- `.changeset/` + `.github/workflows/release.yml` (new), or equivalent hand-rolled release script.
- `packages/{core,types,testkit,host-claude-code}/package.json` — `files`, `exports`, `bin`, `publishConfig`, `repository`, `provenance` as needed.
- README — install line switches from local-dogfood to published `npx @cadence/core`.
- `DESIGN.md` — publish-pipeline section.

**Depends on.** 29.4 (do not publish an unvalidated loop).

**ACs.** (1) `pnpm -r publish --dry-run` (or changesets equivalent) succeeds for all four packages. (2) Tarball inspected: no stray source/test/`.cadence` files, `bin` resolves from a clean install. (3) Release workflow gated on green CI (`needs: ci-success`). (4) Registry target (public npm vs private) decided and documented. (5) Provenance decision documented. (6) A real or scoped-test publish proves the path (revocable: `npm unpublish`/dist-tag, or a private registry).

---

## Deferred to v1.2+ (not in v1.1 scope)

- **Server-side CI enforcement.** The repo is now **public** and a server-side `ci-success` required check is active (a push to `main` reported it as *expected*, though still admin-bypassable). Remaining: fully require it (no bypass) and retire the client-side `.githooks/pre-push` hook — or keep the hook as belt-and-suspenders. (History: while private on GitHub Free, only the client-side hook gated `main`.)
- **Backlog parking lot.** No `.cadence/` backlog file exists; stand one up (`gsd-add-backlog`-style) so ideas have a home.
- **Deferred open questions.** 23.1, 24.3, 26.2 — real product decisions, a phase each when picked up. (24.2 may be folded in if 29.2/29.3 surface it.) (23.4 resolved — Phase 34.1.)
- **Test infra.** ✓ **Pulled forward into v1.1 — delivered as Phase 32.1** (shared `vitest.shared.ts` base: `testTimeout`/`hookTimeout`/`maxForks`; `tempRepo` rmdir retry; 29.5/30.2 per-test band-aids reverted). The deferral boundary was deliberately broken: the flake was costing a blocking pre-push failure + a remediation phase roughly every push (3rd recurrence at Phase 31.1).
- **Intelligence module internal seams** (architecture review 2026-05-25 candidate #6 — *speculative, monitor*). Today: 16+ files, 2,971 LoC under `packages/core/src/intelligence/`, no internal seams. Future seams (when pain arrives): `ledger` (read/write/id-gen/supersede) · `render` (markdown spine + per-kind shapes) · `scan/recommend` (read-only views) · `cli surface` — three internal modules, one external interface. **Trigger condition (do NOT refactor speculatively):** the first time a markdown-render change requires editing ≥4 files in `intelligence/`. Until then, leave alone.

---

## v1.4.0 — Public release (DELIVERED 2026-06-02)

**Status:** **closed 2026-06-02** via phase `45-public-release` (DRAFT 45-01). The first publish happened out of band on 2026-05-30 (repo public + npm `1.1.1`); the version-hygiene remainder is now done. **Renumbered from v1.2.0 on 2026-05-25** to sit *after* the architecture-deepening milestone (v1.3.0). See MILESTONES.md for the full delivered checklist.

**Delivered.**
- ✓ **Public-npm publish** of `@manehorizons/cadence-{core,types,host-claude-code}@1.4.0` (2026-06-02, via `release.yml` CI). testkit stays private.
- ✓ **Version hygiene** — `1.1.1 → 1.4.0` (first published version matching `main`); annotated git tag `v1.4.0` at the published commit (`fbbcf91`). Earlier `1.1.1` left as-is (fix-forward).
- ✓ **npm provenance** — `--provenance` via OIDC in `release.yml`; `slsa.dev/provenance/v1` attestation confirmed on npm.
- ✓ **changesets** adopted (`@changesets/cli` + `.changeset/config.json`, access public, testkit ignored) for future releases.
- ✓ **`@manehorizons/cadence-testkit`** re-decided: stays `private`.
- Note: zod `^3 → ^4` shipped as a public-API-affecting dep change, documented in CHANGELOG `[1.4.0]`.

**Depended on.** Phase 30.1 (reversible proof) + the repo-visibility decision (resolved — repo public).

---

## v1.5.0 — Multi-host (deferred, named)

**Status:** named & scoped, NOT started. Added 2026-05-30. Sequenced **after** v1.4 Public release — going public is what surfaces real demand for a second host (which tool, from actual users), and a published host-agnostic CLI + a documented adapter contract is the thing third parties build against. Additive (engine unchanged) → minor bump, consistent with DESIGN's "multi-host is a v1.x/v2 concern."

**Reverses, deliberately, the Phase 11 archive (D5 / D9 / F3).** v1 collapsed dual-host as premature (YAGNI) — `packages/host-codex/` removed from main, the `HostCapabilities` abstraction folded back into Claude-Code-specific code, prior state preserved at the `keel-codex-archive` tag. This milestone is the "re-add later as a fresh phase if needed" escape hatch that decision left open, opened **only now that the single-host loop is solid and the engine is proven in public use**. The host-agnostic-engine anchor is **not** inverted: adapters keep translating a host's lifecycle into the abstract events the core dispatcher already speaks (`packages/host-claude-code/src/event-map.ts` — `SessionStart→session-start`, `PreToolUse→pre-tool-edit`, …); the engine stays host-unaware.

**Scope.**
- **Re-introduce a host-adapter contract** — the leaner successor to the collapsed `HostCapabilities`, derived from what `host-claude-code` *actually* needs (event map + payload extraction + install/shim/locate-self), not speculative capability flags. Prior art lives at the `keel-codex-archive` tag.
- **First second adapter** — a new `@cadence/host-<tool>` package mirroring `host-claude-code` (lifecycle → abstract events + an installer). **Target chosen by post-public user pull** (Codex / Gemini / Aider / OpenCode — do not pick speculatively).
- **Generalize the testkit mock host** so adapter tests don't hard-code Claude Code semantics.
- **"Write your own adapter" doc** — publish the abstract-event contract + a worked example so third parties can add hosts without core changes.

**Depends on.** v1.4 (public release) + a concrete second-host demand signal. **Activation gate:** do NOT start speculatively. The original anti-goal ("no multi-host complexity before single-host is solid") is now satisfied; the remaining guard is "no second adapter without a real user for it." Pick the first target tool from actual post-publish demand, then scope it into phases.

---

## v1.2.0 — Feature expansion (superpowers-inspired)

Source: `docs/superpowers/2026-05-16-cadence-expansion-survey.md` (full weighing of 6 candidates). CADENCE ships DRAFT→BUILD→SETTLE; this milestone closes the gap toward the full idea→shipped arc that superpowers covers manually today.

- **#6 Required-skill enforcement** — ✓ **delivered Phase 34.1** (closes open-question 23.4).
- **#2 Review-convergence loop primitive** — ✓ **delivered Phase 35.1** (pure `nextConvergence`; `plan-review`@approve bounded with sidecar attempts + escalation; reused by #4).
- **#1 brainstorm→spec stage** — ✓ **delivered Phase 36.1** (SPEC loop position + `cadence spec new/check/approve`; convergent spec-review reuses #2's `nextConvergence`; host-agnostic scaffold+validate). **SPEC→DRAFT content auto-seed delivered as #1b (Phase 38.1).**
- **#4 Code-review convergence at settle** — ✓ **delivered Phase 37.1** (Phase 24.3 code-review@settle wrapped in the Phase 35.1 `nextConvergence`; `<id>-CODE-REVIEW.json` attempts + escalation; `--force`/`--allow-code-review-failure` contract preserved; the third `nextConvergence` attach-point).
- **#1b SPEC→DRAFT auto-seed** — ✓ **delivered Phase 38.1** (`draft new` reads the sibling same-id `APPROVED` SPEC → pre-fills DRAFT Objective + ACs via pure `renderDraftBody`; additive `AcceptanceCriterionZ.name`; byte-identical legacy fallback). Closes #1 fully.
- **#3 `cadence build --subagent` / #5 `cadence research` stage — PARKED.** Both invert the host-agnostic-engine anchor (cadence is driven *by* an agent; it is not an agent/research orchestrator). Revisit ONLY if that anchor is reconsidered.

Sequence: #6 ✓ → #2 ✓ → #1 ✓ → #4 ✓ → #1b ✓ ; #3/#5 parked (host-agnostic-anchor conflict). v1.2 feature-expansion COMPLETE — no non-parked work remains.

---

## v1.3.0 — Architecture deepening

**Theme:** Interface tightening. Pull policy out of CLI commands into reusable deep modules; collapse adapter farms into one generic factory; close half-leaking seams. No new user-facing features.

**Source.** `/tmp/architecture-review-20260525-103233.html` — 6-candidate review run against the `praxis-intelligence-ledger` branch on 2026-05-25 using the `improve-codebase-architecture` skill. Top recommendation: candidate #2 (lift the gate engine out of CLI commands) — it unlocks #3 and #5 "almost for free." Candidate #6 (intelligence/ internal seams) is **parked** in the Deferred section above with an explicit trigger condition.

**Anchor decisions** (set 2026-05-25):
- v1.3 sits **before** v1.4 Public release — tighten interfaces before they harden in the public API surface.
- **Sequencing:** Phase 39.x (gate extraction) first; 40.1 / 41.1 / 42.1 independent; 43.1 last (depends on the gate-module pattern from 39.x).
- **Deletion-test discipline.** Every phase passes: delete the command/handler that triggered the gate, and the gate logic is still discoverable + reusable from the new module.
- **Bit-identical contract.** No phase changes user-visible behavior. Golden transcripts / snapshot tests anchor each extraction.

**Pressure-test revisions** (set 2026-05-29 — code-grounded review of the roadmap against `gates/engine.ts`, `settle.ts`, the `Gate` enum in `packages/types/src/profile.ts`, and the verify/notify dirs):
- **Registry endgame, hybrid-sequenced.** `gates/engine.ts` already computes the ordered `effectiveGateSet().gates: Gate[]`, and `settle.ts` already guards each inline block with `gateSet.gates.includes(<gate>)` — the engine's gate set is *already partially load-bearing*. 39.x extracts gates as hand-wired `runXGate(ctx)` calls (low blast radius), but **39.1 designs a registry-ready, uniform `GateImpl(ctx) => Promise<GateResult>` shape**. A new **Phase 44.1** then converts the hand-wired calls into an engine-driven `Record<Gate, GateImpl>` registry that `settle` drives by iterating `effectiveGateSet().gates`. This makes `gatesFor` load-bearing (one source of truth for which gates fire *and* in what order) instead of advisory. Consistent with 40.1/42.1's consolidate-the-duplication philosophy, deferred so the per-phase extractions stay mechanical.
- **Total registry over the `Gate` enum.** The enum has 13 members; the original roadmap extracted only 9 and left `structural-verifier`, `build-test-must-pass`, `draft-read`, `anomaly-notify` inline. **Phase 39.2** (freed up — deep-verify moved into 39.1) extracts the first three as discrete gate impls so the registry is *total*. **`anomaly-notify` is the deliberate exception** — it is not a discrete gate but a cross-cutting emission toggle threaded through other gates' blocks (`settle.ts:517,541,734`, plus `build.ts`, `hooks/handlers.ts`); it stays a `ctx.shouldNotify` flag the other impls consult, **not** a registry entry. Net registry = 12 discrete impls + 1 modifier flag.
- **Non-gates move out of `gates/`.** `skill-audit` (39.6) and `boundary` (43.1) are **not** in the `Gate` enum — they are anomaly checks, not profile×tier gates. They relocate to a new **`packages/core/src/checks/`** namespace and stay *outside* the registry. Keeps `gates/` coherent: one decision engine + 12 enum-gate impls.
- **Ports decouple the consolidations.** Gates depend on injected collaborators carried by `SettleContext` — a **verifier port** (already implied by 39.2) and an **emit port** (`ctx.emitUnconverged`). 39.4/39.7 wire to the emit *port*, so 40.1 (verifier factory) and 42.1 (emit spine) consolidate *behind* the ports — invisible to the gates. This makes "40.1/41.1/42.1 independent" actually true and removes the 42.1-vs-39.4/39.7 double-touch churn.
- **De-risk 39.1.** 39.1 extracts **two** gates (coverage **and** deep-verify) to validate the `SettleContext`/`GateResult`/`GateImpl` shape against real variety before six more phases commit to it.
- **Estimate corrections.** `draft.ts` is **506 LoC** (roadmap said 456). 41.1's "~23 call sites" is closer to **~13 `renderStateMd` references across ~7 files**, and the interface is named **`StateBackend`** (not `Backend`). ACs updated to real numbers below.

### Phase 39.1 — Lift the coverage + deep-verify gates out of settle.ts (shape-defining phase)

**Objective.** Pull **two** inline gates from `cli/commands/settle.ts` (currently 900 LoC, gates inlined in one ~800-line command action) into `core/src/gates/` — the test-coverage gate and the `--deep` verifier gate — and in doing so **define the shared `SettleContext` / `GateResult` / `GateImpl` contract** the rest of v1.3 consumes. Two gates (not one) so the shape is validated against real variety — a pure-policy gate (coverage) and a port-consuming gate (deep-verify needs an injected verifier) — before six more phases commit to it. Settle builds context and routes; no policy stays inline.

**Registry-ready shape (load-bearing for Phase 44.1).** `GateImpl` is `(ctx: SettleContext) => Promise<GateResult>` — uniform across every gate, so 44.1 can drop the modules into a `Record<Gate, GateImpl>` registry with no re-extraction. `SettleContext` carries **injected collaborator ports**: a `verifier` port and an `emitUnconverged` port (so 40.1/42.1 consolidate behind them), plus `shouldNotify` (the `anomaly-notify` toggle — see Pressure-test revisions). `GateResult` is a uniform `{ outcome, anomalies?, summaryPatch? }` shape, not gate-specific returns.

**Files.**
- `packages/core/src/gates/coverage.ts` (new).
- `packages/core/src/gates/deep-verify.ts` (new — moved up from old 39.2).
- `packages/core/src/gates/types.ts` (new) — `SettleContext`, `GateResult`, `GateImpl`, and the port interfaces (`VerifierPort`, `EmitPort`), shared with all subsequent 39.x phases.
- `packages/core/src/cli/commands/settle.ts` — replace both inline blocks with `runCoverageGate(ctx)` / `runDeepVerifyGate(ctx)`.
- `packages/core/tests/gates/{coverage,deep-verify}.test.ts` (new) — tests target the gates directly, not the CLI surface.

**ACs.** (1) `runCoverageGate(ctx)` and `runDeepVerifyGate(ctx)` are the single homes for their gate logic. (2) `GateImpl` shape is uniform across both and registry-ready (validated by both gates conforming without per-gate casts). (3) `settle.ts` no longer references `verification.testGlobs` or coverage/deep-verify parsing directly. (4) Gate tests reach every branch without standing up the CLI stack. (5) Verifier reaches deep-verify via the `ctx.verifier` port, not a direct factory import. (6) Settle-time behavior bit-identical to pre-extraction (transcript-snapshot test). (7) `settle.ts` net LoC drops by both inline blocks' size + framing.

### Phase 39.2 — Lift the remaining always-fire / cheap enum gates (registry completion)

**Objective.** (Pressure-test addition — *total registry over the enum*.) The original roadmap left four `Gate`-enum members inline. This phase extracts the three that are discrete checks — `structural-verifier`, `build-test-must-pass`, `draft-read` (the Phase 23.1 DRAFT-read mtime gate at `settle.ts:171`) — into `gates/{structural-verifier,build-test,draft-read}.ts`, conforming to the `GateImpl` shape from 39.1. After this, every enum gate except `anomaly-notify` has a discrete module, so Phase 44.1's registry can be *total*. `anomaly-notify` is intentionally NOT extracted — it is a cross-cutting `ctx.shouldNotify` emission toggle, not a discrete gate.

**Files.**
- `packages/core/src/gates/{structural-verifier,build-test,draft-read}.ts` (new).
- `packages/core/src/cli/commands/settle.ts` — replace the three inline blocks with gate calls.
- `packages/core/src/cli/commands/draft.ts` — these three also appear in draft's path; route there too.
- `packages/core/tests/gates/{structural-verifier,build-test,draft-read}.test.ts` (new).

**ACs.** (1) Three new gate modules conform to the 39.1 `GateImpl` shape. (2) `settle.ts` and `draft.ts` route only for these gates — no inline policy. (3) The `gateSet.gates.includes('draft-read')` guard semantics (mtime baseline + `--allow-stale-draft`) preserved. (4) Tests target gates, not the CLI. (5) Behavior bit-identical. (6) Every `Gate` enum member except `anomaly-notify` now has a discrete `gates/*.ts` module.

**As built (2026-05-29) — bit-identical anchor amended (operator decision).** AC #5 was found false at plan time: only `draft-read` had inline enforcement; `structural-verifier` and `build-test-must-pass` were `ALWAYS_FIRE` enum members with **zero in-engine enforcement** (decorative — see the v0.6-era "matrix no longer decorative" v1.0 anchor that was never actually satisfied for these two). Rather than document them as external exceptions, the operator chose to **wire them for real**, consciously trading this phase's bit-identical guarantee to make the matrix load-bearing:
- `draft-read` → `gates/draft-read.ts`: verbatim extraction, **bit-identical** (transcript-anchored). AC #3/#5 hold for it.
- `structural-verifier` → `gates/structural-verifier.ts`: **new refusal** on `PENDING`/`IN_PROGRESS` tasks (terminal = DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED). Bypass `--allow-open-tasks` / `--force`.
- `build-test-must-pass` → `gates/build-test-must-pass.ts`: **new refusal** on a non-zero `verification.testCommand` exit, via an injected `RunnerPort`. Config-gated — unset `testCommand` ⇒ passes silently (preserves bit-identical for existing green settles, AC-7). Bypass `--allow-failing-build` / `--force`.

AC #2 deviation: `draft.ts` was **not** touched — these gates have no `draft.ts` enforcement site (they fire at settle). Net result still satisfies AC #6: 5 enum gates now have `gates/*.ts` modules (coverage, deep-verify, draft-read, structural-verifier, build-test-must-pass); `anomaly-notify` is the exception; the remaining 7 await 39.3–39.7. Design + plan: `docs/superpowers/{specs,plans}/2026-05-29-*39.2*`.

### Phase 39.3 — Lift the interactive AC-walker out of settle.ts

**Objective.** Pull the Phase 16 `--interactive` per-AC walker (StdinPrompter / ScriptedPrompter / non-TTY refusal) into `gates/interactive.ts` exposing `runInteractiveGate(ctx)`.

**Files.**
- `packages/core/src/gates/interactive.ts` (new).
- `packages/core/src/cli/commands/settle.ts`.
- `packages/core/tests/gates/interactive.test.ts` (new) — drives via `CADENCE_PROMPTER_SCRIPT` seam.

**ACs.** (1) Walker is one module; prompter still injectable. (2) Settle routes only. (3) Non-TTY refusal preserved. (4) Per-AC `pass/fail/skip + note` semantics preserved. (5) Behavior bit-identical.

### Phase 39.4 — Lift the code-review gate (+ convergence sidecar) out of settle.ts

**Objective.** Pull the Phase 24.3 code-review verifier gate **and** its Phase 37.1 convergence sidecar into one module: `gates/code-review.ts`. The convergence-sidecar centralization is the bonus win the architecture review called out for this phase.

**Files.**
- `packages/core/src/gates/code-review.ts` (new) — `runCodeReviewGate(ctx)` calls the verifier **via `ctx.verifier`**, drives the `nextConvergence` loop, writes the `<id>-CODE-REVIEW.json` sidecar, emits convergence anomalies **via `ctx.emitUnconverged`** (the port — not a direct `notify/code-review.ts` import).
- `packages/core/src/cli/commands/settle.ts`.
- `packages/core/tests/gates/code-review.test.ts` (new).

**ACs.** (1) Gate + sidecar live in one module. (2) Phase 35.1 `nextConvergence` primitive consumed without modification. (3) `--allow-code-review-failure` and `--force` contracts preserved. (4) Settle.ts routes only. (5) Sidecar attempts + escalation behavior bit-identical to Phase 37.1 baseline (snapshot-tested). (6) Convergence anomalies emitted through `ctx.emitUnconverged`, so 42.1's spine swap is invisible here (no re-touch).

### Phase 39.5 — Lift the security-audit gate out of settle.ts

**Objective.** Pull the Phase 25.2 security-audit verifier gate into `gates/security-audit.ts`.

**Files.**
- `packages/core/src/gates/security-audit.ts` (new).
- `packages/core/src/cli/commands/settle.ts`.
- `packages/core/tests/gates/security-audit.test.ts` (new).

**ACs.** (1) Gate is one module. (2) `--allow-security-audit-failure` / `--force` preserved. (3) `Summary.securityAudit` recording stays. (4) CRITICAL refusal preserved. (5) Behavior bit-identical.

### Phase 39.6 — Lift the skill-audit check out of settle.ts (into `checks/`, not `gates/`)

**Objective.** Pull the Phase 34.1 required-skill enforcement (skill-audit-miss anomaly + `--allow-skill-audit-miss` bypass) into `checks/skill-audit.ts`. **Note (pressure-test):** `skill-audit` is **not** a member of the `Gate` enum — it's an anomaly check, not a profile×tier gate — so it lives in the new `packages/core/src/checks/` namespace and stays *outside* the Phase 44.1 registry. It may still reuse the `GateResult` shape for a uniform return, but it is dispatched explicitly, not via the gate set.

**Files.**
- `packages/core/src/checks/skill-audit.ts` (new).
- `packages/core/src/cli/commands/settle.ts`.
- `packages/core/tests/checks/skill-audit.test.ts` (new).

**ACs.** (1) Check is one module under `checks/`. (2) DRAFT frontmatter `requiredSkills` ∪ `config.skillAudit.required` union semantics preserved. (3) `--allow-skill-audit-miss` bypass preserved. (4) `state.skillAudit.invoked[]` source-of-truth unchanged. (5) Behavior bit-identical. (6) `checks/` is not referenced by `gates/engine.ts` or the registry — dispatched explicitly from settle.

### Phase 39.7 — Lift the draft + build command gates

**Objective.** With settle.ts now a router, do the same for `draft.ts` (**506 LoC** as of 2026-05-29) and `build.ts` (274 LoC). Draft holds the approve, plan-review (+ Phase 35.1 convergence sidecar), and coherence gates; build holds per-task-verify (Phase 24.2). One phase covers both because each gate is small in isolation. Plan-review's convergence emission goes through `ctx.emitUnconverged` (the port), same as 39.4.

**Files.**
- `packages/core/src/gates/{approve, plan-review, coherence, per-task-verify}.ts` (new).
- `packages/core/src/cli/commands/{draft, build}.ts` — shrink to routers.
- `packages/core/tests/gates/{approve, plan-review, coherence, per-task-verify}.test.ts` (new per gate).

**ACs.** (1) Four new gate modules exist, conforming to the 39.1 `GateImpl` shape. (2) `draft.ts` drops under 200 LoC (a steeper cut than first scoped — it's 506, not 456). (3) `build.ts` drops under 150 LoC. (4) Plan-review convergence sidecar preserved (`nextConvergence` consumed unchanged), emitted via `ctx.emitUnconverged`. (5) Phase 24.1, 24.2, 25.1 contracts all preserved. (6) Behavior bit-identical at the CLI surface (transcript snapshots).

### Phase 40.1 — Verifier factory consolidation

**Objective.** (Architecture review candidate #1.) Six factory files under `packages/core/src/verify/` (`factory.ts`, `code-review-factory.ts`, `plan-review-factory.ts`, `spec-review-factory.ts`, `per-task-factory.ts`, `security-audit-factory.ts` — ~355 LoC total) repeat one selection algorithm with a `mock | anthropic | local` switch and identical fallback warnings. Collapse into one generic `createVerifierFactory<P, V>(spec)` plus six ~10-line bindings.

**Files.**
- `packages/core/src/verify/factory-generic.ts` (new) — `createVerifierFactory<P, V>(spec)` owns the provider switch, anthropic-key fallback, local-url fallback, and warn injection.
- `packages/core/src/verify/{verifier, code-review, plan-review, spec-review, per-task, security-audit}-factory.ts` — shrink to thin bindings.
- `packages/core/tests/verify/factory-generic.test.ts` (new) — fallback / warn rules tested once.

**ACs.** (1) Generic factory exists; six bindings each ≤ 15 LoC. (2) Fallback-warning rule lives in exactly one place. (3) Adding a seventh verifier type costs ≤ 10 lines + a spec. (4) Behavior bit-identical at every consumer call site. (5) No factory file remains over 20 LoC.

### Phase 41.1 — Backend `commit(state)` seam

**Objective.** (Architecture review candidate #3.) The `StateBackend` interface (`state/backend.ts:3` — note: named `StateBackend`, not `Backend`) is too narrow: **~13 `renderStateMd` references across ~7 files** (`cli/commands/{settle,draft,init,spec}.ts`, `hooks/handlers.ts`, `build/record.ts`) pair `backend.writeState(state)` with a manual `renderStateMd(state)` + `atomicWriteText(STATE.md, …)`. Forgetting the second step = stale `STATE.md`. Add `backend.commit(state)` that writes both artefacts; demote `writeState` to package-internal.

**Files.**
- `packages/core/src/state/backend.ts` — add `commit(state): Promise<void>` to the `StateBackend` interface; implement in `SimpleBackend`.
- `packages/core/src/state/simple.ts`.
- All two-step call sites (~13 across ~7 files) — swap the two-step pattern for `commit(state)`.
- `packages/core/tests/state/commit.test.ts` (new) — both artefacts written atomically.

**ACs.** (1) `backend.commit(state)` writes `state.json` and `STATE.md` together. (2) No caller outside `state/` imports `renderStateMd` directly. (3) `writeState` is no longer in the public `StateBackend` interface (or is clearly marked internal). (4) A new state-derived artefact can be added by changing one method. (5) Whole class of stale-STATE.md bugs gone — no two-step path remains for callers to omit.

### Phase 42.1 — `emitUnconverged` notify spine

**Objective.** (Architecture review candidate #4.) Three convergence emitters under `packages/core/src/notify/` (`plan-review.ts`, `spec-review.ts`, `code-review.ts` — ~48 LoC each) share an identical try / notify / stderr-degrade spine; ~70 % is duplication. Extract `emitUnconverged(notifier, kind, payload)`; the three sites supply only the payload. **Decoupled by design (pressure-test):** 39.4/39.7 already consume convergence emission through the `ctx.emitUnconverged` port, so this phase is a pure internal swap *behind* the port — the extracted gates need no re-touch, and 42.1 is genuinely order-independent w.r.t. 39.x.

**Files.**
- `packages/core/src/notify/emit-unconverged.ts` (new) — the spine: try, notify, degrade-on-throw, ts-stamp.
- `packages/core/src/notify/{plan-review, spec-review, code-review}.ts` — shrink to payload builders.
- `packages/core/tests/notify/emit-unconverged.test.ts` (new) — spine tested once.

**ACs.** (1) `emitUnconverged` is the single home for the transport contract. (2) Each of the three emitters becomes ≤ 8 LoC (payload + call). (3) Stderr-degrade behavior identical across all three kinds (centrally tested). (4) Adding a fourth convergence emitter costs ≤ 4 LoC. (5) Notifier injection seam unchanged.

### Phase 43.1 — Drain boundary-check logic from `handlePreToolEdit` (into `checks/`)

**Objective.** (Architecture review candidate #5.) The `handlePreToolEdit` handler in `hooks/handlers.ts` inlines five layers (parse DRAFT, walk files vs. `task.files`, decide boundary, build `AnomalyEvent`, notify with stderr fallback). Same intent as the settle-time boundary detection in `collectAnomalies`, but distinct code. Extract `checks/boundary.ts` with `runBoundaryCheck(ctx)`; both `handlePreToolEdit` and the settle-time collector call it. **Note (pressure-test):** boundary is **not** in the `Gate` enum — it's a hook-time + settle-time anomaly check — so it lives in `checks/` alongside skill-audit (39.6), *outside* the Phase 44.1 registry.

**Depends on.** 39.1–39.7 (the `GateResult`/port pattern + `checks/` namespace established) and ideally 41.1 (commit seam).

**Files.**
- `packages/core/src/checks/boundary.ts` (new).
- `packages/core/src/hooks/handlers.ts` — `handlePreToolEdit` returns to dispatch + return shape.
- `packages/core/src/cli/commands/settle.ts` (or wherever `collectAnomalies` lives) — replace inline boundary check with `runBoundaryCheck(ctx)`.
- `packages/core/tests/checks/boundary.test.ts` (new) — tests target the check, not the hook.

**ACs.** (1) Boundary detection lives in one module under `checks/`. (2) Hook handler and settle-time path both call it — one rule, two emission points. (3) Hook handler shrinks to dispatch + check + return. (4) Tests target the check, not the hook. (5) Behavior bit-identical at both call sites.

### Phase 44.1 — Engine-driven gate registry (the hybrid endgame)

**Objective.** (Pressure-test addition — *registry endgame*.) With every enum gate now a discrete `GateImpl` module (39.1–39.7 + 39.2), convert settle's hand-wired `if (gateSet.gates.includes(X)) { runXGate(ctx) }` sequence into a single engine-driven dispatch: a `Record<Gate, GateImpl>` registry that settle drives by **iterating `effectiveGateSet(state, config, draft).gates`**. This makes `gates/engine.ts` load-bearing at runtime — *one* source of truth for both *which* gates fire and *in what order* — instead of the order living redundantly in settle's call sequence. `anomaly-notify` stays a `ctx.shouldNotify` flag consulted inside the impls (not a registry entry); `checks/` modules (skill-audit, boundary) stay explicitly dispatched, outside the registry.

**Depends on.** 39.1–39.7 + 39.2 (all 12 discrete enum-gate impls must exist and share the `GateImpl` shape).

**Files.**
- `packages/core/src/gates/registry.ts` (new) — `const GATE_REGISTRY: Record<Gate, GateImpl>` + a `runGates(ctx, gateSet)` driver that iterates `gateSet.gates` in order.
- `packages/core/src/cli/commands/settle.ts` — replace the hand-wired gate sequence with `runGates(ctx, gateSet)`.
- `packages/core/tests/gates/registry.test.ts` (new) — registry totality (every non-`anomaly-notify` `Gate` member has an entry, enforced at type level) + ordering preserved.

**ACs.** (1) `GATE_REGISTRY` is total over `Gate` minus `anomaly-notify` — missing an entry is a compile error (exhaustive `Record`). (2) Settle dispatches by walking a canonical **`GATE_ORDER: Gate[]`** constant intersected with `effectiveGateSet().gates`; no gate name is hardcoded in settle's control flow. (3) Firing order matches the pre-44.1 execution sequence (snapshot-tested). **Note (39.1 design, 2026-05-29):** matrix order (`[...ALWAYS_FIRE, ...deltas]`) ≠ execution order (settle runs deep-verify before code-review, draft-read before coverage), and the *first* refusing gate owns stderr+exit — so a `GATE_ORDER` constant is required; iterating `gateSet.gates` in array order is NOT behavior-preserving. (4) Adding a future gate = add an enum member + a `GATE_ORDER` entry + a registry entry; settle is untouched. (5) Behavior bit-identical at the CLI surface.

---

Entry point next session — **reconciled 2026-06-01** (this entry was badly stale: it said "start with Phase 39.1" when all of 39.1–44.1 had already shipped):

- **v1.2.0 Feature expansion** — ✓ SHIPPED (34.1–38.1).
- **v1.3.0 Architecture deepening** — ✓ SHIPPED. All of 39.1–44.1 landed on `main` 2026-05-29 (paired `docs(planning)` + `feat(core)` commits, full gate green at each); the registry endgame (44.1) is live in `settle.ts`. These shipped through the superpowers workflow **without the CADENCE settle ceremony**; the `.cadence/phases/39–44` artifacts were **backfilled 2026-06-01** (see `.cadence/RECONCILIATION-2026-06-01.md`).
- **v1.4.0 Public release** — ✓ SHIPPED 2026-06-02 (phase `45-public-release`). `@manehorizons/cadence-{core,types,host-claude-code}@1.4.0` published to npm via `release.yml` with provenance; annotated tag `v1.4.0` cut at the published commit. The earlier `1.1.1` (2026-05-30, bundled v1.2 + v1.3) is left as-is (fix-forward). See MILESTONES.md §v1.4.0.
- **v1.5.0 Session continuity** — ✓ SHIPPED 2026-06-03. `cadence handoff`/`resume` + `/cadence-handoff`/`/cadence-resume` (phase `46-handoff-resume`) and the boundary-check path-normalization fix (phase `47-boundary-path-fix`). `@manehorizons/cadence-{core,types,host-claude-code}@1.5.0` published to npm via `release.yml` with provenance; annotated tag `v1.5.0` cut at the published commit. See MILESTONES.md §v1.5.0.

All v1.1 work (29.x shakedown/remediation, 30.1 reversible publish proof, 31.1 docs, 32.1 test-infra, 32.2 lint, 33.1 publish) is shipped.

---

## v1.13.0 — Multi-host reach (Codex adapter) — ✓ SHIPPED 2026-06-06

Published to npm with SLSA provenance; annotated tag `v1.13.0` (`cd775ce`) cut at
the published commit. The first consumer of the phase-60 host-adapter contract: a
**fourth published package**, `@manehorizons/cadence-host-codex`, that `satisfies
HostAdapter` for the OpenAI Codex CLI — the contract held at **v1 unchanged** (a
differently-shaped host conformed without a bump, the portability proof). Built
across five phases, all settled + pushed:

- **Phase 65 — Codex adapter spike** ✓ — resolved the unknowns (command surface,
  `apply_patch` payload recoverability, non-TTY hook flow, event-map coverage);
  go on contract v1.
- **Phase 66 — adapter core** ✓ — package scaffold + `codexAdapter` with
  `mapEvent` over Codex's near-1:1 lifecycle and `extractPayload` parsing Codex's
  multi-file `apply_patch` envelope into `ExtractedPayload.files`.
- **Phase 67 — install surface** ✓ — `cadence-host-codex install` writes project
  `.codex/hooks.json` + **global** `~/.codex/prompts/` slash commands + the CLI.
- **Phase 68 — hook shim** ✓ — `cadence-host-codex hook`, the runtime shim from
  Codex's stdin-JSON lifecycle to the core dispatcher.
- **Phase 69 — docs** ✓ — Codex worked example in `host-adapters.md` + package
  README/LICENSE.

The other three public packages carried version-alignment bumps only. Full
scope/rationale/risks in MILESTONES.md §v1.13.0.

---

## v1.14.0 — Verifier correctness (deep-verify sees the code) — ✓ SHIPPED 2026-06-06

Decided 2026-06-06 (after OpenCode was rejected as the 3rd host adapter — rationale
in MILESTONES.md §Post-v1.0). **Keystone correctness fix:** the `deep-verify` gate
sent `diff: ''` to the AI verifier, so "deep verification" judged ACs on test-linkage
+ filenames only and never saw the implementation — even with a real provider. Both
phases settled; all four published packages bumped `1.13.0 → 1.14.0` in lockstep.

- **Phase 70 — diff wiring + cap + provenance** ✓ — `deep-verify.ts` now feeds the
  verifier the memoized `git diff HEAD` (shared with `code-review`) via the existing
  `ctx.diff()` (Phase 39.4 — pre-existed, so the keystone was simpler than planned),
  bounded by the new `verifier.diffCapBytes` config (default 256KB) + pure
  `capDiff()` helper with an honest `[diff truncated: N of M bytes]` marker; run-level
  `deepVerifyMeta` provenance written to the SUMMARY. (`per-task` verifier was already
  diff-aware — no blind spot.)
- **Phase 71 — banner honesty + docs + changeset** ✓ — mock-fallback banner re-gated
  on the gate's real firing condition (`--deep` **or** gate-set membership); docs
  (`concepts.md`, `config.md`, DESIGN.md **D12**) + doc-presence drift test; changeset
  for the lockstep bump.

Full scope/rationale in MILESTONES.md §v1.14.0.

---

## v1.15.0 — Verifier robustness (real providers, production-ready) — ✓ SHIPPED 2026-06-06

Chosen 2026-06-06 (the natural follow-on to v1.14, now that `deep-verify` actually sends
the diff). Make the **real** providers dependable in a settle gate, let the operator pick
one at the CLI, and make every run's token/cost auditable — the items deferred from
v1.14's scope guard. Provider hardening + ergonomics, **not** a verifier rewrite. All
phases settled; all four published packages bumped `1.14.0 → 1.15.0` in lockstep; full
scope/rationale/scope-guards in MILESTONES.md §v1.15.0.

- **Phase 72 — Provider hardening** ✓ — `anthropic` request `timeoutMs` + `maxRetries`
  (config-driven, via the pure `buildAnthropicClientConfig` seam); `local` bearer auth
  from `CADENCE_LOCAL_API_KEY` + `verifier.localHeaders` for OpenAI-compatible proxies.
  Tested via existing injected-client / transport seams; no live network.
- **Phase 73 — Selection + cost visibility** ✓ — `settle run --verifier
  <mock|anthropic|local>` (flag > config > default `mock`, validated, honest
  mock-fallback banner); optional token usage `{ inputTokens, outputTokens }` on
  `VerifyResult` → `deepVerifyMeta`/SUMMARY (extended the v1.14 `cadence-types` type).
- **Phase 74 — Release v1.15.0** ✓ — docs (`config.md` fields + auth env, `commands.md`
  `--verifier`, `providers.md` hardening/selection/cost) + changeset + lockstep
  `1.14.0 → 1.15.0` bump; **no new DESIGN.md D-number** (hardening + ergonomics, not a
  contract change). Tag + npm provenance via the manual `Release` workflow at publish.

Deferred candidate vectors (MILESTONES.md §Post-v1.0): observability (structured
logging / OTel), the **public launch** (assets staged local-only). No viable next
host adapter today (OpenCode rejected; Aider has no hooks).

---

## v1.16.0 — MCP surface deepening — ✓ SHIPPED 2026-06-07

Chosen 2026-06-07 (the leading Post-v1.0 candidate). Grow `cadence mcp serve` from a
thin tools-only slice (phase 58) into a full MCP integration along four dimensions —
adding the two missing MCP primitives (Resources, Prompts), widening the tool set to
the proven-out commands, and making setup paste-free. stdio-only and
imperative-surface-only still hold; DESIGN.md **D11** deepened additively (no new
D-number). All four published packages bumped `1.15.0 → 1.16.0` in lockstep. Design:
`docs/superpowers/specs/2026-06-07-mcp-surface-deepening-design.md` (local-only).

- **Phase 75 — Resources** ✓ — `.cadence/` artifacts read-on-demand under a
  `cadence://` scheme (5 static + 2 templated phase resources); no subscriptions.
- **Phase 76 — Tool parity** ✓ — `cadence_handoff`, `cadence_resume`,
  `cadence_recommendation_add`, `cadence_recommendation_promote`, `cadence_doctor`
  (15 tools total), over thin services reusing existing core `run*` functions.
- **Phase 77 — Shared guidance + Prompts** ✓ — command prose + the scout dialogue
  extracted to a shared `cadence-types` module (host slash-command output
  byte-identical, golden-fixture–guarded); MCP prompts `cadence_scout` / `cadence_next`
  / `cadence_draft` / `cadence_settle`.
- **Phase 78 — Zero-config** ✓ — `cadence mcp install [--print] [--client <c>]`
  non-destructively writes/merges `.mcp.json` (idempotent; refuses malformed clobber).
- **Phase 79 — Release v1.16.0** ✓ — docs (`mcp.md`, `commands.md`), DESIGN.md D11
  extension, changeset, lockstep `1.15.0 → 1.16.0` bump. Tag + npm provenance via the
  manual `Release` workflow at publish.

Deferred candidate vectors (MILESTONES.md §Post-v1.0): observability (structured
logging / OTel), the **public launch** (assets staged local-only).

> **v1.17.0 – v1.23.0** (2026-06-07 → 06-11) shipped without separate ROADMAP
> sections — observability (v1.17), worktree safety (v1.18/v1.19), handoff-retention
> (v1.20), quickstart-onboarding (v1.21), verification-activation (v1.22), the
> phase-id ceiling fix (v1.22.1), and the phase-100 `shipped` terminal rec status
> (v1.23). Full narratives in MILESTONES.md.

---

## v1.24.0 — Recommendation retention (manual + auto soft-archival) — ✓ SHIPPED 2026-06-11

All three phases settled + merged to `main` (PRs #77/#78/#79, CI green all 6 OS×Node
legs); all four published packages bumped `1.23.0 → 1.24.0` in lockstep (changeset
consumed). npm publish is the operator-triggered manual `Release` workflow. Full
narrative + the phase-102 CI dogfood note in MILESTONES.md §v1.24.0.

Direct follow-on to phase 100. `recommendations.json` is append-only; terminal recs
already hide from the active `recommend` surface but accumulate forever. Add manual +
automatic **soft-archival** (move-aside, recoverable) so the working ledger stays lean
while honoring phase 100's retain-as-provenance choice. Storage: a second `archived`
array in the same file (one atomic write moves a rec between arrays). Commands named
`archive`/`unarchive` (honest verb). Auto-archive (`recommendations.autoArchive`,
default **on**, recoverable): `shipped`/`rejected` immediately; `converted` when its
phase settles. **No new DESIGN.md D-number expected** (additive to the
recommendation-lifecycle model). Full scope/rationale/scope-guards in MILESTONES.md
§v1.24.0; design `docs/superpowers/specs/2026-06-11-recommendation-retention-design.md`.

- **Phase 101 — Archive core + manual commands** ✓ (PR #77) — `archived` array +
  `archivedAt` / `archiveReason` optional rec fields (`.default([])` keeps existing files
  valid); pure `archiveRecommendation` / `unarchiveRecommendation`;
  `runRecommendation{Archive,Unarchive}`; CLI `recommendation archive <id>` /
  `unarchive <id>` / `list --archived`. TDD. (Dropped the planned `--reason` flag — no
  free-text note field behind the `archiveReason` enum.)
- **Phase 102 — Auto-archive + config** ✓ (PR #78) — `recommendations.autoArchive`
  config; compose archival into the `shipped`/`rejected` status writes (atomic);
  best-effort settle→rec hook in `services/settle.ts` archiving a `converted` rec when its
  phase settles (never blocks settle, reported); `autoArchive` in the `config edit`
  catalog; archive-aware `recommendation show`. TDD.
- **Phase 103 — Release v1.24.0** ✓ (PR #79) — docs (`commands.md` archive/unarchive +
  `--archived`; `config.md` `recommendations` section), changeset, lockstep
  `1.23.0 → 1.24.0` across all four published packages. Tag + npm provenance via the
  manual `Release` workflow at publish.

---

## v1.26.0 — Guided onboarding: `cadence start` — ✓ DELIVERED 2026-06-13

All three phases settled through CADENCE's own loop on branch
`feat/v1.26-cadence-start`; all four published packages bumped `1.25.0 → 1.26.0`
in lockstep (changeset consumed, CLAUDE.md narrative leads with 1.26.0). npm publish
is the operator-triggered manual `Release` workflow. Built subagent-driven (implementer
+ two-stage spec/quality review per phase); the code-quality review caught a Windows-CI
portability bug pre-merge (`npx` via `child_process.spawn` needs `shell:true` on win32).

A newcomer faces several setup commands and must know which fits; the read-only
`cadence quickstart` prints a *map* but doesn't route or run anything. **`cadence start`**
is the interactive sibling: "What are you doing?" → numbered pick → confirm → runs the
matching command (tutorial, init, Claude Code / Codex host install, MCP install, doctor).
Dispatch is a uniform subprocess spawn (the `cadence` binary for core routes, `npx` for
the two host packages) — `start` never imports host code. Scriptable via
`--pick`/`--yes`/`--json`; non-TTY prints the menu and exits 0. **No new DESIGN.md
D-number** (additive onboarding/legibility). Full scope/scope-guards in MILESTONES.md
§v1.26.0; design `docs/superpowers/specs/2026-06-13-cadence-start-onboarding-design.md`.

- **Phase 105 — Pure core** ✓ — `START_OPTIONS` menu catalog (→ runner + args) +
  text/JSON/confirm renderers + `resolvePick`; no I/O. TDD (AC-1..AC-4).
- **Phase 106 — CLI shell + wiring** ✓ — `runStart` (pick/confirm/spawn dispatch,
  json/non-tty, error paths), `registerStartCommand`, a `start` entry in the `quickstart`
  command map, and a `cadence start` pointer in `init`'s next-steps output. TDD
  (AC-5..AC-13). Windows `npx`-spawn fix folded in.
- **Phase 107 — Release v1.26.0** ✓ — docs (`commands.md` `start` entry + README
  pointer), MILESTONES/ROADMAP narrative, changeset, lockstep `1.25.0 → 1.26.0` across
  all four published packages. Tag + npm provenance via the manual `Release` workflow at publish.

---

## v1.27.0 — Onboarding breeze: `init` is the front door — STARTED 2026-06-17

Chosen 2026-06-17 (direct follow-on to v1.26 `cadence start`). v1.26 made setup
*routable* — `start` points a newcomer at the right command. v1.27 makes the command
it points at *just work*: `cadence init` becomes a zero-friction front door that
scaffolds a working, real-verification-ready loop with no follow-up commands and no
prompts. Sourced from an onboarding assessment (2026-06-17) that walked install → first
successful loop and found ~8 typed steps + 1 hand-edit + a separate `activate` hop.
**No new DESIGN.md D-number** (additive onboarding/legibility, same lane as
`quickstart`/`start`/`activate`). Recs: rec-20260617-001/002/004 (accepted);
rec-20260617-003 (arg-syntax) + rec-20260617-005 (agent/non-TTY mode) deferred to a
v1.28 follow-on.

**Thesis.** The three init-hub recs cohere: each lands on `init.ts`, and together they
collapse "install → working real-verification loop" from ~8 steps + a hand-edit + a
separate activate into `cadence init` (auto-wired, demo phase, real verifier when a key
is present) → 3 paste-ready commands. The biggest breeze-per-effort of the five
findings.

### Phase 108 — Zero-prompt init that auto-wires the host (rec-20260617-001)

**Objective.** `cadence init` prompts for name (default `unnamed`) + profile, then tells
the user to *separately* run the host install. Make init derive everything: name from
`package.json`/dir, gate profile from git (the existing `suggestGateProfile` heuristic),
and — when a Claude Code workspace is detected (`.claude/` present) — offer (or, with a
flag, auto-run) `cadence-host-claude-code install` in the same step. `--name`/`--preset`/
`--gate-profile` stay as explicit overrides. One command, zero questions, fully wired.

**Files.**
- `packages/core/src/cli/commands/init.ts` — name/profile auto-derivation; host-wire step.
- `packages/host-claude-code/src/install.ts` — reusable install entrypoint init can invoke (or a spawn, mirroring `start`'s launcher discipline — core must not import host code).
- `packages/core/tests/cli/init.test.ts` — auto-derive + host-wire coverage.

**ACs.** (1) `init` with no flags writes a valid `.cadence/` with a derived name (no
`unnamed`) and a git-suggested gate profile, asking nothing. (2) `--name`/`--preset`/
`--gate-profile` still override the derivations. (3) When `.claude/` is present, init
offers/auto-runs the host install without core importing host code (spawn seam, like
`start`). (4) Non-TTY runs never block (no prompt path reachable). (5) Behavior for an
already-initialized dir unchanged (still refuses / `--claude-md` path intact).

### Phase 109 — `init --demo`: a pre-filled first phase in the real repo (rec-20260617-002)

**Objective.** `cadence tutorial` runs in a throwaway sandbox then deletes it — the user
ends with nothing, and the README quickstart's "fill `.cadence/phases/.../DRAFT.md`" is
the steepest step in the happy path. Add `cadence init --demo` (or a `start` route) that
scaffolds a real phase with the objective + AC-1 + task T1 **already written** (reuse the
`tutorial` toy template), so the user runs `approve → done → settle` immediately and
watches a real gate fire/pass **in their own repo**.

**Files.**
- `packages/core/src/cli/commands/init.ts` — `--demo` flag → scaffold the seeded phase.
- `packages/core/src/cli/commands/tutorial.ts` — extract the shared toy-DRAFT template.
- `packages/core/tests/cli/init-demo.test.ts` (new).

**ACs.** (1) `cadence init --demo` leaves a ready-to-approve phase DRAFT in the real
`.cadence/`. (2) The seeded DRAFT carries objective + ≥1 AC + ≥1 task (no hand-edit
needed to reach settle). (3) The toy template is shared with `tutorial` (one source).
(4) `init` without `--demo` is unchanged. (5) The seeded loop runs `approve → done →
settle` clean end-to-end (tested).

### Phase 110 — Fold activation into init when a key is present (rec-20260617-004)

**Objective.** The `mock` verifier is named "NOT real verification" across
init/doctor/config-explain, but turning it on is a *separate* `cadence activate` +
`export ANTHROPIC_API_KEY` dance. At init, if `ANTHROPIC_API_KEY` is already in the env,
offer (or `--activate` auto-select) the `anthropic` provider right there — reusing the
`activate` plan/assess seam (no key persisted). A user who already has a key gets real
verification with zero extra hops and no scolding.

**Files.**
- `packages/core/src/cli/commands/init.ts` — env probe + `--activate`; reuse activate seam.
- `packages/core/src/cli/commands/activate.ts` (or `activate/*`) — shared provider-write seam.
- `packages/core/tests/cli/init-activate.test.ts` (new).

**ACs.** (1) With `ANTHROPIC_API_KEY` set, `init --activate` writes `verifier.provider =
anthropic` (deep-verify seam) without persisting the key. (2) Without the key (or without
`--activate`), init stays on `mock` and prints the existing activate pointer. (3) The
provider-write reuses the `activate` seam (no duplicated logic). (4) Non-TTY safe. (5) The
mock-NOT-real-verification notice is suppressed when real verification was just wired.

### Phase 111 — Release v1.27.0

**Objective.** Docs (`commands.md` init flags `--demo`/`--activate` + the auto-wire
behavior; README quickstart collapsed to the new flow; `providers.md`/`concepts.md`
touch-ups), changeset, lockstep `1.26.0 → 1.27.0` across all four published packages.
Tag + npm provenance via the manual `Release` workflow at publish.

**ACs.** (1) README quickstart reflects the zero-prompt / `--demo` / key-aware flow.
(2) `commands.md` documents the new init flags. (3) Changeset present; all four packages
bumped in lockstep. (4) Full suite green. (5) CLAUDE.md narrative leads with `1.27.0`.

**Scope guards.** *In:* the init-hub trio (auto-derive + host-wire, `--demo`, key-aware
activate) + docs + release. *Out (deferred to v1.28):* rec-003 (auto-derive phase id +
`--ac` syntax shorthands) and rec-005 (agent/non-TTY mode + `--preset agent`). *Out
(YAGNI):* a full interactive init wizard; remembering host choices; non-Anthropic
key-detection at init.

---

## Backfilled: phases 118–230 (2026-06-18 – 2026-07-27)

The following sections were backfilled 2026-07-27, closing a gap where `.cadence/phases/`
kept advancing (through phase 230) without ROADMAP.md/MILESTONES.md being updated to
match, following the shipped-version retrospective convention this repo already uses for
delivered milestones (see Phase 111 and earlier). Each backfilled phase's own settled
artifacts under `.cadence/phases/<N>-<slug>/` are the record and were not modified by this
backfill — these sections are an index into that record, not a replacement for it.

## v1.30.0 – v1.32.0 — Hardening pass, draft/settle ergonomics, and release integrity — ✓ SHIPPED 2026-06-18 → 06-23

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/118–129`. None of
these tags has a dedicated release phase, so the phase→version attribution below is
**date-derived** (settle date vs tag date) and is approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.30.0 | 2026-06-18 | 118–122 |
| v1.31.0 | 2026-06-19 | 123 |
| v1.32.0 | 2026-06-23 | 124, 129 |

This arc opens with phase 118, a hardening review that turns prior review findings into
fail-closed behavior: centralized phase-slug validation before every filesystem join (path
traversal refusal), `execFileSync` argv git diff collection replacing shell-string
interpolation (metacharacter injection), config loading that refuses invalid
`.cadence/config.json` instead of silently falling back to defaults, and a docs pass
reconciling README/DESIGN with the shipped (not archived) Codex adapter. The next phases are a
DX pass on the loop's day-to-day surface: 119 lets `draft new` derive its own phase/task id and
adds `--pass-all`/`--ac-pass` settle shorthands; 120 makes gate bypasses durably auditable — a
`SUMMARY.json` `gateBypasses` array, a rendered Markdown section, and a loud settle-time stderr
warning, closing a silent-bypass gap; 121 is a local-only, gitignored, sourced
competitive-positioning note for launch prep with deliberately narrow claims; 122 closes the
remaining Codex host-adapter test-parity gaps (local hook install roundtrip, prompts sourced
from the shared `COMMAND_GUIDANCE`/`SCOUT_DIALOGUE` catalog). Phase 123 adds first-real-work
DRAFT templates (`bugfix`/`feature`/`refactor`) to `draft new` so a newcomer's first real phase
doesn't require hand-authoring Objective/AC/Tasks/Boundaries from scratch. Phase 124 hardens the
release process itself: `scripts/release-integrity.mjs` creates/updates the GitHub Release for
the published tag and verifies npm+tag+GitHub-Release agreement across every public package,
failing loudly on mismatch instead of leaving an `untagged-*` draft. Phase 129, after the
numbering gap, rebuilds `cadence tutorial` around a genuine refuse→fix→pass arc — the demo
stages an unbacked AC-1 claim, lets settle's `test-coverage` gate really refuse it, then adds a
real test and genuinely passes, making the refusal itself the tutorial's money moment, with zero
engine changes. **No new DESIGN.md D-number** across this arc — all eight phases are additive to
existing models (path/config safety, the draft/settle CLI surface, the Codex adapter, the
release pipeline, the tutorial).

- **Phase 118 — hardening review: fail-closed config, path-safe phases, shell-safe diffs** ✓ —
  centralized phase-slug validation before filesystem joins across draft/spec approve/new,
  settle, and MCP resource reads; replaced shell-string git diff collection with `execFileSync`
  argv execution (regression-tested against shell-metacharacter filenames); invalid
  `.cadence/config.json` now fails closed instead of falling back to defaults; reconciled
  README/docs/DESIGN with the shipped Codex adapter; full local lint/typecheck/test/build gate
  green.
- **Phase 119 — auto-derived phase id + settle pass shorthands** ✓ — `cadence draft new --title
  "..."` (positionals omitted) now derives the next-free phase slug and task id `01` itself;
  added `--pass-all` and `--ac-pass <id...>` settle shorthands so ACs can be marked PASS without
  the `AC-1=pass` syntax; `cadence progress` prints the simplified command. Existing explicit
  `draft new <phase> <num>` and `--ac AC-1=pass` paths stay compatible.
- **Phase 120 — loud bypass audit trail** ✓ — settle now records an optional `gateBypasses`
  array in `SUMMARY.json` (gate, flag, reason), renders a `## Gate bypasses` section in
  `SUMMARY.md`, and prints a `settle bypass [...]` stderr warning for each recorded bypass; clean
  settles are unaffected — `gateBypasses` stays absent and the section is omitted.
- **Phase 121 — competitive objection FAQ** ✓ — local-only, gitignored `COMPETITIVE.md`
  launch-prep note: sourced positioning against Spec Kit, OpenSpec, BMad Method, CodeRabbit,
  Greptile, Qodo, Graphite, and Thoughtworks Radar, a narrow in-loop-enforcement wedge claim, an
  objection FAQ, and an explicit "overclaims to avoid" section.
- **Phase 122 — Codex host adapter parity tests** ✓ — added Codex-equivalent local hook install
  roundtrip coverage (`.codex/hooks.json` through the local shim) and re-sourced Codex prompt
  prose from the shared `COMMAND_GUIDANCE`/`SCOUT_DIALOGUE` catalog (including `cadence-scout`),
  with parity tests locking prompts to Codex-shaped frontmatter (no Claude `allowed-tools`/
  autorun line).
- **Phase 123 — draft templates for first real work** ✓ — `cadence draft new --template
  <bugfix|feature|refactor>` renders a deterministic, non-placeholder Objective/AC/Tasks/
  Boundaries body for a newcomer's first real DRAFT; validated against unknown template names
  (refuses before writing) and against existing no-template/explicit-phase-id behavior; README/
  quickstart/command reference document the first-real-phase command and that templates are
  scaffolds to edit, not proof of correctness.
- **Phase 124 — release integrity: GitHub releases stay in sync** ✓ — new
  `scripts/release-integrity.mjs` discovers public packages, validates lockstep versions,
  extracts the `packages/core/CHANGELOG.md` entry, and creates/updates the GitHub Release for the
  pushed tag; the Release workflow runs it post-tag with `GH_TOKEN`/`NODE_AUTH_TOKEN`, failing
  loudly (naming the mismatched package/tag/release) instead of leaving an `untagged-*` draft;
  `docs/release.md` now defines "done" as npm + tag + GitHub Release + latest marker all
  agreeing.
- **Phase 129 — rebuild tutorial around the catch (refuse→fix→pass)** ✓ — `cadence tutorial` now
  stages an unbacked AC-1 claim, lets `settle run --auto` genuinely refuse it (`test-coverage`
  names AC-1, loop stays in BUILD), then adds a real `sum.test.mjs` and genuinely passes to IDLE
  with a SUMMARY; the refusal renders as a visually distinct banner; no `--ac` manual assertion
  or coverage-bypass flag anywhere in the tutorial path; zero engine changes.

*(Phases 125–128 were never used — see the numbering ledger.)*

## v1.33.0 – v1.36.0 — Onboarding trust: agent-prompt, doctor repairs, dry-run preview, and the onboarding-honesty wave — ✓ SHIPPED 2026-06-25 → 07-01

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/130–139`. None of
these tags has a dedicated release phase inside this arc, so the phase→version attribution
below is **date-derived** (settle date vs tag date) and is approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.33.0 | 2026-06-25 | 130 |
| v1.34.0 | 2026-06-26 | 131 |
| v1.35.0 | 2026-06-26 | 132 |
| v1.36.0 | 2026-07-01 | 133–139 |

This arc runs two related campaigns back to back. Phases 130–132 build the first-run trust
surfaces that let a new adopter see what CADENCE will do before it does it: `cadence
agent-prompt` (a copy-paste prompt that hands a fresh user's AI agent the DRAFT-then-stop
workflow, backed by one pure `renderAgentPrompt` shared by the command and `init`'s output),
`doctor --fix`/`--wire-host`/`--dry-run` (best-effort auto-repair of onboarding drift —
git-hooks, STATE.md, host install — classified `auto`/`wire-host`/`manual` via a pure
`planFixes`), and `init --dry-run` (a pure `planInit` → `InitPlan` that resolves everything a
real init would and prints a fit-check preview without writing anything, so `init` can be run
safely inside a populated repo). Phases 133–139 are a different shape of work: they are the
direct fix set from an onboarding-honesty audit (the `rec-20260701-00x` series, findings
F2/F4/F5/F6/F9/F10), shipped together as v1.36.0 ("onboarding-honesty wave 1"). Each phase
closes one concrete gap between what CADENCE claims about itself and what it actually does —
`doctor`'s git-hooks check flagging a directory that was never there, `cadence progress`
lacking `--json`, `init --demo` printing next-step blocks that immediately refuse because a
demo phase is already open, the README's real-phase walkthrough missing an inline
`--no-approve` pointer, three surfaces breaking the "always name a concrete next move" pattern,
and a slash-command count published inconsistently across four docs. Phase 139 is the
capstone and the largest single change in the arc: it flips the default `coverageMode` from
`mention` to `assertion` for all three presets, derives a real `verification.testCommand` from
the target repo's `package.json#scripts.test` + detected package manager, and makes
`build-test-must-pass` print a loud stderr notice instead of passing silently when no test
command is configured — closing the gap between what `cadence tutorial` demonstrates
(real enforcement) and what a fresh `init` actually delivered. All published packages moved in
lockstep across the four tags. **No new DESIGN.md D-number** in this window (git history on
`DESIGN.md` has no commits in the 06-24 → 07-02 range).

- **Phase 130 — `cadence agent-prompt` + init block** ✓ — pure `renderAgentPrompt(goal?)`
  substitutes a supplied goal or falls back to `<your goal>`; the `agent-prompt` CLI command
  and a new "Hand it to your AI agent" block in `init`'s output share the same renderer so they
  cannot drift; the prompt teaches `cadence draft new --template`, AC tagging, and explicitly
  tells the agent to stop before `draft approve`.
- **Phase 131 — `doctor --fix`/`--wire-host`/`--dry-run`** ✓ (rec-20260619-004) — a pure
  `planFixes(report)` classifies each non-ok doctor finding as `auto`/`wire-host`/`manual`;
  `applyFixes` best-effort-repairs git-hooks (via `git config`) and STATE.md
  (`renderStateMd`), host wiring is gated behind `--wire-host` and deduped by fix id, and
  `--dry-run` previews without writing.
- **Phase 132 — `init --dry-run` fit-check preview** ✓ (rec-20260619-005) — a pure
  `planInit(cwd, opts, env)` composes the existing resolution helpers (`deriveName`,
  `detectTestGlobs`, gate-profile suggestion, preset/activation/host decisions) into an
  inspectable `InitPlan`; `--dry-run` short-circuits before any write and prints the rendered
  plan, including on an already-`.cadence/`-initialized repo (previews instead of refusing).
  Real write path left byte-for-byte unchanged.
- **Phase 133 — doctor git-hooks check: verify dir before flagging/fixing** ✓
  (rec-20260701-002, F2) — a missing `.githooks/` directory now reports not-applicable
  instead of `warning`, and `--fix` never overwrites a pre-existing custom `core.hooksPath`
  (e.g. a Husky `.husky` setup); happy path unchanged.
- **Phase 134 — `cadence progress --json`** ✓ (rec-20260701-004, F4) — mirrors
  `recommendService`'s `--json` pattern, emitting the same structured `{ command, reason }`
  payload the service already returns instead of requiring callers to regex the rendered text.
- **Phase 135 — `init --demo`: suppress conflicting next-step blocks** ✓ (rec-20260701-005,
  F5) — the generic "Your first loop" and "Hand it to your AI agent" blocks (both of which
  immediately refuse with `loopPosition is DRAFT` when a demo phase is already open) are
  suppressed when `--demo` seeded a phase; the "Demo phase ready" (approve → done → settle)
  block still prints unchanged.
- **Phase 136 — README real-phase example: inline `--no-approve` pointer** ✓
  (rec-20260701-006, F6) — investigation found the agent-prompt side of this finding already
  fixed in phase 130; the remaining gap was the README's "drive a real phase yourself"
  walkthrough showing a bare `draft approve` with no inline pointer to `--no-approve` for the
  non-interactive/CI/agent case, now added.
- **Phase 137 — Refusal trio: concrete next-move everywhere** ✓ (rec-20260701-007, F10) —
  three fixes: BUILD-state `cadence progress` now names the actual first-pending task id (or
  `settle run --auto`) instead of an unrunnable compound OR command; `draft approve` on a
  missing DRAFT.md gives a clean guarded refusal (mirroring `spec approve`) instead of a raw
  ENOENT; `settle run` out of position now names the actual next step via the same
  `nextAction()` `cadence progress` uses.
- **Phase 138 — Docs truth pass: slash-command counts + start menu completeness** ✓
  (rec-20260701-011, F9–F10) — reconciled the slash-command count to code truth (12) across
  README, quickstart, and claude-code.md (including a broken TOC anchor); added the 3 missing
  commands to quickstart's table; added a 7th `cadence start` menu option ("Turn on real
  verification" → `cadence activate`) so the guided front door reaches the remedy its own
  mock-verifier banner recommends by name. The README flagship-walkthrough claim in the same
  rec was live-tested and found already accurate — scoped out, no change needed.
- **Phase 139 — Default install enforces what the tutorial demonstrates** ✓
  (rec-20260701-001, wave 2, "enforcement wedge") — flips `verification.coverageMode` to
  `'assertion'` by default for all three presets (`solo`/`team`/`production`); adds a pure
  `detectTestCommand` helper (covers all 4 lockfile types + no-lockfile/no-scripts fallbacks)
  wired into both `InitPlan` and the real `init.ts` write path; `build-test-must-pass` prints a
  new `NO_TEST_COMMAND_NOTICE` via `ctx.io.err` instead of passing silently when no test
  command is configured. Existing `.cadence/config.json` files are untouched — the flip only
  applies to new inits.

- **Scope guards (as built).** *In:* the full agent-prompt/doctor-fix/dry-run trust surfaces
  (130–132) and the complete onboarding-honesty wave-1 fix set (133–139, all six audit
  findings plus the enforcement-default flip). *Out:* `--host` variants or host
  auto-detection in the agent prompt; refactoring `init`'s real write path to consume
  `planInit`; `cadence init --json`; a `cadence explain` start-menu option (phase 138 noted no
  equivalent forcing function existed, deferred); rec-003 (SUMMARY provenance) and rec-009
  (sealed gates), explicitly called out in phase 139's DRAFT as separate, later phases.

## v1.37.0 – v1.38.0 — SUMMARY gate provenance + sealed production gates — ✓ SHIPPED 2026-07-02 → 07-03

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/140–141`; those
artifacts are the record and were not modified. Phase 140's attribution to v1.37.0 is
**evidenced** (named explicitly in the v1.37.0 release commit and `packages/core/CHANGELOG.md`).
Phase 141's attribution to v1.38.0 is **date-derived**: its merge commit (`f9205d16`, PR #123)
landed 2026-07-02 20:28 (-0500), after the v1.37.0 tag (18:09 same day) and before the v1.38.0
tag (2026-07-03 13:58) — but phase 141 shipped without its own changeset, so `gates.sealed`
never appears in either release's CHANGELOG prose; v1.38.0's changelog entry names only phases
142–144.*

| tag | tagged | phases attributed |
|---|---|---|
| v1.37.0 | 2026-07-02 | 140 (evidenced) |
| v1.38.0 | 2026-07-03 | 141 (date-derived; undocumented in changelog) |

This arc closes the three-recommendation "enforcement-wedge wave 2" trio the operator opened
with rec-20260701-001/-003/-009 — three separate gaps in the settle loop's honesty story.
Phase 140 makes a settle's PASS verdicts auditable: `SUMMARY.json`'s new `gates[]` array records
per-gate `ran`/`skipped` (+ reason) provenance for all 8 settle-dispatched gates in
`GATE_ORDER`, each `acResults[]` row carries a per-AC `evidence` class (`ai-verified` /
`executed` / `assertion` / `mention` / `unverified`) derived by a new pure
`gates/ac-evidence.ts`, and a mock-provider deep-verify is now structurally prevented from ever
reporting `ai-verified`; `SUMMARY.md` renders both a `## Gate provenance` section and per-AC
evidence tags, and pre-phase SUMMARY records stay parseable. v1.37.0's own release commit
titled itself "enforcement-wedge wave 2 (**partial**)" — phase 141, the trio's third leg, was
still in flight at cut time. Phase 141 finishes it: the `production` gate-profile preset now
seals `test-coverage` and `build-test-must-pass` via a new `gates.sealed: string[]` config
field, and both gates refuse `--force`/their own `--allow-*` flag outright when sealed, with a
refusal message that names `gates.sealed`. The phase's own follow-up commit records that
shipping it closed "wave 2's enforcement-wedge trio (001/003/009 all shipped now)." No new
DESIGN.md D-number resulted from either phase.

- **Phase 140 — SUMMARY gate provenance** ✓ (rec-20260701-003) — `SUMMARY.json`'s `gates[]`
  array records ran/skipped(+reason) provenance for all 8 settle-dispatched gates in
  `GATE_ORDER`; `acResults[]` rows carry a derived `evidence` class; mock-provider deep-verify
  never yields `ai-verified` (it falls through to that AC's test-coverage evidence instead);
  `SUMMARY.md` renders the new `## Gate provenance` section plus per-AC evidence tags; pre-phase
  SUMMARY records without the new fields still parse and render unchanged.
- **Phase 141 — sealed gates: production preset makes named gates non-bypassable** ✓
  (rec-20260701-009) — new `gates.sealed: string[]` config field (defaults `[]`, backward
  compatible); the `production` preset sets it to `['test-coverage', 'build-test-must-pass']`
  (`solo`/`team` presets unchanged, stay `[]`); a shared `isGateSealed(ctx, gateId)` predicate
  makes both `coverage.ts` and `build-test-must-pass.ts` ignore `--force` and their per-gate
  `--allow-*` flag when sealed, refusing with a message that names `gates.sealed`; unsealed
  bypass behavior (and its bypass-notice logging) is byte-for-byte unchanged.

- **Scope guards (as built).** *In:* per-gate/per-AC provenance rendering and evidence-class
  derivation (140); the `gates.sealed` non-bypass mechanism, scoped to exactly `test-coverage`
  and `build-test-must-pass` on the `production` preset only (141). *Out:* sealing any gate
  besides those two, changing what makes either gate refuse in the first place, or touching the
  `solo`/`team` presets' bypass posture — all three explicitly excluded in phase 141's
  Boundaries.

## v1.38.0 – v1.39.0 — Cross-worktree handoff picker + intelligence-ledger lifecycle — ✓ SHIPPED 2026-07-03

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/142–149`; those artifacts
are the record and were not modified.*

| tag | tagged | phases attributed |
|---|---|---|
| v1.38.0 | 2026-07-03 | 142–144 (**evidenced** — phase 144 is the release phase) |
| v1.39.0 | 2026-07-03 | 145–149 (date-derived) |

This arc closes two adjacent but distinct milestones on the same day. Phases 142–144 finish the
cross-worktree handoff-picker line: 142 extracts the git-worktree-discovery plumbing the
phase-collision guard already used (`parseWorktreePorcelain`, `normalizeWorktreePath`,
`isSameWorktree`, `worktreeKey`) into a shared `packages/core/src/git/worktrees.ts` module and adds
a new best-effort `gatherHandoffCandidates` primitive that live-scans local + sibling worktrees for
resumable handoff docs, ranked freshest-first — deliberately no cached index, the same
"observe ground truth" philosophy the collision guard already locked in; 143 wires that primitive
into `cadence resume`'s CLI/service layer as an opt-in picker (`--list`/`--pick <n>`/`--path <p>`/
`--local`, a `resume` config block, a strictly read-only sibling-resume path) while keeping
single-worktree output byte-identical to pre-phase-143; 144 documents the full surface across
commands.md/config.md/concepts.md, appends a DESIGN.md §13 addendum (explicitly no new D-number —
this is a sibling application of §13's locked "ground truth, not a registry" decision, extended
from phase numbers to handoff docs), and cuts the v1.38.0 lockstep release. Phases 145–149 then
work through a batch of intelligence-ledger and CLI-ergonomics fixes that landed against the
already-tagged v1.39.0 with no dedicated release phase of their own: 145 stops a settled phase's
`converted` recommendation from silently vanishing into `ledger.archived`, routing it through a new
visible `settle-pending` status instead (surfaced by `cadence doctor`/`cadence progress`, promotable
only to `shipped`); 146 adds `--top <n>` truncation to `cadence recommend` plus a
`/cadence-recommend` slash command for both hosts as a lightweight front door; 147 fixes issue
#129 — the collision guard matched upstream occupancies on phase number alone, so a phase's own
already-pushed SPEC/DRAFT reflected back from `origin` looked like a foreign conflict on the very
next `draft new`/`settle run` — by exempting an upstream occupancy only when its full directory name
(number + slug) exactly matches a local occupancy's, leaving sibling matching and genuinely
different same-numbered upstream phases unaffected; 148 and 149 are direct follow-ons that 145's own
boundaries explicitly deferred to "a later phase in this arc" — `settle run --ship-ref <text>`
(issue #134) promotes a converted recommendation straight to `shipped` instead of the default
settle-pending advance, and `cadence milestone close <id>` (issue #135) gives an `exported`
milestone a `closed` terminal status with a non-blocking advisory on unshipped members. No new
DESIGN.md D-number resulted from either half of this arc.

- **Phase 142 — worktree-discovery extraction + handoff-candidate core** ✓ — extracted the
  phase-collision guard's git-worktree-discovery plumbing into `packages/core/src/git/worktrees.ts`,
  rewired `occupancy.ts` onto it with zero behavior change (regression-guarded by its own unmodified
  test file), and added the unwired `gatherHandoffCandidates` primitive consumed starting phase 143.
- **Phase 143 — CLI/service integration + picker for `cadence resume`** ✓ — wired
  `gatherHandoffCandidates` into `cadence resume`: `--list`/`--pick`/`--path`/`--local` flags, a
  `resume` config block (`crossWorktree` default true, `autoList` default false), a TTY-aware
  picker, and a hard-invariant read-only sibling-resume path (no `lastHandoff` stamp, no writes to a
  foreign `.cadence/`, `context: null` on `--full` for a sibling pick).
- **Phase 144 — docs + release for cross-worktree handoff picker (v1.38.0)** ✓ — documented the
  full `resume` flag surface in commands.md, a new `## resume` section in config.md, a
  concepts.md addendum, and a DESIGN.md §13 addendum; cut the v1.38.0 lockstep release across all
  four published packages.
- **Phase 145 — settle-pending recommendation status** ✓ — a settling phase's `converted`
  recommendation now transitions to a visible `settle-pending` status instead of being archived;
  `settle-pending → shipped` is the only sanctioned promotion; `cadence doctor`/`cadence progress`
  surface pending-ship recs with the exact promote command.
- **Phase 146 — `cadence recommend --top <n>` + `/cadence-recommend` slash command** ✓ — core
  truncation logic (`report.totals.ranked` still reports the pre-truncation count), a renderer
  truncation note, the CLI flag, and a new `/cadence-recommend` slash command for both hosts
  (auto-run `cadence recommend --top 5`), bumping Claude Code's installed-command count 12→13.
- **Phase 147 — upstream self-authorship exemption for the phase-collision guard** ✓ (issue #129)
  — exempts an `upstream` occupancy from conflicting only when its full directory name (number +
  slug) exactly matches a `local` occupancy's name at the same number; a differently-named upstream
  phase at the same number, and any `sibling` occupancy, still conflicts as before.
- **Phase 148 — `settle run --ship-ref` shortcut** ✓ (issue #134) — opt-in `--ship-ref <text>`
  promotes a settling phase's `converted` recommendation straight to `shipped` (setting
  `shippedRef`), reusing the existing tested `converted → shipped` transition; omitting the flag
  leaves settle's default behavior unchanged.
- **Phase 149 — `cadence milestone close <id>` verb** ✓ (issue #135) — new transition (legal only
  from `exported`) moves a milestone to `closed`, with an optional `--ref <text>` stored as
  `closedRef` and rendered in MILESTONES.md's "## Closed" section; closing warns but does not block
  on any linked recommendation that isn't yet `shipped`.

- **Scope guards (as built).** *In:* cross-worktree handoff discovery + picker + docs + release
  (v1.38.0); settle-pending ledger status, `recommend --top` + slash command, the collision-guard
  self-match fix, the `--ship-ref` shortcut, and the milestone `close` verb (v1.39.0). *Out:* phase
  143 left `cadence handoff`'s write path/retention pruning untouched; phase 145's boundaries
  explicitly deferred both the `--ship-ref` flag and any `cadence milestone` command changes to
  "a later phase in this arc" — fulfilled by 148 and 149 respectively; phase 149 explicitly declined
  a `milestone reopen`/`unclose` verb as not requested by its source issue.

## v1.40.0 – v1.41.0 — AC-ref parser fix, structured draft editing, MCP intelligence-lifecycle parity — ✓ SHIPPED 2026-07-04 → 07-04

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/150–154`; those
artifacts are the record and were not modified. Phase→version boundaries **evidenced**
(phase 152 is the release phase for v1.40.0, phase 154 for v1.41.0 — both tags shipped the same
day).*

| tag | tagged | phases attributed |
|---|---|---|
| v1.40.0 | 2026-07-04 | 150–152 (**evidenced** — phase 152 is the release phase) |
| v1.41.0 | 2026-07-04 | 153–154 (**evidenced** — phase 154 is the release phase) |

Two same-day releases closing out a legibility bug and opening a structured write path. Phase
150 was found while dogfooding phase 149 (issue #135): `status.ts` and `notify/collect.ts` each
carried a byte-identical private `parseAcRefs(done: string)` whose exact-match regex
(`/^AC-\d+$/`) silently dropped any comma-token with trailing annotation text — e.g. `done: AC-1,
AC-2, AC-3, AC-4 (core logic)` parsed to only three ids, leaving AC-4 stuck `pending` with no
diagnostic pointing at the real cause. The fix de-duplicated both private copies into one shared,
tested `packages/core/src/parse/ac-refs.ts` using a per-token prefix match. Phase 151 is the
larger piece: three new additive `cadence draft` subcommands (`set-objective`, `add-ac`,
`add-task`) that mutate a PENDING `DRAFT.md`'s sections from the CLI, round-tripping byte-exactly
through `parseDraftMd`/`renderDraftBody` — hand-editing stays fully supported, this just closes
the class of bug where a hand-typed heading typo silently corrupts AC/task id sequencing. Phase
152 released v1.40.0, documenting the three subcommands in `commands.md` and bundling phases
139-151. The second half of the arc, phase 153, closes MCP tool-parity gaps in the
scout-to-phase intelligence lifecycle: an MCP-only client could add or promote a recommendation
but not convert it to a phase, propose a milestone, or archive it. Three new thin-wrapper tools
(`cadence_recommendation_convert`, `cadence_milestone_propose`, `cadence_recommendation_archive`)
plus a `cadence://phase/{phase}/summary.json` resource close that gap, and the
`cadence_recommendation_promote` tool description was rewritten to point at the two new tools
instead of a CLI-only dead end. Phase 154 released v1.41.0, documenting the additions in
`docs/mcp.md` and bumping the advertised tool count from 15 to 18. All four published packages
bumped `1.39.0 → 1.40.0 → 1.41.0` in lockstep across the two releases. **No new DESIGN.md
D-number** in either version (both additive to existing models: the draft-parsing model and the
D11 MCP imperative-loop surface).

- **Phase 150 — AC-ref parser drops ids after trailing annotation** ✓ — deduplicated the
  byte-identical private `parseAcRefs` from `status.ts` and `notify/collect.ts` into a shared
  `packages/core/src/parse/ac-refs.ts` using a per-token prefix match instead of the exact
  whole-token match, so a trailing annotation after a valid `AC-N` id no longer silently drops it.
- **Phase 151 — structured draft editing: `draft add-ac` / `add-task` / `set-objective`** ✓ —
  three additive CLI subcommands that mutate a PENDING `DRAFT.md`'s Objective/AC/Tasks sections,
  round-tripping byte-exactly through `parseDraftMd`; `add-task --done` refuses on an unknown AC
  id, all three refuse outside `PENDING` status.
- **Phase 152 — Release v1.40.0** ✓ — documented the three phase-151 subcommands in
  `docs/reference/commands.md`; lockstep `1.39.0 → 1.40.0` across all four published packages;
  bundled phases 139-151.
- **Phase 153 — MCP parity for the intelligence lifecycle** ✓ — added
  `cadence_recommendation_convert`, `cadence_milestone_propose`, `cadence_recommendation_archive`
  as thin wrappers over the existing service/store functions, a `summary.json` MCP resource, and
  rewrote the `cadence_recommendation_promote` description to name the two new tools as real
  next steps.
- **Phase 154 — Release v1.41.0** ✓ — documented phase 153's three tools + resource in
  `docs/mcp.md` (tool count 15 → 18); lockstep `1.40.0 → 1.41.0` across all four published
  packages.

- **Scope guards (as built).** *In:* the AC-ref parser fix, the three structured-draft-editing
  subcommands, the two release cuts, the three MCP intelligence-lifecycle tools, the
  SUMMARY.json resource, the promote-description fix. *Out:* phase 153 explicitly declined
  `cadence_recommendation_unarchive` and `cadence_milestone_accept/defer/export` MCP tools —
  out of scope per rec-20260701-010's stated fix list, left as a follow-up recommendation if more
  parity is wanted later.

## v1.42.0 — Boundary enforcement + subagent dispatch — ✓ SHIPPED 2026-07-06

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/155–160`; those
artifacts are the record and were not modified. Phase→version boundaries **evidenced**
(phase 160 is the release phase for this tag).*

`boundaryEnforcement` shipped warn-only: the pre-tool hook could see an edit land outside
the DRAFT's declared `files:` and say so, but nothing refused, and settle never
re-derived the violation from the diff — so a boundary was a suggestion at the moment it
mattered most, the completion claim. This milestone closes both ends. The dispatch work
is the other half of the same session-discipline problem: `cadence dispatch plan` turns
the approved DRAFT's `depends:` graph into dependency-ordered waves, and phase 158 makes
a worker that keeps editing *after* reporting DONE visible instead of silent. All six
phases settled; all published packages bumped `1.41.0 → 1.42.0` in lockstep. **No new
DESIGN.md D-number** (additive to the existing boundary + dispatch models).

- **Phase 155 — boundary-enforcement `block` mode** ✓ (rec-20260704-001) — opt-in
  `boundaryEnforcement: 'block'`; the pre-tool edit check refuses the edit rather than
  warning. Default `warn` behavior byte-for-byte unchanged.
- **Phase 156 — settle-time boundary diff scan** ✓ — direct follow-on to 155: settle
  re-derives touched paths from the diff and compares them against the DRAFT's `files:`,
  so a violation that dodged the edit-time hook is still caught at the completion claim.
- **Phase 157 — multi-line Objective truncation fix** ✓ (rec-20260704-002) —
  `parseSpecMd` kept only the first line of a multi-line `## Objective`, silently
  discarding SPEC content downstream of the parse.
- **Phase 158 — subagent task-redundancy monitoring** ✓ — post-DONE file touches
  detected at edit time and at `SubagentStop`.
- **Phase 159 — wave-based subagent dispatch** ✓ — `cadence dispatch plan` emits
  dependency-ordered dispatch waves from the approved DRAFT.
- **Phase 160 — Release v1.42.0** ✓ — changeset consumed; lockstep `1.41.0 → 1.42.0`;
  CLAUDE.md narrative leads with `1.42.0`.

- **Scope guards (as built).** *In:* both boundary-enforcement halves, the SPEC parser
  fix, redundancy monitoring, dispatch waves, release. *Out:* `block` as the default
  (`warn` remains default); automatic wave *execution* — `dispatch plan` emits the plan,
  the operator/host runs it.

## v1.43.0 – v1.44.1 — Trustworthy verification, gate/settle audit-trail integrity, onboarding polish — ✓ SHIPPED 2026-07-10 → 07-12

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/161–177`. None of
these tags has a dedicated release phase, so the phase→version attribution below is
**date-derived** (settle date vs tag date) and is approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.43.0 | 2026-07-10 | 161–164 |
| v1.44.0 | 2026-07-11 | 165–169 |
| v1.44.1 | 2026-07-12 | 170, 171, 173, 174, 176, 177 |

Three threads run through this window. The first is closing the "mock-default undercuts the
enforcement wedge" competitive risk end to end: phase 164 makes verifier-key discovery reach
beyond `export`ed env vars (`.env` file, committed provider config) and turns `cadence activate`
into a real smoke-tested call instead of a key-string check; phase 165 adds a 4th verifier
provider (`host-cli`) that shells out to the user's already-authenticated `claude`/`codex`
binary so independent verification works with zero separately-configured API key; phases 166–167
generalize assertion-mode coverage from a JS/TS-only scanner into a shared lexer engine with
built-in python/go/rust/php profiles (167 is this arc's other complex-tier keystone, alongside
163); phase 169 closes a real documented gap — a test hidden behind `.skip`/`.todo`/`.failing`
no longer counts as qualifying coverage even with an intact assertion inside it. The second
thread is settle/gate audit-trail integrity: phase 170 makes a refusing gate persist a SUMMARY
instead of vanishing with only an ephemeral stderr line, phase 173 adds optimistic-concurrency
revision checking to the single state-write choke point so two racing writers can't silently
lose an update, and phase 176 closes the last gap in that story — a gate that *throws* (not just
one that refuses) now also produces an audited SUMMARY. The third thread is onboarding and
portfolio polish: phase 161 sweeps stale surface-model/Claude-Code-only doc claims and adds a
CTO-facing README section, phase 162 makes Codex a one-command bootstrap target, phase 163
(complex tier) hardens `cadence resume`/`handoff` with fetch-backed freshness checks and a
completion gate, phase 171 fixes a real destructive-install incident (malformed
`.claude/settings.json` silently wiped third-party hooks), and phase 174 adds a post-settle
retro digest with an optional `gh issue` offer. The test-gutting demo becomes the README's
flagship example across three phases: 168 lands it as a committed, deterministic example; 175
(no phase directory — see numbering ledger) repositions the README hero to lead with it; a stale
branch merge (PR #189) accidentally reverted that hero back to billsplit-only, and 177 restores
it with an animated `gutting.svg` terminal recording. All published packages advanced
`1.42.0 → 1.43.0 → 1.44.0 → 1.44.1` in lockstep across the three tags. **No new DESIGN.md
D-number** (D12 predates this window at Phase 70; nothing here crossed a locked-decision
boundary).

- **Phase 161 — Portfolio readiness doc sync** ✓ — normalized "one engine, three surface
  categories ... four current entry points" vocabulary across README/docs/DESIGN.md/CONTEXT.md,
  removed stale "Claude Code only"/exclusive-ambient-gates claims (Codex now described as a
  shipped host-adapter/conformance consumer), added a "For technical reviewers" section + Mermaid
  architecture diagram + portfolio summary to README, backed by a new doc-content assertion test.
- **Phase 162 — Codex first-run bootstrap** ✓ (rec-20260708-001) — added a Codex bootstrap entry
  point that shells out to the Codex host installer, generalized the managed agent block so
  `AGENTS.md` generates/regenerates alongside `CLAUDE.md`, added Codex readiness doctor
  checks/fixes, and documented the pre-Codex first-run ordering with a CLI fallback.
- **Phase 163 — Handoff/Resume hardening: freshness & completion gates** ✓ — fetch-backed git
  facts (`readGitFacts` fetches by default, `--no-fetch` opt-out), an origin-ahead banner
  (`checkRemoteFreshness`, `config.resume.remoteCheck`, `--offline`), unfilled
  `<!-- FILL IN -->` section detection on resume, a new `cadence handoff --check` completion
  gate (exit 0/1/3), and handoff's files-in-play capped to the same selected recs every other
  scope uses.
- **Phase 164 — Trustworthy verifier activation** ✓ — broader key discovery
  (`discoverKey`: env var, then a repo-root `.env` file, no new runtime dependency), a
  non-skippable activation smoke test gating `cadence activate`'s reported success on one real
  provider call, and committed-provider-config inheritance so a teammate with the same kind of
  key inherits real verification without running `activate` themselves; an as-built T5 amendment
  threaded `cwd`/`repoRoot` into 6 real production verifier-selection call sites (doctor, settle
  ×3, build/draft gates, spec-approve) after independent review found the unit-tested primitives
  alone didn't reach `cadence mcp serve --repo <path>`.
- **Phase 165 — Host-CLI headless verifier provider** ✓ (rec-20260710-002) — a 4th verifier
  provider (`host-cli`) spawning the user's already-authenticated `claude`/`codex` binary in
  headless mode; the JSON-extraction/schema-repair-retry harness was factored out of
  `local-client.ts` into a shared transport-agnostic module reused by both providers; loud,
  non-blocking mock fallback when the binary is missing/unauthenticated. As-built: only
  `per-task-verify` got a real `hostCli` builder wired end-to-end — `deep-verify` and the other
  4 review families still fall back to mock, narrowing AC-1's original scope. Per-gate-run
  batching (rec-20260710-004) and the MCP-driven inversion alternative (rec-20260710-003) were
  explicitly deferred.
- **Phase 166 — Language-aware coverage defaults** ✓ — `cadence init` now defaults
  `verification.coverageMode: 'assertion'` only for detected js/ts projects; every other/unknown
  language defaults to `mention` with language-aware default test-file globs (python/go/rust/php);
  the test-coverage gate's refusal message now distinguishes a glob-discovery miss from an
  assertion-parsing miss, and `cadence doctor` flags assertion mode paired with a non-js/ts
  detected language.
- **Phase 167 — Shared-lexer multi-language assertion-coverage engine** ✓ — generalized
  `findTestSpans` into one shared string/comment-aware engine parameterized by a per-language
  profile (opener/assertion patterns, comment/string tables, one of four block-boundary
  strategies), re-expressing js/ts with byte-identical behavior and shipping built-in
  python/go/rust/php profiles, per-file dispatch with a strict zero-spans-on-unrecognized-shape
  invariant, an add-only `verification.coverageProfiles` config escape hatch with load-time
  validation, a `cadence verify coverage --explain` diagnostic, and a doc-tested supported-
  language matrix. Zero new runtime dependency — homegrown lexer, no tree-sitter (dec-20260711-001,
  LOCKED).
- **Phase 168 — Land test-gutting demo as a committed example** ✓ — extracted
  `docs/demo-test-gutting.zip` into `examples/demo-test-gutting/`, verified `run-demo.sh`
  end-to-end against a locally built v1.43.0 CLI, reconciled `docs/DEMO.md`'s transcripts against
  real v1.43 output (Beat 3's refusal message had drifted under phase 166's diagnostics),
  confirmed determinism across two independent runs.
- **Phase 169 — Assertion-mode coverage refuses the .skip/.todo/.failing dodge** ✓ — an AC
  linked only to a `test.skip`/`.todo`/`.failing` block with an intact assertion call no longer
  counts as qualifying; `findTestSpans` flags skip/todo/failing openers as non-asserting
  regardless of assertion-token presence, and a new distinct refusal message ("only linked test
  is skipped") separates this case from "no linked test" and "mentioned but not asserting."
- **Phase 170 — Refused settle persists gate provenance + SUMMARY** ✓ — added a `refused`
  `GateProvenance` status + `reason` field (additive, back-compat with pre-existing ran/skipped
  records), threaded the refusal reason verbatim through all 9 settle-dispatched gate impls, and
  a refused settle now persists `SUMMARY.json`/`.md` with the gates array populated through the
  refusing entry and zero `loopPosition`/`activeDraft` mutation.
- **Phase 171 — Installer destructive-recovery: preserve third-party settings on parse failure**
  ✓ — fixes the real deja-hooks-wiped incident (31f1351 / PR #170): `installHooks()` now
  distinguishes `ENOENT` (still starts fresh) from malformed JSON (now refuses the install
  instead of resetting to `{}`), and every successful write goes through a timestamped backup +
  atomic temp-file rename.
- **Phase 173 — Optimistic concurrency for cadence state writes** ✓ — added a `revision` field
  to `CadenceState` (default 0, backward-compatible) and an optimistic-concurrency check in
  `SimpleStateBackend.commit()` — the single write choke point every writer (CLI, hooks, MCP)
  shares — refusing a stale commit with a new `StateConflictError` naming both revisions, while a
  single command's own sequential commits on one in-memory object never self-conflict. Lock
  files/PID tracking were explicitly rejected during spec review in favor of pure in-process
  comparison.
- **Phase 174 — Post-settle retro artifact + GitHub issue offer** ✓ (rec-20260712-001) — every
  successful settle now synthesizes a friction digest (gate bypasses, non-DONE tasks,
  code-review/security-audit/boundary-scan findings) from data already in SUMMARY, writes it as
  `<draftId>-RETRO.json`/`.md`, and — only for a friction-having digest on an interactive run —
  offers to file a GitHub issue via `gh`; fully config-toggleable and non-fatal on any failure.
  Cross-phase retro rollup and Praxis-scoring feedback (rec-20260712-002/003) explicitly deferred.
- **Phase 175 — README leads with the test-gutting demo** ✓ (no phase directory — see numbering
  ledger) — repositioned README's hero section to lead with the test-gutting demo (docs/DEMO.md's
  "Your CI is green. Cadence still said no." framing) ahead of the existing $100/3 billsplit
  demo, which was kept as a secondary example rather than deleted.

*(Phase 172 was never used — see the numbering ledger.)*

- **Phase 176 — Audit trail for settle gate throws** ✓ (rec-20260712-007) — `runSettleGates` now
  catches any exception thrown by a gate impl (previously only `security-audit` self-normalized
  its own throws) and converts it into a `refuse` `GateResult`, routing it through phase 170's
  refusal path so a raw throw also produces an audited SUMMARY instead of escaping uncaught to
  `settle.ts`'s outer catch with no record at all.
- **Phase 177 — README embeds the animated test-gutting demo SVG** ✓ — restored README's
  test-gutting-demo hero (accidentally reverted to the old billsplit-only version when PR #189
  merged a stale branch over phase 175's PR #188), this time replacing the static Beat-3
  transcript with a looping `gutting.svg` terminal recording of all 4 DEMO.md beats, and
  committed the new recording assets (`gutting.svg`, `gutting.cast`, `record-demo.sh`).

- **Scope guards (as built).** *In:* doc/portfolio polish, Codex onboarding, handoff/resume
  freshness + completion gates, verifier-trustworthiness (broader key discovery + activation
  smoke test + committed provider config), the host-cli verifier provider, language-aware
  coverage defaults plus the full multi-language coverage engine (python/go/rust/php), closing
  the `.skip` dodge, refused-settle and gate-throw SUMMARY persistence, installer parse-failure
  recovery, optimistic-concurrency state writes, the post-settle retro artifact, and the
  test-gutting demo becoming the README's flagship example. *Out:* OS keychain key discovery and
  `local`-provider activation smoke-testing (phase 164); per-gate-run batching, quota-transparency
  messaging, and the MCP-driven inversion alternative for the host-cli provider (phase 165); new
  per-language assertion-span parsing beyond the four shipped profiles (phase 166); a
  `--collect-all` "keep running all gates after a refusal" diagnostic mode (phase 170); an
  explicit opt-in `install --repair` auto-fix path (phase 171); cross-phase retro rollup and
  Praxis-scoring feedback from retro friction (phase 174).

## v1.45.0 – v1.46.0 — Verifier/security hardening + onboarding ergonomics — ✓ SHIPPED 2026-07-15 → 07-17

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/178–191`. None of
these tags has a dedicated release phase, so the phase→version attribution below is
**date-derived** (settle date vs tag date) and is approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.45.0 | 2026-07-15 | 178–185 |
| v1.46.0 | 2026-07-17 | 186–191 |

This arc's first half hardens the parts of CADENCE that talk to external processes or persist
sensitive data: the headless host-CLI verifier gets a quota-transparency notice, a
self-invocation guard, and a spawn timeout (178); a shared `redactSecrets` utility closes two
verbatim-secret leak vectors — `Evidence.summary` and `security-audit` `Finding.message`
(including a second stderr-logging leak the T3 implementer caught mid-task) — and restricts
intelligence-ledger JSON files to `0o600` (180); MCP's two approval-bypass tools
(`cadence_draft_approve`/`cadence_spec_approve`) gain a caller-issued trust envelope bound to
origin, a structural tool-def hash, a capability class, and expiry, closing the "the tool call
IS the approval" gap with no revoke/expiry logic (181, complex tier); a `security-audit`-scoped
`AbortSignal`/`traceId` threads through `host-cli-client.ts`, the `Verifier` interface, and
`SecurityAuditVerifier`, wired end-to-end for one real gate to prove it's connected, not orphaned
(184); and CI gains CodeQL, gitleaks secret scanning, an npm-audit-exceptions policy, and
SBOM/license-inventory generation, all on push/PR/weekly cron (182). Alongside the security
theme, 179 adds `cadence milestone status` (read-only worktree fan-in reconciliation), 183
extends the generated-docs drift-check discipline to per-command flags/config schema
keys/exit-code taxonomy, and 185 makes the pre-release tarball smoke test exercise the real
DRAFT→BUILD→SETTLE loop instead of just `--help`. All eight phases settled; published packages
bumped to `1.45.0` in lockstep. The second half is a smaller, ops/DX-focused batch: a read-only
`cadence retro` cross-phase friction rollup (186); a fix so `--allow-auto-complex` soft-cap
overrides actually land in `SUMMARY.json`'s `gateBypasses` instead of being stderr-only (187); a
new `init --full` mega-flag and a `cadence onboard` command for the 2nd-Nth teammate cloning an
already-`.cadence/`-initialized repo (188, 189); `doctor --fix` auto-remediation for the
handoff-retention check, reusing the existing pruning primitives (190); and host-cli builders
wired for the 5 verifier families phase 165 left unwired — spec-review, plan-review, code-review,
security-audit, and deep-verify — closing a real-world gap where a downstream project's
`host-cli`-configured spec-review gate was silently rubber-stamping via mock fallback (191).
Published packages bumped to `1.46.0` in lockstep. **No new DESIGN.md D-number** resulted from
either version.

- **Phase 178 — headless-verifier guardrails** ✓ (rec-20260710-006) — `host-cli-client.ts` gets a
  once-per-process quota-transparency stderr notice, a self-invocation refusal (detects running
  inside the same host-CLI family via its session env var, falls back to mock through the
  existing `wrapWithFallback` path), and a configurable spawn timeout (`HostCliError({reason:
  'timeout'})`). As-built: the self-invocation env-var check also fires for ordinary Claude-Code
  subagent sessions (this repo's own standard workflow), so two more pre-existing test suites
  needed `env: {}` pinning to stay deterministic.
- **Phase 179 — `cadence milestone status`** ✓ — read-only fan-in command mapping a milestone's
  converted recommendations to their owning worktree (local/sibling, via phase 142's
  `gatherHandoffCandidates`) and that worktree's live loop position; unconverted recs and
  unmatched phases are reported as `not-yet-converted`/`no-worktree-found`, never dropped.
  Fan-out (automated worktree provisioning) stays explicitly out of scope.
- **Phase 180 — secret redaction for evidence + security-audit findings** ✓ — new
  `redactSecrets()` utility (AWS keys, GitHub tokens, bearer/basic auth headers, JWTs, PEM
  blocks, generic `key=`/`token=`/`password=`/`secret=` assignments) applied at
  `addRecommendation`'s evidence-summary write and the `security-audit` gate's `Finding.message`
  write; intelligence ledger JSON files now write `0o600` on POSIX. As-built: also closed a
  second leak the T3 implementer found — the gate's stderr critical-finding log was printing the
  raw unredacted message even after the SUMMARY write was fixed.
- **Phase 181 — MCP tool-trust envelope** ✓ — the 18 registered MCP tools get a `capabilityClass`
  (`READ_ONLY`/`LEDGER_WRITE`/`LOOP_WRITE`/`APPROVAL_BYPASS`/`SETTLE`); a structural
  `computeToolDefHash` fingerprints name+description+inputSchema; a file-backed
  `.cadence/mcp-trust.json` grant ledger plus `cadence mcp trust grant/revoke/list` CLI; the two
  `APPROVAL_BYPASS` tools now refuse without a valid, unexpired, def-hash-matching,
  version-matching grant, naming the failing check. `cadence_settle` (`SETTLE` class) is
  classified but deliberately left ungated this phase.
- **Phase 182 — CI security automation** ✓ (rec-20260712-013) — new `codeql.yml`
  (javascript-typescript, push/PR/weekly cron) and consolidated `security.yml` (gitleaks secret
  scan, npm-audit-exceptions policy against `docs/security/audit-exceptions.md`, CycloneDX
  SBOM + license inventory, all on push/PR/weekly cron). As-built: `pnpm audit` under the
  repo's pinned pnpm hits npm's retired legacy audit endpoint, so the audit cross-check needed a
  dedicated `scripts/check-audit-exceptions.mjs` running a pinned modern pnpm via corepack.
- **Phase 183 — generated-docs drift check** ✓ (rec-20260712-012) — extends the existing
  drift-guard discipline to per-command registered flags (`commands.md`), the config schema's
  top-level key set (`config.md`), and a new `docs/reference/exit-codes.md` cross-checked against
  every exit-code literal actually used in `packages/core/src`; all as vitest assertions under
  the existing `ci-success` test job, no new workflow needed.
- **Phase 184 — verifier AbortSignal/traceId plumbing** ✓ (rec-20260712-010) — optional
  `signal`/`traceId` threaded through `host-cli-client.ts` (new `HostCliError` reason
  `'aborted'`), the `Verifier` interface (`LocalVerifier` forwards to `fetch`, `MockVerifier`
  ignores), and `SecurityAuditVerifier`; the `security-audit` gate generates a per-run
  `crypto.randomUUID()` traceId and passes it through on its one real call site, proving the
  plumbing is genuinely connected for at least one gate. `PerTaskVerifier`/`CodeReviewVerifier`/
  `PlanReviewVerifier`/`SpecReviewVerifier` explicitly deferred to a future phase.
- **Phase 185 — smoke-test the packed npm tarball** ✓ — `scripts/publish-proof.mjs`'s
  post-install check now runs `cadence init` → `draft new` → `draft approve` → `build task
  --status=DONE` → `settle run --auto` (5 steps — the approve step wasn't anticipated when AC-1
  was drafted) against the verdaccio-installed CLI inside the clean temp project, not just
  `--help`; teardown stays unconditional on a mid-loop failure. Not wired into CI in this phase.
- **Phase 186 — cross-phase retro rollup** ✓ (rec-20260712-002) — read-only `cadence retro` scans
  every settled phase's `*-RETRO.json`, computing gate-bypass/rough-task-status/finding-category
  frequency counts with recurring-vs-one-off buckets so a 2+-phase pattern isn't buried under
  one-off noise; empty/missing/malformed-artifact cases handled per the repo's best-effort
  introspection convention. Feeding retro friction into Praxis scoring (rec-20260712-003) stays
  explicitly out of scope.
- **Phase 187 — `gateBypasses` records `--allow-auto-complex` overrides** ✓ — fixes
  `settle.ts`'s and `draft-approve.ts`'s soft-cap override checks being stderr-only and invisible
  to `SUMMARY.json`'s `gateBypasses`, contradicting CLAUDE.md's "every bypass is loud and
  recorded" claim; new `auto-complex-override` `AnomalyType` wired through settle's
  `gateBypassesFromAnomalies` and draft-approve's `anomaly-notify` notifier pathway.
- **Phase 188 — `cadence init --full`** ✓ — collapses `--wire-host`/`--demo`/`--activate` into
  one flag (`opts.wireHost ?? opts.full` per flag — an explicit flag still overrides `--full`'s
  default), degrades safely when preconditions (host workspace, `ANTHROPIC_API_KEY`) are absent,
  and prints a consolidated "what I did/skipped" summary alongside (not replacing) the existing
  per-feature messages. Bare `cadence init` behavior is byte-for-byte unchanged.
- **Phase 189 — `cadence onboard`** ✓ — one-command per-machine setup for a teammate cloning a
  repo with `.cadence/` already committed: installs host hooks via a newly-extracted shared
  `host-wire.ts` module (also used by `init --full`), reports project name/gate profile/
  provider-readiness without touching `config.json`/`state.json`, and refuses cleanly with no
  `.cadence/` present; `cadence init` now seeds a merge-idempotent `CONTRIBUTING.md` block
  pointing the next contributor at it.
- **Phase 190 — `doctor --fix` auto-remediates handoff retention** ✓ — a deliberately narrowed
  slice of rec-20260709-002: when `handoff.retain` is unset and the SESSION-doc archive exceeds
  the existing warn threshold, `--fix` now sets the default and prunes to budget via the
  existing `pruneHandoffDir`/`selectPrunable` primitives (never reimplemented), always retaining
  the current `lastHandoff` file. The other four manual-only checks (`worktree-phases`,
  `verification-readiness`, `recommendation-shipped-drift`, `coverage-mode-language-support`)
  stay manual — each needs a genuine judgment call doctor can't safely automate.
- **Phase 191 — host-cli builders for the last 5 verifier families** ✓ — wires a real
  `HostCli*Verifier` for spec-review, plan-review, code-review, security-audit, and deep-verify
  (`Verifier`), each mirroring the existing `HostCliPerTaskVerifier` pattern against its family's
  own prompt/schema; security-audit and deep-verify additionally thread `{signal, traceId}`
  through to `hostCliJSON`. Closes a real gap surfaced by a downstream project ("necro") whose
  `host-cli`-configured spec-review gate was silently mock-falling-back and rubber-stamping.

- **Scope guards (as built).** *In:* headless-verifier guardrails, milestone worktree
  reconciliation, secret redaction + ledger file permissions, the MCP trust envelope (minus
  `cadence_settle`), CI security automation, docs-drift checks, abort-signal plumbing for
  `security-audit`, a real-loop tarball smoke test, the retro rollup, the `gateBypasses` fix,
  `init --full` + `cadence onboard`, doctor's handoff-retention auto-fix, and host-cli builders
  for the remaining 5 verifier families. *Out:* MCP request batching (178); gating
  `cadence_settle` under the trust envelope (181); retro-friction-feeds-Praxis-scoring
  (rec-20260712-003, 186); abort-signal plumbing for `PerTaskVerifier`/`CodeReviewVerifier`/
  `PlanReviewVerifier`/`SpecReviewVerifier` (184); wiring `publish-proof.mjs` into CI (185); the
  other four manual-only doctor checks (190); adding `{signal, traceId}` to the four verifier
  interfaces phase 184 didn't touch (191).

## v1.47.0 – v1.48.0 — Dispatch-safety hardening, worktree-safe state tracking, and intelligence-ledger fixes — ✓ SHIPPED 2026-07-18 → 07-19

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/192–200`. Phase→version
boundaries are **evidenced**, not date-derived — the two release commits (`1923f6bb` for
v1.47.0, `0bec56bb` for v1.48.0) each enumerate their exact bundled phase list in the commit
body. That evidence puts the split at 194/195, not 195/196 as a pure settle-date-vs-tag-date
comparison would suggest (phase 195 settled 2026-07-18T22:50Z, before the v1.47.0 tag's commit
time of 16:12Z-05:00 on the same calendar day but after the tag's UTC cut — the release commit
is the disambiguating source of truth here). v1.48.0's release also bundled phase 201, one phase
past this arc's boundary; it is out of scope for this fragment.

| tag | tagged | phases attributed (evidenced via release-commit body) |
|---|---|---|
| v1.47.0 | 2026-07-18 | 192–194 |
| v1.48.0 | 2026-07-19 | 195–200 (of the release's 195–201; 201 is outside this arc) |

The arc opens with a real incident: on 2026-07-18, a dispatched fork agent in the deja repo
self-recorded its own `cadence build`/`settle` outcome and committed directly to `main` four
times, unsupervised, before any orchestrator review (rec-20260718-001). Phases 192–193 are the
direct fix — a mandatory prohibition block in every rendered dispatch packet forbidding an agent
from self-recording status, plus a `recommendIsolation` heuristic (rec-20260718-002) that
surfaces `'worktree'|'none'` per task in `dispatch plan`'s output so isolation stops being pure
human/skill convention. Phase 194 closes a live StateConflictError bug (issue #234): telemetry-only
counters (`session.subagentSpawns`) were going through the same revision-guarded
`SimpleStateBackend.commit()` as structural writes, so a long-running verifier gate could get
invalidated by an unrelated `SubagentStop` telemetry bump; `bumpSessionCounter` gives telemetry a
write path exempt from the optimistic-concurrency compare-and-swap while structural state keeps
its existing guard unchanged. Phase 195 adds the `task-verify-required` settle gate (issue #206,
rec-20260712-001) — settle no longer writes a bare `T1: DONE` into SUMMARY.md when a task's
`- verify:` line was empty; gate count goes 13→14. Phase 196 is the arc's keystone: it fixes
issue #177 (cross-worktree `.cadence/state.json`/`STATE.md` merge conflicts) by gitignoring the
four CADENCE-owned ephemeral paths by default, adding a `doctor --fix` migration, preserving the
audit-trail value of a tracked `state.json` via a new `stateAtSettle` SUMMARY snapshot, adding
conflict-marker diagnosis + a `--resolve-state-conflict` repair flag, and self-migrating this
repo's own tracked state. Phase 197 is 196's necessary fallout: making `state.json` per-worktree
silently broke `cadence onboard`'s bootstrap path for a fresh worktree or clone, dead-ending every
state-reading command in `NotInitializedError`; `onboard` now bootstraps a fresh IDLE
`state.json`, deriving the project name from `PROJECT.md`'s header rather than `package.json`
(which disagrees with it in this very repo). Phase 198 closes a CodeQL ReDoS finding (issue #249)
by length-capping `--filter-regex` before compilation in `assumption`/`decision`/`recommendation`.
Phases 199–200 round out the intelligence-ledger CLI: `recommendation evidence add` (issue-free,
a genuine gap — the only prior path to attach evidence to an existing recommendation was a manual
lockstep hand-edit of two files), and a fix for `nextRecommendationId` colliding with archived IDs
once every same-day recommendation had been archived (issue #248). All nine phases settled;
v1.47.0 and v1.48.0 both landed as `@manehorizons/cadence-core` minor bumps with the other three
published packages patch-cascaded to match (a known, manual, recurring lockstep step per the
v1.48.0 release commit — changesets' `fixed`/`linked` config is intentionally left empty). **No
new DESIGN.md D-number** (D12 remains the latest entry; this arc's work is additive to the
existing state-backend, gate-matrix, and dispatch-packet models).

- **Phase 192 — dispatch-packet action-class prohibition boilerplate** ✓ (rec-20260718-001) —
  mandatory prohibition block added to `renderPacket`'s output forbidding a dispatched agent
  from self-recording its own `cadence build task --status=...` outcome; instructs it to stop
  and report to the orchestrator instead. `docs/reference/commands.md`'s dispatch-plan Behavior
  paragraph updated to match.
- **Phase 193 — dispatch-plan worktree-isolation recommendation** ✓ (rec-20260718-002) — pure
  `recommendIsolation(task)` heuristic (`'worktree'` when a task declares `files:`, `'none'`
  otherwise) threaded into `renderPacket`'s text and into `dispatch plan --json`'s
  `DispatchTaskPlan.recommendedIsolation` field.
- **Phase 194 — telemetry-only session counters exempted from the revision guard** ✓ — new
  `StateBackend.bumpSessionCounter` write path for `session.subagentSpawns` that bypasses
  optimistic-concurrency compare-and-swap, fixing a deterministic `StateConflictError` (issue
  #234) when a host-cli verifier gate overlapped a concurrent telemetry-only commit; structural
  state's revision guard is unchanged (confirmed by a new structural-conflict regression test).
- **Phase 195 — `task-verify-required` settle gate** ✓ (rec-20260712-001) — settle now refuses
  to finalize a task as DONE when its DRAFT `- verify:` field is empty, closing issue #206;
  registered in `standard`+`complex` tiers across all profiles; gate matrix count 13→14.
- **Phase 196 — worktree-safe state tracking** ✓ — `state.json`, `STATE.md`, `mcp-trust.json`,
  and `intelligence/context/` gitignored by default (issue #177) with a `doctor --fix` migration;
  new `stateAtSettle` SUMMARY snapshot preserves the audit-trail value a tracked `state.json` used
  to carry incidentally; conflict-marker diagnosis plus a `--resolve-state-conflict` repair flag
  added; every non-conflict-repairing catch site funnels through a shared `formatCommandError`
  pointer to the fix; this repo's own tracked `.cadence/` state self-migrated in the same phase.
- **Phase 197 — `cadence onboard` bootstraps missing `state.json`** ✓ — closes the dead-end 196
  left for a fresh worktree or a fresh clone of a repo with `.cadence/` already committed;
  `onboard` now creates a fresh IDLE `state.json`, deriving the project name from `PROJECT.md`'s
  header (not `package.json`, which disagrees with it here); `doctor`'s missing-state-json
  remediation text corrected to point at the real fix.
- **Phase 198 — `--filter-regex` length bound (ReDoS guard)** ✓ — closes issue #249 (CodeQL):
  `assumption.ts`/`decision.ts`/`recommendation.ts` now reject oversized `--filter-regex`
  patterns before compiling them with `new RegExp(...)`; guard duplicated per-file matching the
  existing `parseRegexFlags` precedent, no new shared helper or runtime dependency.
- **Phase 199 — `cadence recommendation evidence add` CLI writer** ✓ — new
  `addEvidenceToRecommendation` store function atomically appends an evidence entry and links its
  id into the target recommendation's `evidenceIds`, closing the only remaining path that
  required a manual, easy-to-desync hand-edit of `evidence.json`/`recommendations.json` together.
- **Phase 200 — recommendation-ID collision fix (archived IDs)** ✓ — `nextRecommendationId` now
  scans `ledger.archived` as well as `ledger.recommendations` when computing the next same-day
  sequence number, closing issue #248 (a day where every recommendation had been archived reset
  the counter to `001` and collided with the first ID issued that day); the other three ledger
  types' next-ID functions are unaffected by design.

- **Scope guards (as built).** *In:* dispatch-packet self-record prohibition, the isolation
  recommendation heuristic, the telemetry revision-guard exemption, the verify-evidence settle
  gate, worktree-safe state tracking end-to-end (gitignore + migration + `stateAtSettle` +
  conflict repair), the onboard bootstrap fallout fix, the ReDoS length guard, and both
  intelligence-ledger CLI/store fixes. *Out (phase 192):* worktree-default isolation itself and
  an `isolation` schema field — explicitly deferred to rec-20260718-002 (phase 193). *Out (phase
  198):* a catastrophic-backtracking heuristic or a shared validator module — a fixed length cap
  duplicated per-file was the chosen scope.

## v1.49.0 – v1.50.0 — Praxis lifecycle UX + consumer-repo CI verification — ✓ SHIPPED 2026-07-20 → 07-22

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/201–211`. Neither tag has a dedicated release phase, so the phase→version attribution below is **date-derived** (settle date vs tag date) and is approximate at the boundaries.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.49.0 | 2026-07-20 | 201–203 |
| v1.50.0 | 2026-07-22 | 204–211 |

v1.49.0 closed out three long-standing gaps in the Praxis intelligence layer's own lifecycle tooling: a milestone pre-mortem had no CLI path for an operator to add judgment calls the deterministic heuristics can't derive (201), a deferred milestone had no way back to `proposed` short of hand-editing `milestones.json` (203), and reviewers had no deterministic way to see gate/settle results without opening raw `SUMMARY.json` (202, the first half of the "team rollout kit" rec — the CI-gate-generator half was explicitly deferred to a later phase). v1.50.0 is the larger of the two: its keystone is 204's `cadence verify phase` + `cadence init --ci` — phase-scoped, state-independent re-derivation of whether a settled phase's AC coverage still holds, plus a GitHub Actions scaffold that calls it — which is exactly the CI-gate half 202 deferred. Alongside it: an opt-in UI-SPEC gate between SPEC and DRAFT for UI-heavy phases (205), a `cadence next` command that surfaces `nextAction()`'s ranked legal moves at any loop position with a versioned `--json` contract (206), a sweep making every intelligence-layer empty-result/refusal message name its precondition, nearest candidates, and unblocking command (207, which also picks up the empty-state-footer integration 206 explicitly deferred), a `cadence doctor` check plus CLAUDE.md/skill guidance against concurrent-session collisions on the same phase/draft (208 — this is the origin of the "Zombie Session" named failure mode), and a three-phase split closing out the "Claude Code login ≠ `ANTHROPIC_API_KEY`" confusion across the runtime warning (209), the docs (210), and `doctor`/`activate`'s CLAUDECODE-aware messaging (211). **No new DESIGN.md D-number** in either tag — all eleven phases are additive to the existing gate/CLI/doc surfaces (the UI-SPEC gate is documented as a §4 gate-matrix delta, not a new locked decision).

- **Phase 201 — milestone pre-mortem CLI writer for operator-authored fields** ✓ (rec-20260714-001) — `--add-out-of-scope`/`--add-likely-failure-mode`/`--add-hidden-dependency` repeatable flags on `cadence milestone premortem <id>`; operator-added `likelyFailureModes`/`hiddenDependencies` entries now survive a later deterministic refresh the same way `outOfScope` already did, via a marker-and-filter convention in `deepenPreMortem`.
- **Phase 202 — team rollout kit** ✓ — `cadence summary render <phase> <num>` prints a deterministic human-readable rendering of a settled phase's gate/AC outcomes for pasting into PR review, refusing loudly on missing/malformed `SUMMARY.json`; paired with `docs/team-rollout.md` covering shared team conventions without replacing existing CI or human review.
- **Phase 203 — milestone reopen: deferred → proposed transition** ✓ — `cadence milestone reopen <id>` adds the missing `applyTransition()` path out of `deferred`, guarded against `recommendationId` collision with any live survivor milestone, so a stuck milestone's claimed recs re-enter `clusterMilestones()`'s re-clustering pool instead of staying permanently excluded.
- **Phase 204 — `cadence init --ci`: CI-gate re-verification for consumer repos** ✓ (rec-20260709-003) — `cadence verify phase` phase-scopes coverage re-derivation to a settled phase's own DRAFT task files against the current working tree (no active loop state required, no cross-phase AC-token collision), with `--changed --base` discovery and a test-command re-run reported as a line distinct from coverage drift; `cadence init --ci` scaffolds `.github/workflows/cadence-verify.yml` with a real install+test command and prints (never executes) the `gh api` branch-protection recipe.
- **Phase 205 — UI-SPEC gate (`spec new --ui` / `ui-spec-review`)** ✓ (rec-20260711-004) — an opt-in `<id>-UI-SPEC.md` sibling to SPEC with per-component Layout/Tokens/Precedent-Reference sections, gated by a convergent `ui-spec-review` reusing the `nextConvergence` primitive; an APPROVED UI-SPEC seeds a `## UI Contract` section into the scaffolded DRAFT.
- **Phase 206 — `cadence next`: state-derived legal next moves** ✓ (rec-20260721-002) — extends the engine's existing `nextAction()` (used by `quickstart`/`progress`) with ranked `legalMoves[]` rather than reimplementing it; `cadence next --json` exposes a versioned `schemaVersion: 1` contract; 15th slash command registered.
- **Phase 207 — empty states and refusals name the precondition, nearest candidates, and unblocking command** ✓ (rec-20260721-001) — extracts `next.ts`'s ranked-candidate logic into a shared `intelligence/nearest-candidate.ts` and threads it through `milestone propose`, `recommend`, recommendation not-found/refusal messages, and the retro rollup's zero-phases case; documents the four-part invariant in `docs/concepts.md` as the bar for future intelligence-layer commands.
- **Phase 208 — concurrent-session collision safety** ✓ (rec-20260722-001) — a `phase-freshness` `cadence doctor` check warns when the active phase's `PROGRESS.json` shows task activity within a 10-minute threshold (possible live concurrent session); the remaining behavioral guidance (confirm-dead-before-resume, resume-in-place, worktree isolation from task 1, immediate pre-op `git status`) is folded into `CLAUDE.md` and the `phase-build`/`pr-land` skills.
- **Phase 209 — Claude-Code-vs-`ANTHROPIC_API_KEY` distinction in the mock-fallback warning** ✓ (rec-20260723-001) — the `anthropic`-provider mock-fallback warning (`verifier-factory.ts`) and `cadence config explain`'s `provider-no-key` warning both now state that a Claude Code login doesn't satisfy the provider's separately-billed API key, while preserving the exact `ANTHROPIC_API_KEY is unset` substring five sibling tests depend on.
- **Phase 210 — docs callout: anthropic provider auth is separate from Claude Code's own login** ✓ (rec-20260723-002) — a callout in `docs/providers.md`'s `anthropic` section, modeled on the existing `host-cli` quota-transparency notice, stating the same login/key distinction before the `ANTHROPIC_API_KEY` setup snippet.
- **Phase 211 — CLAUDECODE-aware messaging for anthropic provider + host-cli suggestion** ✓ (rec-20260723-003) — when `deep-verify`'s provider is `anthropic`, the key is missing, and `CLAUDECODE=1`, `cadence doctor`'s verification-readiness check and `cadence activate`'s key-missing message (`renderText`/`renderJson`, with a `claudeCodeHostCliSuggested` JSON field) proactively suggest `cadence activate --provider host-cli`, via a shared `isClaudeCodeSession(env)` helper — byte-identical to today outside that specific case.

- **Scope guards (as built).** *In:* the full set above. *Out:* 202 explicitly deferred `cadence init --ci`/CI-gate-workflow scaffolding (picked up whole by 204); 206 explicitly deferred wiring its ranked-moves output into an empty-state footer (picked up by 207, which only exposes the computation for a later phase to consume, not the footer itself); 208 deliberately left the freshness threshold hardcoded (no config knob) and did not wire the check into `cadence resume` (stays read-only/doc-scoped per D10).


## v1.51.0 – v1.51.1 — Evidence-floor + trust-envelope gates, Praxis ledger unification — ✓ SHIPPED 2026-07-24 → 07-25

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/212–221`; those artifacts are the record and were not modified. Phase→version boundaries **evidenced** via the release commits (`d7dedf12` tags v1.51.0 at phase-218's predecessor state, `f835470d` tags v1.51.1) cross-checked against `CHANGELOG.md`'s own `[1.51.0]`/`[1.51.1]` sections, which name every phase in this arc explicitly.*

| tag | tagged | phases attributed (date-derived) |
|---|---|---|
| v1.51.0 | 2026-07-24 | 212–218 |
| v1.51.1 | 2026-07-25 | 219–221 |

This arc closes enforcement gaps at both ends of the loop CADENCE itself runs on. v1.51.0 tightens what "settled" is allowed to mean: `gates.evidenceFloor` (214) refuses a settle when an AC's PASS rests on evidence below a configured floor on the `ai-verified`>`executed`>`assertion`>`mention`>`unverified` ladder — closing the enforcement gap the Phase 140 ladder left as visibility-only — while phase 216 closes the matching MCP-surface gap by wrapping `cadence_settle` in the same `gatedRun` trust envelope already proven on the two `APPROVAL_BYPASS` tools. Around that keystone pair, 212 makes retro friction (phase 174/186's artifacts) feed back into Praxis scoring as a transparent `frictionPts` term, 213 turns on real per-package coverage thresholds in CI, 217 gates `CHANGELOG.md` currency the same way `CLAUDE.md`'s version line is already gated (closing the record-integrity gap that let the changelog silently stall at `1.6.0` for 44 versions), and 215 hardens the audit protocol itself — a new "The Unlogged Audit Finding" entry in `CLAUDE.md`, `dec-20260724-001`'s response to the v1.47.0 audit's P0 that never reached the ledger. v1.51.1 turns the release process's own rough edges and the Praxis ledgers' duplication into fixes: 218 gives post-publish npm verification a patient 10-attempt budget after the v1.51.0 Release workflow itself hit a CDN-propagation false-red, 219 closes an id-minting collision hole in `nextRecommendationId`, and 220 — the arc's largest phase — replaces all five subject ledgers' hand-rolled read/write/id-mint logic with one shared module, generalizing 219's safeguard to all four minting subjects and bringing milestones to parity in `audit`/`reconcile`/`stats`. 221 closes out three confirmed CLI/MCP parity gaps, including relocating `next`/`verify`/`explain` into `services/` so MCP can reach them. All published packages bumped `1.50.0 → 1.51.0 → 1.51.1` in lockstep across both tags. **No new DESIGN.md D-number** in this arc (both gates and the ledger unification are additive to existing models).

- **Phase 212 — Retro friction feeds back into Praxis scoring** ✓ (rec-20260712-003) — `cadence retro feedback` matches recurring cross-phase friction (bypass gates, rough task statuses, finding categories from `computeRetroRollup`'s recurring bucket) against recommendations by `affectedAreas`/`affectedFiles` overlap, writes idempotent `evidence.json` entries, and `scoreRecommendation` gains a new, capped, transparent `frictionPts` term.
- **Phase 213 — Coverage thresholds enforced in CI** ✓ (rec-20260712-014) — `vitest.shared.ts` gained real per-package `coverage.thresholds` (provider `v8`, `include: src/**`) derived from measured coverage with headroom; the dead root-only `vitest.config.ts` coverage block was removed; the gate was proven to actually fail on an injected regression before being confirmed clean.
- **Phase 214 — `gates.evidenceFloor`** ✓ (rec-20260724-001) — new settle gate refuses when any AC's PASS evidence ranks below a configured floor; preset defaults `solo`→`assertion`, `team`/`production`→`executed`; an `ai-verified`-under-mock-provider refusal names the structural reason instead of a generic message; a required-reason per-AC bypass records into `SUMMARY.gateBypasses`.
- **Phase 215 — P0 escape retro: ledger-diff step in CLAUDE.md** ✓ (rec-20260724-002, `dec-20260724-001`) — "The Unlogged Audit Finding" failure-mode entry added to CLAUDE.md's Verification-honesty section, requiring an audit session to check every critical/P0 finding against `recommendations.json` before closing; backed by a doc-content test asserting the entry's key phrases.
- **Phase 216 — Close the trust envelope for `cadence_settle`** ✓ (rec-20260724-005) — `cadence_settle`'s MCP `run()` wrapped in the existing `gatedRun` trust-envelope check (same four checks already applied to the two `APPROVAL_BYPASS` tools); `enforceApprovalBypassGrant` renamed `enforceGatedToolGrant` since it now gates three tools, not two.
- **Phase 217 — CHANGELOG.md currency gate** ✓ (rec-20260724-003) — extends the existing `check-doc-sync.sh` (unmodified) to also require `CHANGELOG.md`'s newest `## [x.y.z]` heading match a version bump, at pre-commit and pre-push, mirroring the `CLAUDE.md` check exactly.
- **Phase 218 — Post-publish npm verification retry budget** ✓ (rec-20260725-001) — `release-integrity.mjs`'s `verifyNpmPackages` gets a distinctly more patient `POST_PUBLISH_VERIFY_ATTEMPTS=10` budget for the post-publish call only; `verifyNpmPublished`'s pre-publish fast-fail is untouched; fixes a real false-red on the v1.51.0 Release workflow run (30136637570) caused by npm CDN propagation lag.
- **Phase 219 — Recommendation id-minting cross-checks evidence.json** ✓ (rec-20260724-013) — `nextRecommendationId` now takes the max across `recommendations.json` AND `evidence.json`'s referenced `recommendationId`s for the date prefix, so a dangling evidence row can no longer collide with a freshly minted id; `cadence doctor` gains an orphaned-evidence check.
- **Phase 220 — Deepen the Praxis ledger into one module** ✓ (rec-20260725-002) — all five subject ledgers (recommendations/evidence/assumptions/decisions/milestones) now share one generic read/write/id-mint core (`store/ledger.ts`) with existing per-subject functions kept as thin wrappers; phase 219's cross-ledger id-collision safeguard generalizes to all four minting subjects; milestones reach parity in `intelligence audit`/`reconcile`/`stats` (new `orphan-milestone` finding kind) and gains the missing `{ mode: 0o600 }` write; a shared CLI list/filter pipeline replaces three independently maintained copies across `recommendation`/`decision`/`assumption` commands.
- **Phase 221 — MCP/CLI parity** ✓ (rec-20260725-003) — `cadence_recommendation_promote` now threads a `ref` argument into `shippedRef` (matching the CLI's `--ref`) and rejects it on non-shipped promotions; the duplicated "newly-proposed milestone" predicate collapses into one exported `hasNewlyProposedMilestone`; `next`/`verify`/`explain` relocate from `cli/commands/` into `services/` and get registered as MCP tools — tool count 18→22.


## Unreleased — dogfooding-driven hardening: adapter dedup, attestation, doctor coverage, convergent-review consolidation — phases 222–230 (settled, not yet published)

*Backfilled 2026-07-27 from the settled artifacts under `.cadence/phases/222–230`; those
artifacts are the record and were not modified. All 9 phases are confirmed on `main` via
`git log` (commits `1f70e66b`…`65bcd73d`) but sit **after** the `v1.51.1` tag — `npm view
@manehorizons/cadence-core version` still reports `1.51.1`. This work has not shipped in any
release yet; treat every bullet below as landed-but-unpublished, not as a future plan.*

This arc is a grab-bag of dogfooding-driven fixes and one deliberate consolidation push, mostly
sourced from friction the repo's own recent phases surfaced. Phase 222 is the biggest single
piece of mechanical work: it extracts the hook-routing/slash-command/install-merge/locate-self
logic that `host-claude-code` and `host-codex` had been duplicating into a new
`@manehorizons/cadence-host-toolkit` package, while deliberately keeping each adapter's payload-
extraction logic (`mapEvent`/`extractPayload`/`routeHookEvent`) local where the two hosts
genuinely differ — and along the way restores a previously-dropped `cadence-dispatch` dialogue
body that had silently regressed when Codex's command catalog diverged from the shared one.
Three phases close verification-honesty gaps directly: 223 gives `SUMMARY.json` a settle-time
sha256 content hash plus a `cadence summary verify` command so a hand-edited settled artifact is
now detectable (scope is detection only — signing is explicitly deferred behind
`rec-20260726-001`, parked on a threat-model rec per `dec-20260726-001`); 224 adds a `cadence
doctor` check, `ledger-remote-collision`, that fetches the tracked upstream and diffs new-
since-merge-base ledger ids on both sides to catch the exact cross-session `mintId` collision
class that had bitten a real session (see the memory `cadence-rec-id-collision-on-rebase`) —
detection only, no central id-issuing service, matching the repo's offline/zero-runtime-
dependency stance; and 226 closes three doc/provenance drifts around `gates.sealed` (docs
undercounted which gates consult it, two bypass-table rows were missing, and
`build-test-must-pass`/`boundary-scan` weren't recording skip-reason provenance the way
`test-coverage` does) with a doc-content test asserting the sealed-gate doc list is a superset
of every gate file that actually imports `isGateSealed`. Phase 225 is the arc's other big
mechanical piece: `nextConvergence()`'s surrounding read-sidecar → verify → classify → push-
history → write-sidecar → branch sequence, previously copy-pasted across `plan-review.ts`,
`code-review.ts`, and `spec-approve.ts` (twice), is now a single `runConvergentReview` primitive
all four call sites delegate to — a behavior-preserving refactor verified byte-identical against
16 characterization tests pinned before the extraction began. The remaining phases are point
fixes: 227 closes a dead-end hit live during phase 222 itself (a fresh `EnterWorktree` worktree
has `.cadence/` but no gitignored `state.json`, and `cadence init`'s refusal used to send the
user nowhere useful — both dead-ends now point at `cadence onboard`); 228 mechanically splits
the ~555-line `settleService` into 10 named, behavior-preserving step functions (precondition/
load, phase-collision backstop, gate-set resolution, `SettleContext` construction, evidence-
floor gate, state-commit/retro-offer, etc.) with zero test-file edits as the correctness proof;
229 adds a doc-content test guarding README's mermaid architecture diagram against drifting from
the real `VerifierProvider`/entry-surface set; and 230 fixes the built-in Python coverage
profile's opener regex, which previously produced zero coverage for an entire file when a test
function carried a `-> None:`-style return-type annotation. **No new DESIGN.md D-number** —
every phase here is additive/internal to existing models (host-adapter contract, gate/settle
pipeline, doctor check-set, convergence protocol).

- **Phase 222 — shared host-adapter toolkit** ✓ — new `@manehorizons/cadence-host-toolkit`
  package carries `routeHookEvent`, the slash-command catalog, `install.ts`'s managed-marker
  merge logic, and `locate-self.ts`, consumed by both `host-claude-code` and `host-codex`; each
  adapter's genuinely-divergent payload-extraction logic stays local. Restores a dropped
  `cadence-dispatch` dialogue body. Also adds `HostCapabilities.agentIdentification` so a host
  that can't confirm `agentId` (Codex, undocumented hook payload shape) is noticed loudly
  instead of silently, and wires `host-codex`'s CLI to actually populate it end-to-end.
- **Phase 223 — settle-time SUMMARY content hash + `cadence summary verify`** ✓
  (rec-20260724-006) — `computeSummaryContentHash` (canonical deep-key-sort + sha256) wired into
  `settle.ts` before every SUMMARY write, rendered into `SUMMARY.md`; new `cadence summary verify
  <phase> <num>` subcommand reports MATCH/MISMATCH/NO_HASH. Detection only — no signing, deferred
  to rec-20260726-001 per dec-20260726-001.
- **Phase 224 — `cadence doctor` ledger-remote-collision check** ✓ (rec-20260726-003) — fetches
  the tracked upstream (reusing `checkRemoteFreshness`), diffs local's and origin's new-since-
  merge-base recommendation/evidence/decision/assumption ids, warns on overlap; degrades to `ok`
  (never `error`) on no-repo/no-upstream/failed-fetch/detached-HEAD/no-merge-base. `manual`
  fixKind — no auto-repair, matching `worktree-phases`.
- **Phase 225 — shared `runConvergentReview` primitive** ✓ (rec-20260725-008) — extracts the
  read-sidecar → verify → `nextConvergence` → push-history → write-sidecar → branch sequence out
  of `plan-review.ts`, `code-review.ts`, and both `spec-approve.ts` call sites into one function;
  16 characterization tests pinned pre-refactor prove byte-identical sidecar JSON and per-site
  branching (`code-review`'s OR-bypass + try/catch preserved).
- **Phase 226 — centralize gate bypass and seal policy documentation + provenance** ✓ — fixes
  `docs/reference/config.md` and `docs/concepts.md`'s bypass table to name all 3 `gates.sealed`-
  consulting gates (was 2) and add the missing `--allow-failing-build`/
  `--allow-boundary-scan-failure` rows; adds a bypass-flag naming-policy subsection with
  git-log-verified dates correcting a stale claim about `--allow-failing-build`'s history;
  `build-test-must-pass`/`boundary-scan` now record skip-reason provenance in `registry.ts` like
  `test-coverage` already did.
- **Phase 227 — point missing-state.json errors at `cadence onboard`** ✓ (rec-20260726-002) —
  `SimpleStateBackend.readState()` and `cadence init`'s refusal now distinguish "`.cadence/`
  never initialized" from "`.cadence/` exists but `state.json` is missing" (the fresh-worktree
  shape) and route the latter to `cadence onboard` instead of a dead-end `cadence init` retry.
  Message-routing only — `init` still refuses and exits non-zero; `onboard`'s bootstrap logic
  untouched.
- **Phase 228 — split `settleService` into named step functions** ✓ (rec-20260725-007) —
  mechanical extraction of the ~555-line function's ~9-10 concerns (precondition/load,
  phase-collision backstop, gate-set/banner/soft-cap, `SettleContext` construction via a new
  `buildSettleContext` factory, gate-loop refusal SUMMARY, AC-result derivation, anomaly/skill-
  audit, evidence-floor gate, summary/retro/promotion, state-commit/retro-offer) into named
  step functions within the same file; zero test-file edits, `SettleArgs`/`CommandResult`
  signature unchanged.
- **Phase 229 — README architecture-diagram doc-test** ✓ (rec-20260726-004) — new
  `readme-architecture-diagram.test.ts` guards README's mermaid diagram's named
  `VerifierProvider` values and entry-surface list against drifting from code truth.
- **Phase 230 — python coverage opener recognizes return-type annotations** ✓ — widened the
  OPENER regex to accept an optional `-> <return type>` group before the trailing colon on
  `def`/`async def` test functions, which previously produced zero coverage for the whole file;
  4 regression tests added (plain, async, class-method, richer-type). Audited `js-ts.ts` for the
  analogous gap and confirmed it doesn't apply (that opener matches the `it(`/`test(` call token,
  not the callback signature).


### Numbering ledger — phases 118–230 (backfilled 2026-07-27)

Six phase numbers in this range have no directory under `.cadence/phases/`. They are
recorded here so a future reader does not read the gap as missing data.

- **125, 126, 127, 128** — never used. No directory, no commit, no artifact. Numbers
  burned during parallel drafting (the phase-collision guard's contract is refuse +
  suggest `max(observed)+1`, so a collision costs a number). Nothing shipped under them.
- **172** — no trace anywhere: not on disk, not in `git log`. Same class as 125–128,
  with no corroborating incident.
- **175** — **real work, no artifact.** Commit `docs: README leads with the test-gutting
  demo (phase 175) (#188)` is on `main`, and phase 177's DRAFT names "phase 175's PR
  #188" as the stale-branch incident it reverted. The phase directory was lost with the
  stale branch. Phase 177 restored the outcome; see arc G.


## v1.52.0 (planned) — Assurance manifest: settle can tell mock from real — NEXT

Sourced from the Phase 0 assurance/kernel/criteria-anchored-review spec
(`docs/handoffs/cadence-phase0-assurance-kernel-review.md`) and 11 recommendations filed
2026-07-27 (`rec-20260727-001` through `-011`, scout `scout-20260727-kernel-review-phase0`).
Closes CADENCE's sole surviving P0: **settle cannot currently distinguish a `mock`-verified
review from a real one.** `CodeReviewResult` already carries `provider` and `model`
(`packages/core/src/verify/code-review.ts:30`), and `GateProvenanceZ`
(`packages/types/src/summary.ts:63`) records only `{gate, status, skipReason, reason}` — so
the identity of *who verified* is computed and then thrown away at persistence. A SUMMARY
that says `code-review: ran` is indistinguishable between a real Anthropic review and the
deterministic mock that flags `console.log`.

Slice 1 (phases 232–233) is **unconditionally valuable standalone** — it closes the P0 even
if slices 2–4 are abandoned, which the spec's own tripwires explicitly permit. Two prep
phases land first, unrelated to the assurance theme but staged here: Phase 231 (the
`roadmap-currency` doctor check) so this arc doesn't repeat the mistake it's part of fixing,
and Phase 238 (drop Node 20 support) — filed 2026-07-27 during the same session, ahead of
kernel work starting. Neither blocks the other; the operator picks build order.

### Phase 231 — `cadence doctor` check: roadmap-currency (rec-20260727-012)

> **As built (2026-08-07).** Shipped as **phase 259**, not phase 231 — by the time this
> phase's DRAFT was scaffolded, 259 was the next free phase number (231 had long since been
> taken by unrelated work). The file plan below is also stale: doctor checks turned out not
> to live under a `checks/` subdirectory with a separate `registry.ts` — every check is
> inline in `packages/core/src/doctor/run.ts`, one per exported function, each with its own
> test file under `packages/core/tests/doctor/`. Phase 259 followed that real architecture:
> `packages/core/src/doctor/run.ts` (`checkRoadmapCurrency`, `ROADMAP_DRIFT_WARN_THRESHOLD =
> 10`), `packages/core/tests/doctor/roadmap-currency.test.ts` (new), and the `docs/reference/
> commands.md` doc edit (AC-5) — all five ACs below shipped as specified, including the
> `min`-across-files semantics of AC-1, refined during BUILD to explicitly *exclude* (not
> zero-out) a reference file with no `Phase N` headings at all, so a repo that only maintains
> one of the two files doesn't warn forever. The `release-cut` skill step in the file list
> below was deliberately dropped — out of scope, undecided follow-up, not one of the five ACs.

**Objective.** Add a warning-only, non-blocking `cadence doctor` check comparing the
highest phase number under `.cadence/phases/` against the highest phase number referenced
in `ROADMAP.md`/`MILESTONES.md`; warn when drift exceeds a threshold. Deliberately
`fixId: null` — generating roadmap prose is exactly what must not be automated. Ships as its
own small phase, ahead of Phase 0's Slice 1, so the anti-recurrence mechanism is live before
new phase numbers start accumulating again.

**Files.**
- `packages/core/src/cli/commands/doctor/checks/roadmap-currency.ts` (new) —
  `checkRoadmapCurrency(root): Promise<DoctorCheck>`, `ROADMAP_DRIFT_WARN_THRESHOLD = 10`.
- `packages/core/src/cli/commands/doctor/registry.ts` (or wherever checks register) —
  wire the new check in.
- `packages/core/tests/cli/doctor-roadmap-currency.test.ts` (new).
- `docs/reference/commands.md` — `doctor` section, paired doc edit.
- `.cadence/skills/release-cut` (or equivalent) — add the roadmap-index-currency step
  adjacent to the existing doc-sync verification step.

**ACs.** (1) `cadence doctor` reports the drift between the highest on-disk phase number and
the highest referenced in ROADMAP.md/MILESTONES.md (using `min` across the two files, so
catching up one file doesn't mask the other). (2) Drift ≤ 10 → pass; drift > 10 → warning,
never a hard failure, `fixId: null`. (3) The check degrades to a silent pass when
`.cadence/phases/` is empty or ROADMAP.md is still the `init` stub — a fresh consumer repo
never sees this warning. (4) Best-effort: any read failure reports "not determinable" rather
than throwing, matching `checkPhaseFreshness`'s existing idiom. (5) Paired doc edit in
`docs/reference/commands.md`'s `doctor` section.

### Phase 238 — Drop Node 20 support; raise engine floor to Node >=22 (rec-20260727-013)

**Objective.** Retire the Node 20 CI leg and the `engines.node` floor across all five
published packages plus `host-toolkit`, landing before Phase 0's kernel/assurance work
begins. Unrelated to that arc's theme — grouped here only as pre-Phase-0 staging, same
role as Phase 231 — and may ship in its own release rather than bundled with the
assurance-manifest work depending on how release-cut timing falls.

**Files.**
- `.github/workflows/ci.yml` — matrix `node: [20, 22]` → `node: [22]` (6 test jobs → 3
  across ubuntu/macos/windows).
- `.github/workflows/security.yml` — the standalone `sbom` job's `node-version: 20` →
  `22` for consistency (unrelated to the test matrix; just a tool-runner pin).
- `package.json`, `packages/{core,types,host-claude-code,host-codex,host-toolkit}/package.json`
  — `engines.node` `">=20"` → `">=22"`.
- `packages/core/src/cli/node-guard.ts` — `checkNodeMajor`'s default `min = 20` → `22`.
- `packages/core/tests/cli/node-guard.test.ts` — update the ~4 assertions/descriptions
  pinned to the Node-20 floor.
- Root `package.json` — `@types/node` `^20.14.0` → `^22.x`.
- `.github/dependabot.yml` — reword the `@types/node` major-bump `ignore` rule + its
  comment, which currently ties the exemption to the Node-20 floor explicitly.
- `CLAUDE.md` (2 spots), `README.md`, `website/src/content/docs/start/install.md` — manual
  prose sweep of "Node 20 + 22" mentions. **Not doc-test-gated** — no test asserts the
  literal string "20" — so this is manual diligence, not an automated check.

**Boundaries.** Do NOT touch `CHANGELOG.md`, `.cadence/ROADMAP.md`/`MILESTONES.md`, or any
`.cadence/phases/**` DRAFT/SPEC/SUMMARY artifact that mentions Node 20 — those are frozen
historical records, not current-state docs.

**ACs.** (1) CI matrix runs only Node 22 across all three OSes; `ci-success` still passes.
(2) All six `engines.node` fields read `>=22`; a changeset is filed since this is a real
breaking change for consumers still on Node 20. (3) `checkNodeMajor` and its tests reflect
the new floor. (4) `dependabot.yml`'s `@types/node` ignore rule and comment match the new
floor's rationale. (5) The four named current-state docs no longer say "Node 20"; historical
docs/artifacts are untouched. (6) `pnpm turbo run lint typecheck test build` green.

### Phase 232 — Gate provenance carries verifier identity; SUMMARY schemaVersion 2 (rec-20260727-001)

**Objective.** Stop discarding verifier identity at persistence. Enrich `GateProvenanceZ`
with the verifier family and model that actually ran a gate, and thread the already-computed
`provider`/`model` from `CodeReviewResult` (and the security-audit equivalent) through to the
persisted provenance entry instead of dropping them. This is a SUMMARY shape change, so bump
`SummaryZ.schemaVersion` from the literal `1` to `1|2`: writers emit `2`, readers accept both,
and a pre-parse probe reads the raw `schemaVersion` before Zod validation so an unknown
*higher* version reports "written by a newer Cadence" rather than a corruption error. Zero
`GATE_ORDER` changes; no gate behavior changes; no new refusals. Purely: the record stops
lying by omission.

**Files.**
- `packages/types/src/summary.ts` — `GateProvenanceZ` gains optional verifier-identity
  fields; `SummaryZ.schemaVersion` becomes `z.union([z.literal(1), z.literal(2)])`.
- `packages/core/src/gates/code-review.ts` + `security-audit.ts` — pass the result's
  `provider`/`model` into the provenance entry rather than discarding them.
- `packages/core/src/services/settle.ts` (provenance persistence step, per phase 228's named
  step functions) — write `schemaVersion: 2`.
- SUMMARY reader — pre-parse `schemaVersion` probe + newer-version diagnostic.
- `packages/core/tests/**` — round-trip on a v1 fixture, a v2 fixture, and an unknown v3.
- `docs/concepts.md` (SUMMARY provenance) — paired doc edit.

**ACs.** (1) A `code-review` gate run by a real provider persists that provider's family and
model in its `GateProvenanceZ` entry; a `mock` run persists `mock` — the two SUMMARY records
are distinguishable. (2) Same for `security-audit`. (3) New settles write `schemaVersion: 2`;
every pre-existing `schemaVersion: 1` SUMMARY still parses unchanged (additive-schema rule).
(4) A SUMMARY carrying an unrecognized higher `schemaVersion` produces a "written by a newer
Cadence" diagnostic, not a parse/corruption error. (5) `GATE_ORDER`, gate verdicts, and
refusal behavior are byte-for-byte unchanged — this phase adds no gate and changes no
outcome.

### Phase 233 — Per-settle assurance record (rec-20260728-001)

> **As built (2026-07-28):** this heading originally cited `rec-20260727-002`, which was a
> mislabel — that rec's actual content (SUMMARY `schemaVersion` 1|2 forward-compat) was
> already delivered by phase 232 (AC-3/AC-4) and has been promoted to `shipped` against it.
> The recommendation actually describing this phase's scope was never filed separately; it
> is now filed as `rec-20260728-001`.

**Objective.** With verifier identity persisted (phase 232), compute one **assurance
record** per settle: a derived, whole-run answer to "how strongly was this settle actually
verified?", composed from the per-gate verifier identities plus the existing per-AC
`AcEvidenceZ` ranking (`ai-verified > executed > assertion > mention > unverified`). The
record is *derived and reported*, not a new gate — it adds no refusal and no bypass flag.
Its job is to make a settle whose gates all ran under `mock` visibly different, in the
durable record, from one verified for real. This phase is also where the spec's first
tripwire is evaluated.

**Files.**
- `packages/types/src/summary.ts` — the assurance-record schema, on `SummaryZ` (optional, so
  v2 SUMMARYs without it stay valid).
- `packages/core/src/gates/` — a pure derivation over the gate provenance array + AC evidence
  classes; no I/O, no gate registration.
- `packages/core/src/services/settle.ts` — one named step that computes and attaches it.
- SUMMARY renderer + `cadence summary verify` (phase 223's attestation) — surface it.
- `packages/core/tests/**`; `docs/concepts.md` — paired doc edit.

**ACs.** (1) Every settle writes an assurance record derived from persisted gate provenance +
per-AC evidence classes. (2) An all-`mock` run and an equivalent real-provider run produce
**different** assurance records for an otherwise identical phase. (3) The derivation is a
pure function of the provenance + evidence arrays — no gate-specific special-casing (this AC
*is* the tripwire; see below). (4) Settle's pass/refuse outcome is unchanged — the record is
reported, never gating. (5) The record is covered by phase 223's settle-time content hash, so
it cannot be edited post-settle without invalidating the attestation.

> **Tripwire (from the spec, binding).** If AC-3 cannot be met — if the assurance record
> requires gate-specific special cases to express — **stop after phase 233 and abandon
> slices 2–4.** Slice 1 is standalone-valuable; the later slices are premised on the
> boundary being real, and a special-cased manifest is the evidence that it is not. Record
> the outcome in the phase SUMMARY's decisions, and strike phases 234–237 below.

### Phase 234 — Kernel / verifier / consumer boundary, lint-enforced *(built on `feat/kernel-assurance-v2`, merged to `main` 2026-08-01 via #353)*

**Gate to entry.** Phase 233 settled with AC-3 met (no gate-specific special cases).

**Objective (sketch).** The kernel/verifier/consumer split is already ~80% built and
unnamed. Name the three as published contracts and add a lint rule that fails the build on
an internal-import violation across them. **No package moves, no distribution work, zero
`GATE_ORDER` changes** — this is naming and enforcing a boundary that already exists, in the
same spirit as the core→host arrow. Maps to rec-20260727-003 (medium). Files/ACs at DRAFT
time.

> **Tripwire (from the spec, binding).** If the boundary extraction runs beyond a couple of
> focused sessions, **revert it.** Overrun is the diagnosis, not a schedule problem: it means
> this is a rewrite wearing a refactor's clothes, and the premise that the boundary is
> already 80% built was wrong.

> **As built (2026-07-28, `0726e405`).** Tripwire did not trip. Shipped as sketched: the
> three roles named as published contracts and an ESLint rule added failing the build on an
> internal-import violation across them. Zero `GATE_ORDER` changes, zero gate-behavior
> changes, per the objective's own constraint.

### Phase 235 — Criteria-anchored review verifier: input + anchor ladder *(built on `feat/kernel-assurance-v2`, merged to `main` 2026-08-01 via #353)*

**Gate to entry.** Phase 234 landed without tripping its overrun tripwire.

**Objective (sketch).** `CodeReviewInput` is `{ files, diff }`
(`packages/core/src/verify/code-review.ts:22`) — the review verifier **cannot see the
DRAFT's acceptance criteria at all**, so it reviews code against general good practice rather
than against what the phase committed to. Extend the input with ACs, boundaries, and task
refs, and implement the anchor ladder (`executable > structured > declared >
undeclared/criteria-gap`) so each finding is classified by the strength of the criterion it
anchors to — including emitting explicit **criteria-gap** findings where the diff does work
no AC covers. Maps to rec-20260727-004, rec-20260727-005 (medium, `needs-decision`).

> **As built (2026-07-29, `c27bcb03`).** Shipped as sketched: `CodeReviewInput` extended
> with ACs/boundaries/task refs, the anchor ladder implemented
> (`executable > structured > declared > undeclared/criteria-gap`), and criteria-gap
> findings emitted for unanchored work above the severity floor. Phase 241 later made the
> ladder's `executable` tier reachable in a live settle (it shipped structurally in 235 but
> wasn't yet exercised end-to-end).

### Phase 236 — Finding identity, disposition, and ledger routing *(built on `feat/kernel-assurance-v2`, merged to `main` 2026-08-01 via #353 — see "As built" note below)*

**Gate to entry.** Phase 235 settled, **and** rec-20260727-007 (shared fingerprint primitive
extraction from Déjà, `needs-evidence`) is resolved — stable finding identity is its
dependent, and building a bespoke fingerprint before that investigation lands is how two
incompatible ones get shipped.

> **Gate satisfied (2026-07-30).** Phase 235 settled as `c27bcb03`, and the
> rec-20260727-007 investigation closed: rec **rejected**, `dec-20260730-001` records that
> finding identity uses a pure anchor-derived content hash over
> `(file, anchor.kind, anchor.ref, severity, normalized message)` — no fingerprint
> primitive is extracted, and no runtime dependency is added. Evidence in
> `ev-20260730-001`. **Phase 236 is unblocked and must not build a fingerprint.**

**Objective (sketch).** Give findings a stable identity (id + target discriminant), a
disposition, and expiring waivers, then route them to the recommendation ledger — which
requires extending `RecommendationSourceZ` (`packages/types/src/intelligence.ts:3`,
currently `manual | code-analysis | impact | cadence | session`) with a `review` member.
Maps to rec-20260727-006, rec-20260727-011 (medium, `needs-decision`).

> **As built (2026-07-30).** This slice shipped the schema and computation half of the
> objective, not the routing half. Landed: `FindingZ` gains `id`/`target`/`disposition`/
> `waiver` (additive, optional, back-compat verified — `packages/types/src/summary.ts`);
> `id` is a pure content hash over `(file, anchor.kind, anchor.ref, severity, normalized
> message)`, never a line number (`packages/core/src/verify/finding-identity.ts`);
> `AnchorZ.kind` widens to include `'invariant'` (unused by any producer yet — phase 237
> scope); and the two independently-declared `Finding` types (the persisted-schema
> `FindingZ` and `verify/code-review.ts`'s local 3-severity type) converge onto one,
> discriminated by `target`, per source-doc local D9. `RecommendationSourceZ` gains
> `'review'` (schema-only). **Findings-to-ledger auto-routing — creating `Recommendation` +
> `Evidence` entries from findings during settle — was explicitly NOT implemented in this
> slice.** That is real behavioral I/O-port-threading work (a settle-time writer, not a
> schema change), and was split to a follow-on phase. **That follow-on is phase 242
> (below), which shipped it 2026-07-31.**

### Phase 242 — Findings-to-ledger auto-routing (rec-20260731-003)

**Gate to entry.** Phase 236 settled: `id`/`target`/`disposition`/`waiver` identity exists on
`FindingZ`, and `RecommendationSourceZ` already carries the `'review'` member, schema-only,
per the phase 236 "As built" amendment above.

**Objective.** Implement the behavioral half phase 236 deliberately deferred — the source
design doc's §7.3 (`docs/handoffs/cadence-phase0-assurance-kernel-review.md`): route
identified code-review findings into the recommendation ledger at settle time as
`Recommendation`/`Evidence` entries, keyed on `Finding.id` so a re-settle of an unchanged
phase never mints a duplicate entry for the same finding, and batched under one `scoutId`
per settle rather than one per finding. Findings with no stable id (security-audit; identity
is not wired in there) are skipped, never force-routed. Settle-time writer only — no new
gate, no `GATE_ORDER` change, no refusal semantics, and no disposition-mutation CLI (still a
follow-on phase's surface, per phase 236's own boundary). Maps to rec-20260731-003.

> **Design decision (`dec-20260731-001`).** rec-20260731-001 found that `computeFindingId`
> collapses two distinct findings that share `(file, anchor.kind, anchor.ref, severity,
> normalized message)` with no occurrence discriminant. Resolved without touching the
> identity hash: the routing step merges same-id findings within one settle into a single
> `Recommendation`, recording the occurrence count explicitly in its evidence/summary text —
> a deliberate merge-by-identity semantic, not silent data loss.

**Files.**
- `packages/types/src/intelligence.ts` — `RecommendationZ.sourceFindingId` (optional FK back
  to the routed `Finding.id`).
- `packages/types/src/config.ts` — `recommendations.autoRoute` (`boolean`, default `true`),
  alongside the existing `autoArchive`.
- `packages/core/src/intelligence/store/recommendations.ts` — `addRecommendation` extended
  with an optional `source` / `sourceFindingId` / structured `cadence-artifact` evidence
  override.
- `packages/core/src/intelligence/finding-routing.ts` (new) — the pure derivation,
  `deriveRoutingCandidates`.
- `packages/core/src/services/settle.ts` — one named step in `finalizeAndCloseSettle`, wired
  in right after the SUMMARY is written, best-effort and config-gated.
- `packages/core/tests/**`; `docs/concepts.md`, `docs/reference/config.md` — paired doc edit.

> **As built — one file beyond the list above.** `packages/core/src/verify/finding-identity.ts`
> (phase 236) gained one line: `normalizeMessage` widened from module-private to `export`, no
> change to any hash input. Independent review of T2 (the routing derivation) surfaced that
> routing must embed the same whitespace-normalized message `computeFindingId` hashed over, or
> a routed ledger entry would disagree with its own identity — reusing phase 236's existing
> normalization function was the fix, in preference to duplicating it.

**As built (2026-07-31).** Shipped as designed. `deriveRoutingCandidates`
(`packages/core/src/intelligence/finding-routing.ts`) groups findings by id first (merging
same-id occurrences per `dec-20260731-001` and recording the occurrence count), skips
un-identified findings, and mints exactly one `scoutId` per settle batch.
`finalizeAndCloseSettle` (`packages/core/src/services/settle.ts`) wires it in gated on
`recommendations.autoRoute`, reads both the active and archived ledger arrays to dedup across
re-settles (a previously-routed finding can already be soft-archived by `autoArchive` before a
re-settle), and never blocks or fails settle on a routing failure — a stderr notice fires
instead, matching the existing retro-digest step's shape. `GATE_ORDER` and every gate's
pass/refuse verdict are byte-for-byte unchanged. Disposition mutation (accept / waive / fix /
supersede) still has no CLI surface, and `security-audit` findings still have no identity
wired in — both stay follow-on scope, per phase 236's boundary.

## Backfilled: phases 243–256 (2026-08-06)

Phases 243–256 were built and shipped but never written up here — a live gap this
entry closes. `rec-20260727-012` (`cadence doctor` roadmap-currency check, Phase 231
above) would have caught this drift automatically; it was only ever filed
(`#322`), never built, so nothing flagged it. Still open — see the note after
Phase 256.

## v1.53.0 — Kernel-assurance-v2 arc merge — ✓ SHIPPED 2026-08-01

Bundles phases 232–236, 241–245 (10 changesets, PR #355). 244–245 (and the arc's
earlier phases 232–236, 241) were built on `feat/kernel-assurance-v2`, merged to
`main` via `18296088`; 243 shipped straight to `main` the day before (PR #344) and
is folded into this release as "the mock-banner follow-up."

### Phase 243 — Loud banner on every verifier seam's credential-missing downgrade (rec-20260731-002)

**Objective.** `createVerifierFactory`'s three selection-time degrade branches
(anthropic: no key; local: no baseURL/model; host-cli: builder unwired) emitted
only a bare one-line stderr warning, unlike deep-verify's loud
`MOCK_FALLBACK_BANNER`. Elevate those three branches to the same loud-banner
treatment, naming the seam and the missing prerequisite, without touching the
silent default-mock fallthrough.

**Files.** `packages/core/src/verify/verifier-factory.ts`;
`packages/core/tests/verify/verifier-factory.test.ts`; `docs/providers.md`;
`.changeset/mock-fallback-banner-all-seams.md`.

**As built (2026-07-31).** Shipped as designed — `buildDowngradeBanner()` reuses
`MOCK_VERIFIER_NOTICE` wording, wired into all three degrade branches.
`settle-mock-banner.test.ts`'s disjointness assertions updated since factory- and
settle.ts-level banners now legitimately share phrasing. Full workspace green.
Flagged, left untouched: `docs/providers.md`'s "Current scope" section claims
5/7 seams lack host-cli wiring — verified false (all 7 wired), pre-existing doc
drift, out of scope. PR #344.

### Phase 244 — Settle-time guard for global-CLI-shadowing-branch build (rec-20260729-001)

**Objective.** `cadence settle` could silently write a downgraded SUMMARY
(schemaVersion 1, no assurance record) when actually executed by a
globally-installed `cadence` binary predating the repo's own build (confirmed on
phases 233/234 — both binaries report identical `--version` strings). Add a
realpath-based self-check that fires a loud stderr notice and records provenance
on the SUMMARY when the executing binary isn't inside this repo's own worktree.

**Files.** `packages/core/src/services/settle.ts` (new
`detectForeignCadenceBinary`, `isPathInside`, `resolveForeignBinaryFacts`);
`packages/types/src/summary.ts` (new optional field);
`packages/core/src/verify/verifier-factory.ts`; tests
`settle-binary-guard.test.ts`, `settle-foreign-binary-wiring.test.ts`;
`docs/concepts.md`; changeset.

**As built (2026-08-01).** Shipped as designed; also fixed a coverage-attribution
bug where a literal `AC-N` token in a test file's header comment shadowed a real
asserting block. PR #348, with a follow-up commit (PR #349) promoting
rec-20260729-001 to shipped. Built on `feat/kernel-assurance-v2`.

### Phase 245 — Finding-identity hash: drop anchor + severity volatility (rec-20260801-009)

**Objective.** `computeFindingId` hashed `anchor.kind`/`anchor.ref`/`severity`
alongside file+message, but both can legitimately change for the same underlying
defect (DRAFT-amendment re-anchoring; live LLM severity classification), minting
duplicate ledger recommendations. Narrow identity to `(file, normalized
message)` only and fix `deriveRoutingCandidates`'s merge logic, which had
assumed severity was invariant within a matched-id group.

**Files.** `packages/core/src/verify/finding-identity.ts`;
`packages/core/src/intelligence/finding-routing.ts` (new `SEVERITY_RANK`); tests
`finding-identity.test.ts`, `criteria-anchor-corpus.test.ts`,
`finding-routing.test.ts`; `docs/concepts.md`.

**As built (2026-08-01).** Shipped as designed across all 5 ACs. Also corrected
stale comments in `finding-routing.ts` claiming a matched group "already agrees
on severity by construction" (no longer true post-fix) and `docs/concepts.md`'s
old 5-input identity formula. Full core suite green (381/381 files, 3491/3491
tests). PR #352. Built on `feat/kernel-assurance-v2`.

## v1.54.0 — npm scope rename + post-gate refusal durability — ✓ SHIPPED 2026-08-02

Bundles phases 246–250 (7 commits since v1.53.0, PR #363).

### Phase 246 — Finding-identity dedup under real-provider message drift (rec-20260801-010)

**Objective.** Decide, on evidence not assumption, whether finding-identity
dedup under real-LLM message drift needs code now.

**Files.** `.cadence/intelligence/decisions.json`,
`.cadence/intelligence/recommendations.json` only — no source code.

**As built (2026-08-01) — decision-only, major scope change mid-BUILD.** After
independent review found the original in-loop-telemetry design measured the
wrong axis (intra-batch, not cross-settle), the phase was revised to a
decision-only outcome. Recorded `dec-20260801-003`: 0/257 SUMMARY.json files had
ever carried a persisted code-review finding; the pre-committed next step is an
offline analyzer over the accumulated SUMMARY corpus (not in-loop telemetry or
fuzzy-matching); revisit trigger is ≥3 non-mock-provider settles each persisting
≥1 finding. Shipped via `--evidence-floor-bypass` (no test file exists for a
decision-only phase; AC-1 verified via `cadence decision show` instead). Filed
rec-20260801-011 (refused-settle SUMMARY overwrite, → phase 247) separately.
PR #356.

### Phase 247 — Preserve refused-settle findings: additive per-attempt SUMMARY sibling (rec-20260801-011, rec-20260801-005)

**Objective.** `writeRefusedSettleSummary` never recorded the code-review/
security-audit findings that caused a refusal, and even once recorded, a later
attempt for the same draft overwrote the record. Fix both: record, then
protect.

**Files.** `packages/core/src/services/settle.ts` (`writeRefusedSettleSummary`
extended; new `now?: () => string` clock seam);
`packages/core/tests/services/settle.test.ts`;
`packages/core/src/services/summary-verify.ts`;
`packages/core/src/cli/commands/summary.ts`; `docs/reference/commands.md`;
`docs/concepts.md`.

**As built (2026-08-02).** Shipped as designed — refused SUMMARYs now
conditionally carry `codeReview`/`securityAudit` findings and a `contentHash`,
plus an immutable `<draftId>-refused-<timestamp>-SUMMARY-snapshot.{json,md}`
sibling (deliberately not matching `-SUMMARY.json` discovery patterns so
MCP/git-diff tooling never picks it up). Full suite green (390/390 files,
3592/3592 tests). PR #357.

### Phase 248 — Honest bypassed-verifier provenance for code-review/security-audit throws (rec-20260801-004)

**Objective.** A code-review/security-audit verifier *throw* (not a
findings-based bypass) bypassed via `--allow-*-failure`/`--force` recorded a
bare `status: 'ran'` with no identity — dishonest, since the call never
returned. Should record `status: 'skipped'` naming the flag and the failure.

**Files.** `packages/core/src/gates/types.ts` (new `reviewVerifierFailure`
`GateFlags` field); `packages/core/src/gates/code-review.ts`,
`security-audit.ts`, `registry.ts`; corresponding test files;
`docs/concepts.md`.

**As built (2026-08-02).** Shipped as designed, all 5 ACs pass. Symmetric fix
across both gates; the existing findings-bypass path (real HIGH/CRITICAL
findings on a completed call) deliberately left untouched since `status: 'ran'`
is accurate there. PR #358.

### Phase 249 — Post-gate refusal SUMMARYs + finding-durability ledger closeout (rec-20260731-010, rec-20260712-006)

**Objective.** Extend phase 247's refused-SUMMARY writer to the three remaining
post-gate refusal families (AC-derivation, anomaly/skill-audit, evidence-floor)
that still exited 1 with no SUMMARY, plus close out finding-durability ledger
bookkeeping.

**Files.** `packages/core/src/services/settle.ts` (3 call-site reroutes only, no
signature changes); `packages/core/tests/cli/settle-auto.test.ts`,
`settle-skill-audit.test.ts`, `settle-interactive.test.ts`,
`packages/core/tests/services/settle.test.ts`; `docs/concepts.md`.

**As built (2026-08-02).** Shipped as designed. Build-time correction: a grep
missed a third absence-assertion (`settle-interactive.test.ts:180-182`) because
its `existsSync`/`.toBe(false)` spanned two lines — same refusal family, flipped
along with the other two. Also missed `checkPhaseCollisionBackstop`'s
worktree-collision refusal (bare `{exitCode:1}` shape, out of scope by design).
Shipped with two gate bypasses: `--allow-missing-coverage` (test-coverage) and
`--evidence-floor-bypass` on AC-1 (ledger-state verified via CLI output, no test
can carry the token — phase 246 precedent). PR #361.

### Phase 250 — Rename npm scope to `@thomas-powers-jr`

**Objective.** Rename the monorepo's npm scope from `@manehorizons` to
`@thomas-powers-jr` across source, config, docs, and tooling, matching the
already-renamed GitHub org (PR #360). Publish-ready but does not publish (npm
publish/deprecate are operator-run post-merge). Also closes a real gap:
`cadence doctor --fix` couldn't detect a hook still pointing at the old scope
(marker-presence only, not command-content).

**Files.** All 6 `package.json`s + `pnpm-lock.yaml`; 178 source files' import
specifiers; `host-wire.ts`, both adapters' `install.ts`, `doctor/fix.ts`,
`doctor/host-hooks.ts`, `doctor/run.ts`; `config-explain/{gather,build,types}.ts`;
~290 test files; `CLAUDE.md`, all READMEs, `.changeset/config.json`,
`scripts/release-integrity.mjs`; new `docs/migration-npm-scope.md`; GitHub issue
template + 3 workflow files.

**As built (2026-08-02).** Largest of these 14 phases (16 tasks, tier `complex`,
soft-cap bypassed via `--allow-auto-complex`). Grew via as-built amendments
(T9–T16) found by independent review and a whole-branch review: two tasks fixed
doctor's and config-explain's stale-scope messages, which had promised detection
(AC-5) but never actually branched on the new predicate for two of three
promised callers; another phase-qualified all AC-coverage tokens
(`.cadence/config.json`'s `coverageScheme` requires `250-01/AC-N`, not bare
`AC-N`) and closed 2 real coverage gaps (AC-2, AC-7) with honest new assertions
rather than bypasses. Final state: 392/392 test files, 3627/3627 tests green.
PR #362.

## Unreleased — v1.55.0 integrity release in progress — phases 251–256

Scope, priorities, and standing rules for this arc are tracked in
`docs/handoffs/HANDOFF-v1.55-integrity-release.md`. Phase 251 shipped ahead of
that handoff being written; 252–256 map to its lettered phases C, A, B, D, E
respectively (letters F–J are not yet phases).

### Phase 251 — Conduction reachability check + finding-durability arc close-out (rec-20260801-012)

**Objective.** Close the finding-durability arc's ledger bookkeeping (phases
247–249, shipped v1.54.0), then add a `cadence doctor` check
(`conduction-reachability`) reporting per-gate/per-axis (profile, provider,
session) whether this repo's config can produce a real-provider code-review/
security-audit finding at all — three verified blockers currently make it
structurally unreachable in normal headless-agent operation.

**Files.** `packages/core/src/doctor/run.ts` (new inline check,
`severity: 'warning'`, `fixId: null`); `docs/reference/commands.md`;
`docs/providers.md`; `.cadence/intelligence/{recommendations,decisions,evidence}.json`;
new `packages/core/tests/docs/phase251-ledger.test.ts`.

**As built (2026-08-03).** Shipped as designed, all 6 ACs pass. Ledger closeout:
`rec-20260802-001` promoted to shipped (ref "v1.54.0 (phases 247/248/249)");
filed a new low-priority gap rec noting no CLI path corrects a `shippedRef` on
an already-terminal recommendation. Recorded `dec-20260803-001`: self-invocation
guard retained (safety property), auto-profile gate set unchanged (deliberate
cost decision), security-audit's mock default is a separate ordinary config
choice, conduction is a documented human-operator procedure. Deliberately does
not modify `isSelfInvocation`/`DELTAS`. PR #366.

### Phase 252 — Self-application config correction (rec-20260804-005)

**Objective.** Raise the repo's own `gates.evidenceFloor` from `"mention"` to
the `solo` preset's `"assertion"` default, and record a decision deferring the
baseline `profile` question to v1.56 Phase P, without superseding
`dec-20260803-001`.

**Files.** `.cadence/config.json`; `.cadence/intelligence/decisions.json`,
`DECISIONS.md`; new `packages/core/tests/docs/self-application-config.test.ts`.

**As built (2026-08-04).** Shipped exactly as designed, both ACs pass. `profile`
deliberately left at `"auto"`; `securityAudit.provider` left at `"mock"`.
Recorded `dec-20260804-001`. Captured `conduction-reachability` doctor output
confirming it stayed `warning`/unchanged — correct outcome, nothing about
reachability should move from this phase. Full suite green (394/394 files,
3639/3639 tests). PR #372.

### Phase 253 — Dependency override remediation

**Objective.** Corrected premise: pnpm's `overrides` mechanism was never
broken — the misleading warning came from a newer globally-installed pnpm
launcher self-switching before delegating to the pinned 9.12.0. The real
defect: override targets (fast-uri, brace-expansion 2.x/5.x lines) were stale,
`ip-address` had no override at all, and nothing detected drift. Refresh
targets, add the missing override, add a CI detector, and correct the false
narrative in-place.

**Files.** `package.json` (`pnpm.overrides`), `pnpm-lock.yaml`; new
`scripts/check-lockfile-overrides.mjs`; `.github/workflows/security.yml`;
`packages/core/tests/docs/check-lockfile-overrides.test.ts`, `security-ci.test.ts`;
`docs/security/audit-exceptions.md`; `docs/handoffs/HANDOFF-v1.55-integrity-release.md`;
`CLAUDE.md`.

**As built (2026-08-05).** Tier `complex`, soft-cap bypassed
(`--allow-auto-complex`). All 6 ACs pass with a documented AC-3 framing
correction (the "revert to stale value" example doesn't demonstrate failure
within a major version; the detector's real failure modes are a *tightened*
target and a *removed/uncovered* override key). Shipped brace-expansion
2.x/ip-address as caret ranges rather than the DRAFT's literal `>=`, after
empirically finding an unbounded `>=` collapsed the 2.x line into the unrelated
5.x line's resolution. Filed rec-20260805-001 (low, `docs.yml`'s stale
`pnpm/action-setup@v4` vs `@v6` elsewhere) and rec-20260805-002 (low, detector
can't catch a stale-but-internally-consistent floor). PR #373. Corrects
`rec-20260724-012`, which was filed under the mistaken "overrides don't work"
diagnosis this phase disproves.

### Phase 254 — Security advisory remediation

**Objective.** Retire the now-dead brace-expansion security exception (phase
253 already patched it), re-justify the three exceptions expiring 2026-08-13
with fresh reachability analysis, and capture ip-address moderate-advisory
evidence — ahead of the 2026-08-12 deadline.

**Files.** `docs/security/audit-exceptions.md`;
`packages/core/tests/docs/security-ci.test.ts`; new `254-01-T2-EVIDENCE.md`.

**As built (2026-08-05).** Both ACs pass. Independent review caught and fixed
an over-deletion (a still-valid whole-doc regression test) and a missing AC-1
coverage token, plus an overstated claim that vitest ≥3.2.6 "closes this
permanently" — PR #235's own commit message showed 3.x still transitively
resolved a vulnerable `vite@5.4.21`; corrected to name ≥4.1.10 as the real
deferred target. PR #374.

### Phase 255 — Make Security and CodeQL merge-blocking (rec-20260804-006)

**Objective.** Add stable `security-success`/`codeql-success` aggregator status
checks (mirroring `ci-success`'s pattern) so a red Security/CodeQL run on `main`
actually blocks merge — `required_status_checks.contexts` was exactly
`["ci-success"]`, so a failing/skipped security or CodeQL job blocked nothing.

**Files.** `.github/workflows/security.yml`, `codeql.yml`;
`packages/core/tests/docs/security-ci.test.ts`;
`docs/security/audit-exceptions.md`.

**As built (2026-08-05).** All 5 ACs pass. Deliberately excludes `sbom` from
`security-success`'s needs (compliance artifact, not a security verdict).
Independent review caught a present-tense overclaim that gates were already
blocking before the operator's post-merge branch-protection step, and a real
bug in the coverage engine's `js-ts` masking profile — a regex literal with an
odd-parity quote sequence desynced the string/comment classifier, silently
mismasking later code; fixed by hex-escaping the quotes, filed as
rec-20260805-004 (masker itself unfixed, out of phase scope). The branch-
protection contexts addition itself is recorded as an explicit, sequenced,
manual, post-merge, operator-only GitHub Settings action — not automated by
this phase. Filed rec-20260805-003 (draft-parser only captures a task's first
action line, silently dropping the multi-line runbook for machine consumers).
PR #376.

### Phase 256 — Real-provider certification prep

**Objective.** Prepare a disposable seeded-defect fixture and a paste-ready
operator runbook so Thomas (not an agent) can personally certify code-review
and security-audit against a real, non-mock provider from a real terminal.
Supplies "settle 1 of 3" toward `dec-20260801-003`'s revisit trigger; explicitly
not reopening rec-20260801-010.

**Files.** `.cadence/phases/256-real-provider-certification-prep/fixture/
{seeded-defect.ts,seeded-defect.fixed.ts}`, `CONDUCTION-RUNBOOK.md` (all three
deliberately deleted before the final commit);
`packages/core/tests/docs/phase256-conduction-prep.test.ts` (also scratch,
deleted alongside).

**256-01 — void, redone as 256-02.** Settled 2026-08-06 with
`assurance.overall: strong`, both gates ran under `provider: host-cli` — but
this was a *false record*: the fixture had already been committed (`9fb2eef6`)
before settle ran, so `security-audit`'s real codex call saw an empty diff and
returned no findings without ever judging the seeded credential; the one
code-review finding was real but incidental (only `CONDUCTION-RUNBOOK.md` had
an actual diff). Recorded void via `dec-20260806-001`; filed rec-20260806-004
(general gap: any diff-scoped verifier gate silently no-ops if its own
artifacts are already committed at settle time — not specific to this phase).
`securityAudit.provider` manually reverted to `mock` immediately after.

**256-02 — redo (commit-timing fix), settled clean 2026-08-06.** Fixed the root
cause: the fixture must never land in a commit (stays staged-but-uncommitted at
every real settle call), enforced by a mandatory pre-flight (`git ls-tree HEAD`
empty → `git add` → `git diff --no-color HEAD` non-empty, in that exact order)
before *every* settle call including the mock dry run. Five refused attempts
preceded the final clean settle, all real, non-mock, host-cli-backed, each
catching a genuine defect in the fixture or test design along the way. Final
`256-02-SUMMARY.json`: 1 MEDIUM finding on the runbook itself (its "stop and
report" branch skipped reverting `securityAudit.provider` to mock) — fixed,
settled clean. As-built amendment: the final test ships a synthetic
string-concatenation sample rather than a literal credential, to validate
detector regexes independent of live disk content. Also corrects the DRAFT's
framing that only the final clean settle counts toward `dec-20260801-003`'s
3-settle trigger — the decision's actual text counts *any* settle persisting
≥1 finding, and all six real settles in this phase qualify. Filed two
engine-facing findings outside `rec-20260806-004`'s scope:
`build-test-must-pass`'s `--allow-failing-build` bypass silently swallows which
test failed, and code-review's convergence-attempt budget persists *across*
separate settle invocations for the same draft, undocumented. PR #377. Tier
`complex`/profile `strict` (DRAFT-level override, no engine changes).

> **Still open.** `rec-20260727-012` (Phase 231's `cadence doctor`
> roadmap-currency check) remains unshipped — the anti-recurrence mechanism
> that would have caught this exact 14-phase gap automatically was itself only
> ever filed, never built. The `## v1.52.0 (planned) ... — NEXT` header above
> this backfill is also stale (v1.52.0 shipped 2026-07-31; none of phases
> 231/232–236/242 actually landed under that release per the v1.53.0/v1.54.0
> release PRs' own changeset audits) — left uncorrected here since untangling
> which phase actually shipped under which release header is a bigger
> archaeology job than this backfill's scope. Both are candidates for a
> follow-on phase, not fixed inline.

## Backfilled: phases 257–270 (2026-08-11)

Phases 257–270 were built and shipped but never written up here, the same gap
phase 256's backfill closed for 243–256 — `rec-20260727-012`'s anti-recurrence
check (shipped as phase 259, see below) flags this drift but does not write
the prose itself, by design. Phase 269 does not exist: a mis-scoped
`draft new` briefly created it with no real content before the mistake was
caught and its work re-scoped to phase 270; nothing shipped under 269.

### Phase 257 — Render code-review/security-audit findings in Markdown summaries (#379)

**Objective.** Persisted `codeReview`/`securityAudit` findings on `SummaryZ` were never
rendered by the Markdown summary writers, so a refused settle or PR gave no visibility
into the finding that caused the refusal without reading raw JSON. Render both finding
kinds in both renderers, redacted via the existing `redactSecrets` utility, without
changing byte-compatibility for historical summaries lacking findings.

**As built (2026-08-06).** Shipped as designed. PR #379.

### Phase 258 — JS/TS coverage scanner models regex literals in the span mask (#380)

**Objective.** `coverage-profiles/mask.ts`'s `classify()` state machine had no concept of
a JS/TS regex literal, so a raw or escaped paren/quote inside one could desync the
string/comment classifier and silently mismask later code (the same class of bug phase
255 found and fixed for one specific quote sequence).

**As built (2026-08-06).** Shipped as designed. PR #380.

### Phase 259 — `cadence doctor` check: roadmap-currency (rec-20260727-012) (#381)

**Objective.** Add a warning-only, non-blocking `cadence doctor` check comparing the
highest phase number under `.cadence/phases/` against the highest phase number
referenced in `ROADMAP.md`/`MILESTONES.md` (`min` across both files), warning past a
10-phase drift threshold — closing the gap that caused the 113-phase/6-week drift fixed
in PR #321. `fixId` deliberately stays `null`: generating roadmap prose must never be
automated. Originally scoped as phase 231; shipped as 259 since 231 had long since been
claimed by unrelated work by the time this DRAFT was written.

**As built (2026-08-07).** Shipped as designed, all 5 ACs pass —
`checkRoadmapCurrency`/`ROADMAP_DRIFT_WARN_THRESHOLD = 10` in
`packages/core/src/doctor/run.ts`. This is the check phase 271 (below) is closing the
warning on. PR #381.

### Phase 260 — Vitest 2 → 4 major upgrade, close deferred audit exceptions (#382)

**Objective.** Upgrade vitest `2.1.9` → `^4.1.10` (the proven-sufficient floor per
`docs/security/audit-exceptions.md`, not the `>=3.2.6` advisory floor) across root + all
6 `packages/*` workspaces + `website`, fixing the two known Vitest-4 breakages, closing 3
deferred audit exceptions, and superseding dependabot PRs #370/#244.

**As built (2026-08-07).** Shipped as designed. PR #382.

### Phase 261 — Historical AC-coverage audit for pre-phase-239 records (#385)

**Objective.** Answer `rec-20260729-006`'s question with real data: of the 255
pre-phase-239 settled `SUMMARY.json` records (written before the phase-qualified
coverage-token scheme existed), how many would actually change verdict if replayed under
the new scheme versus the old bare-token one — a read-only, reproducible audit, no
behavior change.

**As built (2026-08-08).** Shipped as designed. PR #385.

### Phase 262 — `cadence doctor` check: release-currency (#386)

**Objective.** Add a warning-only `cadence doctor` check, `release-currency`, detecting
when the local repo's published-package content has drifted from what's actually
published to npm (unreleased changesets, engine-floor mismatches) — the release-side
counterpart to phase 259's roadmap-currency check.

**As built (2026-08-08).** Shipped as designed. PR #386.

### Phase 263 — Provider selection provenance: configured vs fallback vs empty-diff (#388)

**Objective.** Persisted gate provenance couldn't distinguish a deliberately-configured
provider from one that silently fell back to mock, nor from a real provider whose call
structurally couldn't judge anything because its diff was empty — three epistemically
distinct states that looked identical or went unrecorded. Adds a `providerSelection`
field populated at the single shared code path that already knows each answer, across
all seven verifier seams, without changing any provider identity string, the schema
version, or any gate's pass/fail/refuse behavior.

**As built (2026-08-08).** Shipped as designed. PR #388.

### Phase 264 — Rendered label precision for verifier provenance (#389)

**Objective.** Make the rendered provider label for `mock` precise and honest at the
display layer — `cadence summary render`, the SUMMARY.md sidecar, `cadence doctor`,
`cadence config explain`, and the phase-243 fallback banners — surfacing whether a mock
result was a deliberately configured choice or an unannounced fallback (phase 263's
`providerSelection`), through one single-sourced formatting function, without touching
the mock provider identity or the JSON schema.

**As built (2026-08-09).** Shipped as designed. PR #389.

### Phase 265 — Affirmative provider selection at `cadence init` (#391)

**Objective.** Make `cadence init` present the verifier provider choice explicitly and
record it as a retrievable intelligence-ledger decision, so no repo can run indefinitely
under an inherited default without the operator having made or seen that choice —
without requiring a real provider (`dec-20260808-002`) or breaking any non-interactive
init path.

**As built (2026-08-09).** Shipped as designed. PR #391.

### Phase 266 — Root-cause two confirmed Windows CI timeouts (#392)

**Objective.** Root-cause two worsening Windows CI timeout failures
(`summary-verify-sweep` spawning one CLI subprocess per historical `SUMMARY.json`, 275+
and growing; the skill-invoke FIFO-cap test's 105 serial real-disk dispatcher
round-trips) rather than raising timeouts — both had materialized together on PR #391's
Windows leg and independently on 3 of the last 5 push-to-main CI runs. Bundled into one
phase per `dec-20260809-001`.

**As built (2026-08-09).** Shipped as designed. PR #392.

### Phase 267 — Mock abstains on review-family gates instead of recording a pass (#393)

**Objective.** Make it structurally impossible for the mock verifier to record a
review-gate pass: `code-review`, `security-audit`, `plan-review`, `spec-review`, and
`ui-spec-review` abstain (`status: skipped` + `skipReason`) under a mock provider instead
of passing, decided at the gate/registry layer before the verifier is ever dispatched.
`deep-verify`/`per-task-verify` keep their existing mock-pass semantics. Once abstention
shipped, the repo's own gate profile moved off `auto` to an explicitly approved value
(`standard`), closing `dec-20260804-001`'s deferred baseline-profile decision.

**As built (2026-08-10).** Shipped as designed, across three fix rounds (`dec-20260809-004`,
`dec-20260809-005`, `dec-20260810-002`, `dec-20260810-003`) correcting the abstention
mechanism's exact recording site. PR #393.

### Phase 268 — Conduction drift counter for `cadence doctor`/`status` (#394)

**Objective.** `conduction-reachability` (phase 251) answers a point-in-time capability
question ("can this repo conduct a real finding") but nothing answered the trend
question ("has it, lately") — exactly how 263 settles accumulated under mock with zero
escalation before the v1.54 audit caught it. Derive a read-only streak counter from the
SUMMARY corpus (consecutive settles with no non-mock verifier identity in provenance),
surface it in `cadence doctor`/`status`, and escalate severity by streak length.

**As built (2026-08-10).** Shipped as designed. PR #394.

### Phase 270 — Fix demo-test-gutting coverage-scheme regression (rec-20260810-001) (#396)

**Objective.** `examples/demo-test-gutting/run-demo.sh`'s post-init config patch never
set `verification.coverageScheme`, so it inherited phase 239's fresh-init default
(`'phase-qualified'`) while its fixtures use bare `AC-N` tokens — every AC showed "has no
linked test" at both the buggy-code and redemption steps, masking the demo's actual
thesis (an assertion-mode gutted test caught by the coverage gate). Set
`coverageScheme:'bare'` in the script's post-init patch, mirroring
`packages/core/src/tutorial/fixtures.ts:47`'s existing immunization for the same reason.

**As built (2026-08-10).** Shipped as designed. New end-to-end test
(`packages/core/tests/integration/demo-gutting-coverage-scheme.test.ts`) spawns the real
script; caught a real CI-only bug during review (the test relied on ambient git
identity, absent on CI runners) fixed with an explicit `GIT_AUTHOR_*`/`GIT_COMMITTER_*`
env before merge. PR #396.

### Phase 271 — Pre-release record integrity: roadmap/milestone currency (#397)

**Objective.** Close the roadmap-currency doctor warning and the milestone-status
desync so main's own planning records are honest before v1.56.0 cuts, per
`docs/handoffs/HANDOFF-v1.56-release-closeout.md`'s Phase Q.

**As built (2026-08-10).** Shipped as designed. PR #397.

### Phase 272 — `assurance-record.ts` correctness pass (#399)

**Objective.** Fix a raw NUL byte in `assurance-record.ts` that made the file
grep-classify as binary, add a regression guard against recurrence, resolve the
`deriveAssuranceRecord` weak-classification docstring/code mismatch, and record a
decision on rec-20260808-007's deep-verify/per-task-verify provenance exclusion —
an encoding and correctness pass, not a schema or behavior change.

**As built (2026-08-11).** Shipped as designed. PR #399.

### Phase 273 — Resume warns on dangling `lastHandoff` pointer (#403)

**Objective.** `locateFreshestHandoff` silently fell back to a freshest-by-
`generated_at` glob whenever `state.json`'s `session.lastHandoff` named a
`SESSION-*.md` file that no longer existed, with zero signal to the caller that
the pointer was dangling. Investigated rec-20260811-009's claim that the
fallback picks lexicographically-last rather than most-recent and found it did
not match the code — the real defect was the missing signal, not the ranking.
Added a warning surfaced when resume serves a fallback doc instead of the
pointer's actual target.

**As built (2026-08-11).** Shipped with one scope amendment: AC-3 ("full test
suite passes") was removed post-BUILD as an unencodable, command-output-shaped
process claim — no test assertion can prove "the suite exits 0" without being
either circular or a comment-only mention. PR #403.

### Phase 274 — Unobservable-criteria classification for deep-verify honesty (#405)

**Objective.** Added a settle-time classifier recognizing when an AC's
satisfaction condition falls outside deep-verify's observable surface
(`{acs, tests, diff, files}`) — most commonly because the AC's Then-clause makes
`SUMMARY.md`/`SUMMARY.json` content itself the verification target, which is
circular since that artifact does not exist until after the very settle that
would check it. Wired into deep-verify's offender/refusal path and the
force-used honesty report as a new `unobservable` verdict state (D-G,
`dec-20260812-004`, superseding `dec-20260812-001`) that is reported but never
rolls up as `pass` and never blocks settle on its own.

**As built (2026-08-12).** Shipped across six independently-found amendments
during build/review: a real coverage-scanner dedup bug that hid same-file,
same-AC-token assertions from deep-verify (filed as `rec-20260812-004`), a
too-narrow negation-detection span that risked a false `unobservable`
verdict, and several DRAFT `files:`-line precision fixes needed for
deep-verify's diff to actually see this phase's own new test files. PR #405.

### Phase 275 — Deep-verify/per-task-verify provider provenance excluded from assurance rollup (#407)

**Objective.** Closed rec-20260808-007's provenance gap (v1.57's Phase V):
`deep-verify` and `per-task-verify` persisted no verifier-provider identity into
`SummaryZ.gates[]` at all, unlike `code-review`/`security-audit`. Added a
structurally separate `observedProvider`/`observedModel`/`taskId` field set to
`GateProvenanceZ`, distinct from the existing `provider`/`model` fields, so
per-task verifier identity is recorded without feeding into the assurance
rollup.

**As built (2026-08-13).** Shipped as designed. PR #407.

### Phase 276 — Pre-phase-102 recommendation archive backfill (#418)

**Objective.** Backfilled the pre-phase-102 recommendations that already
carried terminal status into the archived bucket via the existing CLI (zero new
code), and recorded the archiveReason-fidelity decision for the backfill.

**As built (2026-08-13).** Archived 21 of the 22 candidates. The 22nd
(`rec-20260701-001`) had `status: converted` but no `shippedRef` — it was
never actually promoted to `shipped` after conversion, unlike the other 21,
so it was correctly excluded from this backfill and left as-is. PR #418.

### Phase 277 — `cadence doctor` check: recommendation-archive-currency (#419)

**Objective.** Added a deterministic, warning-only `cadence doctor` check that
no recommendation in the active ledger array carries a terminal
`shipped`/`rejected` status without being archived — the invariant phase 276's
backfill restored — following the `roadmap-currency`/`release-currency` house
pattern.

**As built (2026-08-13).** Shipped as designed, with AC-3's wording corrected
during implementation (a missing `recommendations.json` legitimately falls
through to the zero-offenders `ok` path, not `indeterminate`, matching
`checkConductionDriftStreak`'s own precedent) and one regression test added
by the whole-branch review before merge. PR #419.

### Phase 278 — `cadence demo` + progressive-disclosure onboarding stages (#421)

**Objective.** Shipped a non-interactive `cadence demo` refuse-then-succeed
command reachable from a bare `npx` invocation, plus a minimal
progressive-disclosure onboarding-stage system gating `cadence help`/`start`
visibility, while keeping `cadence tutorial` working via a redirect notice.

**As built (2026-08-14).** Shipped as designed. PR #421.

### Phase 279 — Dispatch policy engine (#428)

**Objective.** Gave `config.subagentPolicy` and `config.modelPerClass` — fully
schema'd, defaulted, and live in `.cadence/config.json`, but with zero
consumers anywhere in `packages/core/src` — their first reader: a pure
classifier computing `{ execution, modelClass, model, reasons[] }` per task,
threaded read-only/advisory through `cadence dispatch plan`'s JSON output and
the dispatch packet.

**As built (2026-08-14).** Shipped as designed. PR #428.

### Phase 280 — Dispatch contract: record-time boundary/redundancy enforcement (#429)

**Objective.** Made the dispatch contract enforceable at the moment a task
outcome is recorded, closing rec-20260718-003/-004/-005: stop-conditions as a
machine-readable DRAFT field, boundary+redundancy checks with a real block path
at record time (not just settle), and side-channel documentation for the
AskUserQuestion gap.

**As built (2026-08-15).** Shipped as designed. PR #429.

### Phase 281 — Close the `cadence done` bypass hole (rec-20260815-002)

**Objective.** `cadence done <id>` is documented as a shortcut for `cadence build
task <id> --status=DONE` but called `recordTaskOutcome` directly, bypassing
three gates `build task` runs via `buildTaskService`: the per-task-verify
gate, the record-time boundary/redundancy check (phase 280), and the
pre-existing unknown-task-id guard (Phase 29.8; carried into `buildTaskService`
by phase 58's MCP-surface extraction). Route `done` through
`buildTaskService` so it is a true alias carrying identical guarantees, per
decision `dec-20260815-005` (D-N). The gap predates v1.60.0's dispatch-contract
release (per-task-verify was already unguarded before phase 280; phase 280
layered the boundary/redundancy gap on top) — v1.60.0 shipped before this fix
landed, so the gap is present in a released version pending the next release.

### Phase 282 — Coverage scanner dedup ordering + walk-order determinism (#435)

**Objective.** Made the coverage scanner (`packages/core/src/verify/coverage.ts`)
return the same answer for the same input every time, fixed the per-file dedup
so a qualifying occurrence is never shadowed by an earlier non-qualifying one,
and made `verify coverage --explain` agree with the gate it explains.

**As built (2026-08-16).** Shipped as designed. Independent review later found
two host-cli deep-verify verdicts (AC-2, AC-4) had come back `pass:false` and
were `--force`-overridden; see phase 284's reconciliation. PR #435.

### Phase 283 — Bypass-aware assurance grading (#437)

**Objective.** A settle whose gates were bypassed, or whose real verifier
failed ACs that `--force` overrode, must not be gradable as
`assurance.overall: 'strong'` — `deriveAssuranceRecord` previously read
`acResults` only, which by settle time already recorded `pass:true` for a
`--force`-overridden AC, making a forced settle over real failures
indistinguishable from a clean one (measured against phases 272 and 282, both
of which had graded `'strong'` over recorded `gateBypasses` and real host-cli
`deepVerify` failures).

**As built (2026-08-16).** Shipped as designed. PR #437.

### Phase 284 — Reconcile phase 282's AC-2/AC-4 verifier record (#444)

**Objective.** Reconciled phase 282's historical record: two host-cli
deep-verify verdicts (AC-2, AC-4) had come back `pass:false` and were
overridden with `--force`, but 282's own As-built amendment blocks showed
independent reviewers had already found and corrected both underlying issues
in ways the verifier's judgement didn't reflect. Determined from the artifacts
that both were substantively delivered, amended the record accordingly (never
rewriting `282-01-SUMMARY.json` directly), and filed the systemic
amendment-vs-verifier gap this revealed — a legitimately amended AC has no path
back to deep-verify — as a recommendation.

**As built (2026-08-20).** Shipped as designed. PR #444.

### Phase 285 — `verify coverage --explain` no longer double-qualifies an already-qualified AC id (rec-20260816-001) (#450)

**Objective.** Under `verification.coverageScheme: 'phase-qualified'`, passing
an already-qualified `--explain` argument (e.g. `282-01/AC-4`) previously
caused the active draft's qualifier to be prepended a second time, producing a
search token that could never match, silently and at exit 0. Per D-X
(`rec-20260816-001`), normalized an already-qualified argument to its bare form
with a stderr notice, matching the existing Quiet Fallback precedent in the
same function.

**As built (2026-08-20).** Shipped as designed. Whole-branch review found the
opposite-direction failure too: a naive unconditional strip down to an empty
string produced a false SATISFIED at exit 0 via an empty-pattern match — worse
than the bug this phase set out to fix. The shipped fix refuses that case
outright rather than searching it. PR #450.

### Phase 286 — Glob-expand boundary `files:` patterns (rec-20260815-005) (#453)

**Objective.** A `files:` entry containing a wildcard must match the files it
describes, in both `warn` and `block` mode. `runBoundaryCheck`
(`packages/core/src/checks/boundary.ts`) compared `declaredFiles` to
`touchedFiles` via exact `Set` membership — no glob library existed in
`packages/core`'s dependencies — so a wildcard boundary entry was silently
unmatchable. Added glob expansion to the boundary check.

**As built (2026-08-21).** Shipped after four real (non-mock) deep-verify
refusal rounds during settle, each closed by strengthening evidence rather
than arguing with the verifier: real negative-case/broadened-snapshot tests,
a byte-identity re-derivation via a scoped `git stash` round-trip to prove
pre/post-change snapshots, an in-place AC-2 amendment from a
procedure-shaped claim to an invariant-shaped one (`dec-20260821-002`,
snapshot files replaced by explicit `toEqual()`), and a direct structural
test for AC-5's zero-match isolation. Full suite re-verified clean after each
round. PR #453.

### Phase 287 — Assurance grade excludes empty-diff-only gates from earning strong (#457)

**Objective.** Fixed `deriveAssuranceRecord` so a settle whose only non-mock
verifier signal is `providerSelection: 'empty-diff'` — a provider call that
structurally could not judge anything because its diff was empty — cannot earn
`assurance.overall: 'strong'` alone, while a settle with a genuinely-configured
non-mock gate present alongside an empty-diff one still can. Closed the gap
between phase 263 (gates learned to tag empty-diff) and phase 283 (the grade
learned to read bypasses) that
`docs/handoffs/HANDOFF-verifier-honesty-verify-premises.md` identified.

**As built (2026-08-21).** Shipped as designed. PR #457.

### Phase 288 — Zero-AC drafts fail loud instead of passing every gate vacuously (#460)

**Objective.** A DRAFT whose `## Acceptance Criteria` section is non-empty but
yields zero parsed `### AC-N` blocks (e.g. a non-numeric heading like
`### AC-K1:`) previously parsed silently to an empty AC array that
structural-verifier, test-coverage, evidence-floor, and other gates all
vacuously passed. Made that case fail loud instead.

**As built (2026-08-21).** Shipped as designed. PR #460.

### Phase 289 — Dispatch write authority: `CADENCE_READ_ONLY` structurally enforced at the store's write layer (rec-20260822-003, rec-20260822-004) (#463)

**Objective.** A sub-agent instructed to be read-only must be structurally
unable to mutate the intelligence ledger. Enforced a `CADENCE_READ_ONLY`
env-gated refusal at the intelligence store's write entry points (D-AH), left
the three read-only investigation commands (`context`, `recommend`, `inspect`)
and `recommendation list`/`next` untouched (D-AI), documented the
`settings.json` env-scoping mechanism's add/update-live-but-delete-sticky
quirk (D-AJ), and updated the dispatch packet's prose to claim only what's
actually enforced (D-AK).

**As built (2026-08-22).** Shipped as designed. PR #463.

### Phase 290 — Packs slice 1: manifest resolve and validate, zero behavioral effect (#467)

**Objective.** Added a `PackManifest` schema, a `resolvePacks()` resolver, and
a `cadence doctor` check reporting whether each enabled pack resolves — with
zero behavioral effect on gate computation. Proves I-1/I-2/I-4a from
`docs/packs-design.md` without touching `gatesFor`/`effectiveGateSet`'s output
for any existing fixture.

**As built (2026-08-22).** Shipped as designed. PR #467.

### Phase 291 — Packs slice 2: `skillAudit.required` contribution with provenance (rec-20260822-010) (#468)

**Objective.** Made a pack's `skillAudit.required` a real, behavioral
contributor to `runSkillAuditCheck`'s `effectiveRequired` set, with
per-requirement provenance (`config`/`draft`/`pack:<id>`) recorded in
`SUMMARY.json` (D-AS). First slice where a resolved pack does anything — so
`cadence doctor`'s `packs` check also escalated from warning to a hard
settle-time refusal for an enabled-but-unresolvable pack, per
`dec-20260822-025`'s two-phase D-AR plan reaching phase two.

**As built (2026-08-22).** Shipped as designed. PR #468.

### Phase 292 — Packs slice 3: tighten-only gate-profile deltas via `effectiveGateSet` (rec-20260822-011) (#469)

**Objective.** Make a pack's declared `gates[].add` deltas actually enforce:
union pack-contributed gates into `effectiveGateSet()`'s output at every real
call site (not just resolve them), reflect enabled packs' contribution in
`cadence config explain`'s current-tier row while the tier×profile matrix
table stays raw, and regression-test that a non-additive manifest shape is
rejected at parse time — completing Packs Slice 3 per `docs/packs-design.md`
§4b/§7 and rec-20260822-011.

**As built (2026-08-23).** Shipped with two as-built DRAFT amendments from the
whole-branch review: the `config explain` AC's assumed second current-tier
rendering does not exist (the divergence surfaces via the
`packs-augment-current-tier` warning instead), and T1–T3's `files:` lines were
corrected after `cadence build task`'s boundary gate refused on real drift.
PR #469.

### Phase 303 — Changeset-existence coverage tests survive release consumption (rec-20260916-002) (#496)

**Objective.** Phase 300's and phase 301's coverage-token tests each satisfied
their meta-AC (under `coverageMode: assertion` + `coverageScheme:
phase-qualified`) with a bare `existsSync('.changeset/<name>.md')` assertion —
a release's `changeset version` step deletes consumed changeset files, so the
very next release would have permanently redded both tests. Extracts a shared,
pure `changesetEvidencePresent` helper (`packages/core/tests/support/
changeset-evidence.ts`) that passes when either the changeset file still names
the package, or — post-consumption — `packages/core/CHANGELOG.md` contains a
discriminator string pinned per fix and verified (by live grep during
drafting) to have zero pre-existing hits, so the fallback stays meaningful
rather than hollow.

**As built (2026-09-16).** Shipped with two as-built DRAFT notes: T2's literal
"delete the changeset files" check could only half-simulate a release, so it
was verified equivalently instead; and creating phase 303's own directory
tripped `phase271-record-integrity`'s 10-phase drift bound, so this phase added
its own ROADMAP/MILESTONES entries (not a 293–302 backfill). PR #496.

### Phase 304 — `profileRemediationHint` enumerates reachable cells via `effectiveGateSet`, packs-aware (#498)

**Objective.** Phase 302 made `assessGateReachability`'s profile-blocked
verdict pack-aware, but `profileRemediationHint` (`doctor/run.ts`) still
hardcoded each gate's reachable profile×tier cells as a two-branch prose
string derived from raw `DELTAS` only, so a pack-added gate reachable at a
cell absent from `DELTAS` still got remediation text pointing at the old
cell. Replaced the hardcoded branches with a dynamic enumeration of
reachable cells across all 3 profiles × 3 tiers via `effectiveGateSet`,
packs-aware end to end.

**As built (2026-09-16).** Shipped as designed. PR #498.

### Phase 305 — `settle run --deep`'s host-cli child no longer advances the state revision (issue #500) (#503)

**Objective.** Fixed GitHub issue #500: a project with CADENCE's own Claude
Code hooks installed could never commit `settle run --deep`, because the
`host-cli` verifier's spawned `claude -p` child fired the project's
`UserPromptSubmit` hook, which bumped `session.tokenUtilization` through the
revision-checked `commit()` path and advanced the on-disk revision out from
under settle's own end-of-run commit. Moved `tokenUtilization` onto the same
revision-exempt `bumpSessionCounter` path phase 194 already used for
`subagentSpawns`, clamped to its `[0, 1]` schema range — the same class of
gap as issue #234, left behind because phase 194 didn't touch this counter.
A broader hook-wide no-op for verifier children was considered and rejected
as depending on an unverified environment-passthrough premise; filed as its
own recommendation instead.

**As built (2026-09-17).** Shipped as designed. PR #503.

### Phase 306 — Walkthrough `node --test` summaries read the Node 24 spec reporter (#502)

**Objective.** `cadence tutorial`/`cadence demo` echoed a one-line
`node --test` summary through a private `showTestRun` helper that only
recognized Node 22's TAP-style count lines (`# tests N`); Node 24 emits its
spec reporter instead (`ℹ tests 1`), so both walkthroughs printed
`(no test files found)` for a run that actually passed — `build-test-must-pass`
was unaffected since it gates on exit code, but the visible summary was
false, reproduced on Windows under Node 24.20.0. Extracted one shared, pure
summary parser recognizing both the `#` and `ℹ` count-line prefixes, and
changed the unrecognized-summary fallback to say the summary couldn't be
read rather than asserting no test files existed. Corrects the premise
`rec-20260916-005` was filed under during phase 305, before the root cause
was found.

**As built (2026-09-16).** Shipped as designed. PR #502.

### Phase 307 — Settle review diff covers the phase's committed range (issue #501) (#504)

**Objective.** Fixed GitHub issue #501: settle's shared `ctx.diff()` was
`git diff HEAD` (uncommitted changes only), so any phase whose tasks were
committed as they landed handed `deep-verify`/`code-review`/`security-audit`
a diff missing its own implementation, and every AC was rejected. Changed
the diff basis to `git diff <merge-base> -- <declared files>`, resolved
against `origin/<integrationRef>` then the local ref (the same order
`boundary-scan` already uses), falling back to today's `HEAD` diff with a
loud stderr notice when no base resolves inside a git work tree, and staying
empty with no notice outside one. Added notices for two further
silent-empty paths (a resolved-but-empty merge-base diff; a git failure
while diffing) and, per the issue's second ask, made a `deep-verify` refusal
print the diff byte count and declared-file count it was given. The
build-time per-task diff in `gates/build-context.ts` stays on `HEAD` by
design, since it runs before a task's work is committed.

**As built (2026-09-17).** Shipped as designed. PR #504.

### Phase 308 — `doctor`'s Codex hooks check verifies completeness, not just existence (#510)

**Objective.** `cadence doctor`'s `checkCodexHooks` reported `.codex/hooks.json`
as fully managed on a single `_managedBy: "cadence"` marker anywhere in the
document — the same existence-only gap phase 295 had already fixed for
`checkHostHooks` (Claude Code). Gave `checkCodexHooks` the same completeness
check, verifying every hook entry `host-codex`'s installer actually writes
(`SessionStart`, `UserPromptSubmit`, `PreToolUse`/`PostToolUse` matched on
`^apply_patch$`, `Stop`, `SubagentStop`) is present rather than inferring
from one marker, moved the expected-hook list into
`@thomas-powers-jr/cadence-host-toolkit` as the shared source of truth
between the installer and the doctor check (mirroring phase 295's
`CLAUDE_CODE_EXPECTED_HOOKS` pattern), and added a drift test pinning the
installer's and core's independently-held copies against each other.

**As built (2026-09-17).** Shipped as designed. PR #510.

### Phase 309 — `cadence resume` no longer silently serves a stale handoff (rec-20260917-001) (#511)

**Objective.** `locateFreshestHandoff()` returned `state.json`'s
`lastHandoff` pointer unconditionally whenever the file existed on disk,
rather than ranking it against the `SESSION-*.md` glob by `generated_at` —
so `cadence resume`/`resume --list` could silently serve a stale handoff
when a newer session doc landed (e.g. merged from another branch) without
that checkout's local, gitignored pointer being rewritten. Made
`locateFreshestHandoff()` rank the pointer against the glob and return the
newer doc when one exists, naming the superseded pointer in the result's
`supersededPointer` field; a fresh or tied pointer is still preferred with
no false notice.

**As built (2026-09-17).** Shipped with two recorded bypasses: `test-coverage`
via `--allow-missing-coverage`, and `evidence-floor:AC-6` via
`--evidence-floor-bypass` for a process/pipeline claim with no single
asserting unit test, independently re-run green three times this session.
PR #511.

### Phase 310 — DRAFT frontmatter parser rejects CRLF line endings (#512)

**Objective.** `parseDraftMd` failed a DRAFT.md saved with `\r\n` line
endings with a misleading "missing frontmatter" error instead of parsing it
— a real trap for a DRAFT authored or rewritten on Windows. Normalized CRLF
line endings before parsing so a CRLF-saved DRAFT parses field-for-field
identically to its LF equivalent, with no stray `\r` left in any string
field, while a genuinely malformed frontmatter delimiter (regardless of line
ending) still throws the existing `CadenceError`.

**As built (2026-09-17).** Shipped as designed. PR #512.

### Phase 311 — `--allow-skill-audit-miss` records the bypass in `SUMMARY.gateBypasses` (rec-20260917-004) (#515)

**Objective.** `--allow-skill-audit-miss` let settle proceed past a missing
required skill but left the bypass visible only on ephemeral stderr —
`skill-audit` is dispatched outside the Phase 44.1 gate registry and isn't a
`Gate` enum member, so it produced no `gates[].skipReason` entry and
`anomalyToGateBypass` had no case for it either. Added a direct
`gateBypasses` push mirroring the existing `pack-resolution` precedent
(`services/settle.ts`), so a bypassed settle now records exactly one
`skill-audit` entry (gate, flag, reason, `severity: 'warn'`) in
`SUMMARY.json` alongside the pre-existing stderr notice, and updated
`docs/cli.md`/`docs/reference/commands.md` to match.

**As built (2026-09-17).** Shipped as designed. PR #515.

### Phase 312 — `cadence/core-skills` declares `phase-build` as a required skill (rec-20260917-007) (#516)

**Objective.** Made `cadence/core-skills` declare
`skillAudit.required: ["phase-build"]`, its first behavioral contribution
beyond a commands-only manifest, producing the corpus's first non-empty
`skillAudit.provenance` (`[]` across all 322 prior settle records) now that
phase 295 fixed the `Skill`-tool matcher phase 294 was blocked on. Proved
both the refusal and bypass paths against the real committed manifest
rather than a synthetic fixture, and documented that
`state.skillAudit.invoked` is checkout-scoped, append-only telemetry
(`rec-20260917-006`) — the requirement proves a skill appears in a
checkout's history, not that this phase's own settle invoked it.

**As built (2026-09-18).** Shipped as designed. PR #516.

### Phase 313 — `systematic-debugging` skill gated on the assumption ledger (rec-20260918-002) (#519)

**Objective.** Shipped `.claude/skills/systematic-debugging/SKILL.md`: a
debugging discipline whose hypotheses are recorded as `cadence assumption`
rows tied to one anchor recommendation, with its conclusion step gated on
`cadence assumption list --filter-rec <id> --filter-status open --format
json` coming back empty — giving the assumption ledger (`open | validated |
rejected`, previously zero callers anywhere in `.claude/`) its first
consumer and making a debugging session's trail inspectable after the fact.
The skill's conclusion is gated on a ledger query the skill itself honors,
not an engine-enforced refusal the way settle refuses a phase — that
distinction is stated explicitly, not glossed.

**As built (2026-09-18).** Shipped as designed. PR #519.

### Phase 314 — Hook shim subprocess spawns pass through the payload's cwd (rec-20260918-003) (#524)

**Objective.** Both host adapters' hook shims (`host-claude-code`,
`host-codex`) spawned `cadence hook <event>` without an explicit `cwd`, so the
child inherited the shim's own `process.cwd()` — observed live in phase 313,
where a Skill-tool invocation inside a worktree was recorded into the primary
checkout's `.cadence/state.json`, making `skillAudit.required` effectively
unresumable inside a worktree without a manual `cadence hook skill-invoke`
workaround. Both shims now extract `cwd` from the parsed stdin payload and pass
it to `spawn()`, falling back to the shim's own `process.cwd()` when the field
is absent or names a directory that no longer exists, and print a one-line
stderr notice when the payload's `cwd` exists and differs from the shim's — the
empirical signal for whether Claude Code's hook subprocess cwd follows a
worktree, a question deliberately left open rather than settled from ambiguous
documentation.

**As built (2026-09-18).** Shipped as designed; the bug was hit and worked
around live during this phase's own build via the documented
`cadence hook skill-invoke` workaround. The phase's own new directory also
tipped the pre-existing roadmap-currency drift test past its 10-phase
threshold, resolved by the separate ROADMAP/MILESTONES backfill PR #523 —
the drift pattern phase 320 later addressed. PR #524.

### Phase 316 — Checkpoint handoff schema reconcile, version-gated (#531)

**Objective.** Checkpoint arc Phase 1.5: the private `packages/checkpoint`
validator required eight sections while `cadence handoff`'s generator emitted
six, so every real SESSION doc failed validation (`SECTION_MISSING` on
`Acceptance criteria touched` and `Open decisions`). Implemented the operator's
D-BI hybrid as version-gating on the frontmatter `cadence_handoff:` field: the
generator moves to `cadence_handoff: 2` and emits a required `## Open
decisions` section; v1 docs validate against the frozen six-section list; v2
docs and docs with no frontmatter validate against the new list; `Acceptance
criteria touched` becomes optional; an unsupported version returns
`HANDOFF_VERSION_UNSUPPORTED`. Two drift tests (renderer headers vs. the
validator's v2 list, and an AC-id grammar corpus across core, types, and
checkpoint) keep the two sides from diverging silently. Declared tier
`complex` so `deep-verify` and `code-review` actually fire.

**As built (2026-09-24).** Shipped as designed, with one build-time DRAFT
amendment (T5 also allowlisted the new handoff doc in
`npm-scope-sweep.test.ts`). A first settle attempt was
refused by a mock-fallback `code-review` flagging `console.log` in a committed
handoff doc; the re-run settled at tier complex with real `deep-verify` and
`code-review` via Codex (host-cli). Per-task review fixed an AC-id regex gap
(a stray closing `**` accepted by checkpoint but rejected by core and types)
before settle. The version-downgrade vector and other Phase 3 preconditions are
recorded in `docs/checkpoint/REPORT-checkpoint-phase-1.5.md`. PR #531.

### Phase 317 — Hook blocks delivered as per-event JSON decisions on stdout, exit 0 (rec-20260925-001) (#541)

**Objective.** Every `ok: false` a CADENCE hook handler returns is now
delivered to the host as a per-event JSON decision on stdout with exit `0`
(`dec-20260925-001`) — `PreToolUse` `permissionDecision: "deny"` and top-level
`decision: "block"` for `Stop`/`SubagentStop` — replacing the
`process.exitCode = 2` transport that checkpoint Phase 0.4a proved collapses to
a non-blocking `1` on Windows when a hook is spawned through `powershell.exe`.
Adds a `cadence doctor` `hook-transport` check, a Windows PowerShell
full-chain fixture, and Codex relay tests. `SubagentStop`'s block shape is
pinned by a direct unit test as a scope choice; Claude Code's real-host path
became reachable with phase 318, and Codex's gap is tracked as
rec-20260926-003.

**As built (2026-09-26).** Shipped with as-built DRAFT notes (stale-scope test
fixtures now built from the exported `STALE_NPM_SCOPE` sentinel; two docs still
describing hook blocks as exit 2 corrected). `deep-verify` ran on host-cli
(Codex); the in-loop `code-review` timed out and fell back to mock, recorded as
skipped/abstained, so the code review of record is a manual Codex whole-branch
review plus fresh-context Opus per-task reviews. Both `draft new` and `settle`
ran with `--allow-phase-collision` — the only claimant was the stacked 318
worktree, which inherited 317's phase directory through git history — a
bypass recorded only in the merge commit body, not in `SUMMARY.json`. PR #541.

### Phase 318 — Forward subagent `agentId`/`agentType` through Claude Code hook routing (rec-20260926-001) (#540)

**Objective.** `host-toolkit`'s `routeHookEvent` extracted `agentId`/`agentType`
from Claude Code's snake_case `agent_id`/`agent_type` but copied only
`files`/`skill` into the translated stdin, so core's `cadence hook` (camelCase
only) always saw `ctx.agentId === undefined` — silently disabling
`handleSubagentStart`'s baseline snapshot and "do not redo" nudge, per-subagent
`touchedFiles` tracking, and `handleSubagentResult`'s `SubagentStop` safety net
in both `warn` and `block` mode. The adapter's translation step now copies both
fields, and `host-claude-code` declares `agentIdentification: true`. Codex's
agent-identity gap stays a separate recommendation (rec-20260926-003).

**As built (2026-09-27).** Shipped as designed. Settled with all four ACs on
executed evidence (assurance `mixed`; no AI gate in the gate set);
independent review was a manual Codex whole-branch review plus Opus
per-task reviews, both recorded in the phase directory. PR #540.

### Phase 319 — host-cli launches npm-installed CLIs on Windows without a shell (rec-20260926-005) (#543)

**Objective.** `host-cli-client.ts`'s `realSpawn` called `spawn(bin, args)`
with no shell, so on win32 a bare `codex` (npm's `codex.cmd` launcher) failed
`ENOENT` and `codex.cmd` threw `EINVAL`, both surfacing as a loud fallback to
`mock` — the documented `CADENCE_HOST_CLI_BIN=codex` workflow never produced a
real review on Windows. The configured bin is now resolved on win32 inside the
real spawn seam only, launching an `.exe`/`.com` directly or running an npm
`.cmd` launcher's JavaScript target with Node — never `shell: true` — while
family inference, the self-invocation guard, and error messages keep using
the configured bin.

**As built (2026-09-27).** Shipped with an operator-approved AC-1 amendment:
the T2 independent review proved a PATHEXT-ordered first match regressed the
default `claude` bin versus pre-319 `spawn`, so resolution is two-pass
(`.com`/`.exe` across every PATH directory first, then `.bat`/`.cmd` by PATH ×
PATHEXT); the cwd and relative PATH entries are never searched, and non-npm
launchers whose targets escape the shim directory are refused. Settled with
`deep-verify` on real Codex via host-cli and `build-test-must-pass` bypassed
via `--allow-failing-build` (recorded in the SUMMARY's gate provenance; the
settle commit cites rec-20260927-003). PR #543.

### Phase 320 — Settle names a missing roadmap entry (rec-20261004-001) (#546)

**Objective.** Stop `.cadence/ROADMAP.md` and `.cadence/MILESTONES.md` from
silently falling behind settled phases: no step of the loop read or wrote
either file, and `cadence doctor`'s warn-only `roadmap-currency` check keys on
a 10-phase max-drift that cannot see in-range gaps. Without auto-generating
roadmap prose (phase 259), adds a best-effort, non-blocking stderr notice at
successful settle naming the settled phase's missing entries, checklist lines
in the `phase-build` and `release-cut` skills, a one-off backfill of phases 314
and 316–320 plus the stale `(in progress)` markers on 292 and 303, and a repo
record-integrity test requiring both entries for every on-disk phase numbered
314 or higher.

**As built (2026-10-04).** Shipped with as-built DRAFT notes: the
MILESTONES.md `Phase 292` bullet's stale `(in progress)` marker was fixed too;
the per-phase test requires entries only for settled phases (a directory
holding a `-SUMMARY.json`), since requiring them from `draft new` onward would
turn every mid-build re-verification red (independent review finding); the
phase also committed its own diagnosis — the first `cadence assumption` rows —
which retired a test premise that this repo had none; and decimal-slug
phases (`23.1-x`) are checked as their integer phase, a recorded limitation
since none exist today.

### Phase 321 — Pin brace-expansion past its advisories and time-box the unpatched braces exception (#547)

**Objective.** Made the required `security-success` check green again after
high-severity denial-of-service advisories left
`scripts/check-audit-exceptions.mjs` failing PRs independent of their
changes: `main`'s last Security run (2026-09-28) was green; Dependabot PR #545
(2026-10-02) failed on `GHSA-qhr7-859c-m2p7` / `GHSA-6j4f-fj2g-mc7p`
(`brace-expansion`, published 2026-09-29), and by PR #546 (phase 320,
2026-10-04) the audit also reported `GHSA-vfj7-8cjw-p6xm` (`braces`,
published 2026-09-18). All three are dev-only. The stale
`"brace-expansion@5.0.6": "^5.0.9"` override, whose exact-version key
matched nothing once the tree reached the still-vulnerable `5.0.9`, became
the range key `"brace-expansion@^5.0.0": "^5.0.11"`, which cannot rot the
same way. `braces` has no patched release, so it got an operator-approved,
time-boxed exception row instead of a release-tooling major bump right
before a release, and a doc test drives the gate's own `decideAdvisories`
over the real table to prove `braces` is accepted until its expiry while
both `brace-expansion` advisories still fail unless fixed.

**As built (2026-10-04).** The override resolves `brace-expansion@5.0.12`
under `minimatch@10.2.6`; the lockfile diff is limited to `brace-expansion`
lines, and the `brace-expansion@^2.0.0` override is unchanged. The `braces`
row (every path starts at `@changesets/cli` 2.x and ends at
`micromatch@4.0.8` → `braces@3.0.3`) expires 2026-11-18;
unblock is a patched `braces` release or adopting `@changesets/cli` 3.x
(Dependabot #474), which drops `braces` from the tree. One drift from the
plan: `scripts/check-lockfile-overrides.mjs`'s `checkOverrideCoverage` doc
comment named the retired `brace-expansion@5.0.6` key as today's real
committed config, so it was corrected to `brace-expansion@^5.0.0`
(comment-only) and that file joined T1's file list.

### Phase 322 — Idle status, STATE.md and session banner name the latest settled phase (rec-20261004-002)

**Objective.** Stop `cadence status`, `.cadence/STATE.md`, and the
SessionStart hook banner from presenting a stale phase as current: `settle`
returns the loop to IDLE but leaves `state.activePhase` set, and `state.json`
is per-checkout and gitignored (#177) while phases are built and settled in
worktrees, so the primary checkout kept naming the last phase settled *there*
— on `main` at `ec706481` all three surfaces said
`311-skill-audit-bypass-recorded-in-gatebypasses` while phases 312–319 had
merged. Without re-tracking `state.json` or changing `activePhase`'s
semantics or the `--json` contract, on an IDLE checkout STATE.md now reads
`**Active phase:** (none — loop is IDLE)` and keeps the value under
`**Last phase in this checkout:**`, while `status` and the banner name the
latest **settled** phase, derived best-effort from the working-tree phase
directories: the highest-numbered one whose `<id>-SUMMARY.json` carries
`stateAtSettle`, which only a successful settle writes. `status --json`
keeps `activePhase` and adds `lastSettledPhase`. Scope limit: only these
three display surfaces change (the MCP `cadence_status` tool and
`cadence://state` resource reuse them). `cadence handoff`'s `active_phase:`
pre-fill, `cadence resume`, the MCP `cadence://state.json` resource,
`cadence inspect`, and the intelligence context packet still surface the raw `activePhase`
(rec-20261004-007); a checkout stranded in DRAFT/BUILD after
its slice settled elsewhere (rec-20261004-005) and `cadence progress`'s
IDLE path ignoring the milestone and recommendation ledgers
(rec-20261004-006) are filed as follow-ups.

**As built (2026-10-04).** Two refinements recorded as DRAFT As-built
notes. The finder skips an unreadable phase directory and keeps scanning
lower ones; only a missing `.cadence/phases/` yields null. And every
SUMMARY from phases ≤ 195 in this repo, as from any consumer settle on core
before 1.48.0 (#177), lacks `stateAtSettle`, so such histories yield "no
information" rather than a wrong phase; for that case `status` prints
`last phase in this checkout: <activePhase>` and the banner
`Last phase in this checkout: <activePhase>` instead of dropping the value,
matching STATE.md's new `**Last phase in this checkout:**` line. Every
non-IDLE output is unchanged.

### Phase 323 — Post-publish npm verification outlasts registry cache propagation (rec-20260802-005)

**Objective.** Make the Release workflow's post-publish "verify registry"
step a real signal again. The last five `Release` runs, v1.67.3, v1.68.0 and
v1.69.0 among them, went red in `scripts/release-integrity.mjs`'s
post-publish `verifyNpmPackages` (`@thomas-powers-jr/cadence-core is
<previous> on npm, expected <new> … failed after 10 attempts`) although
publish, tag and GitHub Release had all succeeded, so every release was
verified by hand. Phase 218's budget, 10 attempts with a `1000 * attempt`
linear backoff, waited about 45 s, while the registry's Cloudflare edge
serves packuments with `Cache-Control: public, max-age=300`; the pre-publish
`--verify-npm` check can warm that edge copy seconds before publish, and on
the v1.69.0 run `cadence-core` became visible about 180 s after the failure.
The corrected diagnosis (ev-20261007-002) rules out a client fix:
`--prefer-online` was considered and rejected because `npm view` already
hardcodes `preferOnline: true` and so revalidates on every call; the stale
copy is the edge's, and only time helps. The post-publish poll now runs on a
flat 15 s interval for up to 40 attempts (`(40 - 1) * 15 s` = 585 s of
waiting, past `max-age=300`), exported as `POST_PUBLISH_VERIFY_ATTEMPTS` and
`POST_PUBLISH_VERIFY_INTERVAL_MS`, and writes one `release-integrity:` stderr
progress line per miss naming the package, the version seen, the expected
version, `attempt <n>/40` and the elapsed seconds; the final error adds the
elapsed seconds too. The pre-publish check keeps its 3-attempt fast fail
with no progress lines. `docs/release.md` describes the budget, and the
`release-cut` skill stops calling a red verify step a propagation race and
names all five published packages, `host-toolkit` included.
`.github/workflows/release.yml` is unchanged; its stale "three public
packages" comment is left as a follow-up.

**As built (2026-10-07).** Per-task review fixes: a progress line labels an
`npm view` failure as `error: <reason>`, with the reason's whitespace
collapsed to one line and truncated to 200 characters, so a multi-line npm
error cannot flood the run log across 40 attempts; an empty `npm view`
answer prints `<empty>` rather than a blank. The pre-publish path
(`verifyNpmPublished`) is untouched: same 3 attempts, same backoff, same
`npm view` arguments, no progress lines. A doc-content test computes the
documented minutes from the script's exports, so the prose cannot drift
from the code. The whole-branch review found `CLAUDE.md`'s "The Release
Re-Run" entry still excusing a red run as "often an npm-CDN propagation
race" and naming four packages; it now matches the skill (five packages, a
red verify step deserves investigation), and the same test pins it. The
skill's step 6 row for packages missing on npm now distinguishes a run that
completed its full poll (`attempt 40/40` in the log: the gap is real) from
one that stopped earlier.
### Phase 324 — Bump MCP SDK, proxy-addr and source-map-js past audit advisories (rec-20261007-001)

**Objective.** Made the required `security-success` check green again by
fixing rather than excepting. Three advisories published after `main`'s last
green Security run (2026-10-05) failed `scripts/check-audit-exceptions.mjs`
on every PR, first on PR #551 (phase 323, 2026-10-07): `GHSA-jqcg-44mw-7w3h`
(`proxy-addr <2.0.8`, critical, IP spoofing), `GHSA-6qxp-vccf-f47h`
(`@modelcontextprotocol/sdk >=1.12.0 <1.31.0`, high, OAuth client token
leak) and `GHSA-68fv-2mgg-jv7q` (`source-map-js <1.2.2`, high, event-loop
denial of service). Unlike phase 321's dev-only cases, two reach the
published surface: cadence-core's production dependency on the MCP SDK
(`^1.29.0`, resolving 1.30.0) is itself affected and pulls `express@5.2.1` →
`proxy-addr@2.0.7`; core uses only the SDK's stdio transport, so neither is
reachable through CADENCE, but both shipped in every consumer's install.
`source-map-js` is dev-only (`@vitest/coverage-v8` → `magicast`, `vite` →
`postcss`). Patched releases exist for all three, so core's SDK range moved
to `^1.31.0` and the range-keyed overrides `proxy-addr@<2.0.8` → `^2.0.8`
and `source-map-js@<1.2.2` → `^1.2.2` joined `pnpm.overrides` in the
phase 253/297/321 pattern; no exception row was added, and a doc test drives
the gate's own `decideAdvisories` to prove none covers the three ids. The
overrides shape only this repository's lockfile and do not propagate to
consumers, who get the patched SDK through core's new range and the patched
`proxy-addr` when their install re-resolves `express`'s `^2.0.7`; the
changeset says so. Out of scope, deliberately: `@changesets/cli` 3.x
(Dependabot #474, the `braces` exception's unblock), and the stale "only
`ci-success` is required" wording in CLAUDE.md, the `pr-land` skill and
`docs/release.md`, filed as rec-20261007-002.

**As built (2026-10-07).** The lockfile moved only the SDK (to 1.32.1),
`proxy-addr` (to 2.0.8) and `source-map-js` (to 1.2.2); nothing else
re-resolved, and SDK 1.32.1 needed no source changes. The live CI-equivalent
audit after the bump reports only the excepted `braces` advisory
(`GHSA-vfj7-8cjw-p6xm`). Two review findings were filed rather than folded
in. The audit's advisory metadata now lists `>=3.0.4` as `braces`' patched
range, but no 3.0.4 is published (npm latest 3.0.3, last modified
2024-09-18, checked 2026-10-07), so phase 321's "no patched release" row
stands; rec-20261008-004 is the re-check before that row's 2026-11-18 expiry
(rec-20261008-001 and its duplicate -003, which took the range for a
release, are archived). And 13
moderate advisories, below the gate's high/critical threshold, are on record
(rec-20261008-002). The whole-branch review also found this branch's two
evidence ids colliding with PR #551's; they were renumbered to
`ev-20261007-003`/`-004` before settle.

### Phase 325 — Phase 324's changeset test survives release consumption (rec-20261008-006)

**Objective.** Unblocked the v1.69.1 cut. Phase 324's `324-01 / AC-4` tests
read `.changeset/audit-advisories-bump.md` directly, and a release's
`changeset version` step deletes consumed changesets, so the first full
pipeline on `release/v1.69.1` (local commit `2d20edf5`, 2026-10-08) failed
`cadence-core#test` with ENOENT in both. Phase 303 fixed this bug class for
phases 300/301 with `changesetEvidencePresent`; phase 324 did not use it,
and that helper's "the CHANGELOG contains a discriminator" fallback could
not carry 324's stronger "only cadence-core, as a patch" assertion anyway.
Two pure helpers joined `packages/core/tests/support/changeset-evidence.ts`:
`findChangelogEntries` finds the bullet entries of a changesets-generated
`CHANGELOG.md` that contain a discriminator, with their version and change
type, and `synthesizeConsumedChangeset` rebuilds a consumed changeset's
`{ frontmatter, body }` from the published packages' CHANGELOGs. The AC-4
block now reads the changeset while it exists and otherwise synthesizes the
same shape from the five published packages' CHANGELOGs, so the two AC-4
assertions run unchanged in both states and fail (empty frontmatter) when
neither source carries the entry. Test-only, so no changeset (phase 303
precedent), which also keeps the pending v1.69.1 bump valid after a rebase.
Out of scope, deliberately: a repo-wide guard against tests that read
`.changeset/*.md` without a fallback, filed as a recommendation.

**As built (2026-10-08).** The discriminator is the changeset's sentence
"Those overrides shape only this repository's lockfile and do not propagate
to consumers": 0 hits in any package CHANGELOG on `main`, exactly one (core)
on the release tree. Verified in three uncommitted states: changeset present
(7/7), changeset deleted with the `2d20edf5` CHANGELOGs (7/7), and changeset
deleted with `main`'s CHANGELOGs (both AC-4 tests and the new `325-01/AC-2`
test fail on assertions, not ENOENT). The tasks ran inline rather than through
per-task subagent dispatch; one fresh-context whole-branch review came back
clean, and its one hardening nit (an empty discriminator matched every entry)
was taken with a test. Settled with `--deep` through Codex (`host-cli`), all
three ACs passing.

### Phase 326 — Docs name all three required status checks on main (rec-20261007-002)

**Objective.** `main`'s branch protection has required `ci-success`,
`security-success` and `codeql-success` since rec-20260807-002 (2026-08-07),
and `docs/security/audit-exceptions.md` records that list, but nine
operator-facing passages still said or implied that only `ci-success` is
required: three in CLAUDE.md (the "Land via branch + PR" workflow item, the
"CI" enforcement bullet and "The Direct Push"), the `pr-land` skill's
description and opening paragraph, the `release-cut` skill's step 4,
`docs/release.md`'s step 5, and the comments above the `security-success`
and `codeql-success` aggregator jobs, which still said the job "blocks
nothing". The phase 323 session trusted that wording and expected a PR with
a red `security-success` to be mergeable. All nine now name the three
checks, and a second stale sentence in the codeql.yml comment ("once
codeql-success is actually registered") was fixed too. A new doc-content
test, `tests/docs/required-checks.test.ts`, parses the list from
`audit-exceptions.md` (anchored, exactly one match, at least two names),
checks one way that each name is a real workflow job, asserts every passage
(the workflow comments by their "`<job>` is one of main's … required status
checks" claim and the names inside their contexts clause), and runs a
CRLF-safe guard over the six files that splits on blank lines, bare `#`
comment lines and list-item starts, and refuses any chunk naming
`ci-success` as required without the others. Each of those splits was added
after an independent review planted a stale sentence the coarser split
missed; the original workflow-comment drift itself is pinned by the
workflow-comment assertions, not the guard (DRAFT as-built item 5). A resumed session's fresh whole-branch review then found that the
AC-2 tests asserted only through helpers, which the assertion-mode coverage
gate does not credit; each passage test now asserts in its own `it()` body.
The canonical list is deliberately not derived from the workflows'
`*-success` job names: those jobs existed for weeks before they were
registered, which is how the drift started. Docs, skills, workflow comments
and a test only, so no changeset (phase 325 precedent). Out of scope,
deliberately: history that mentions `ci-success` (DESIGN.md, CHANGELOGs,
`docs/handoffs/*`), `ci.yml`, and `release.yml`'s "three public packages"
comment. The same stale "once both checks are actually registered" sentence
in `docs/security/audit-exceptions.md` stays, because the test parses that
file; it is filed as rec-20261009-002.

### Phase 327 — `cadence assurance report`: corpus-wide assurance rollup (rec-20261010-002)

**Objective.** Every settled slice's `SUMMARY.json` carries an account of
how strongly it was verified, but no command rolled those accounts up, so
every portfolio number to date came from a one-off script. The new
read-only `cadence assurance report` (a top-level noun, dec-20261010-001)
walks `.cadence/phases` with phase 261's `walkFilesWithSuffix`, now
exported, and prints the corpus as text, or with `--json` as a
`schemaVersion` 1 shape the text is derived from, optionally windowed with
a numeric `--since <phase>`. Every readable settled record falls into one
of three named categories: un-gradable (no gate provenance, which first
appears at phase 140), gradable but never graded (provenance, no
`assurance` block) and graded. A gate-refused settle and an unreadable file
are their own categories, listed by id or path, and an unreadable file
never fails the report. Measured at `7d96650` (2026-10-10), the corpus is
337 records: 155 un-gradable (phases 2–139), 96 never graded (phases
140–243, including `238-01`, `239-01`, `240-01` and `243-01`, after the
first graded phase 235) and 86 graded (phases 235–326). For graded records
only (dec-20261010-002) it shows the stored grades, the grades re-derived
under today's `deriveAssuranceRecord`, and the delta, without rewriting any
file: stored strong 10 / mixed 74 / unverified 2 become 8 / 76 / 2, as
`272-01` and `282-01` move strong → mixed. Per-gate ran / skipped / not
recorded counts, over the 182 records with provenance, put numbers on the
gaps: `boundary-scan` ran 13, skipped 153 and is not recorded in 16, and
`security-audit` ran in 3 of 182. The provider mix, bypass count and
evidence tally round it out. Tests pin every number against a frozen copy
of the 337 records at `7d96650`
(`tests/fixtures/assurance-corpus/corpus-7d96650.json.gz`, built from
`git show` blobs with each record's text verbatim), never the live tree,
which grows with every settle. The fixture is gzipped (1 MB of JSON, 147 KB
compressed) because settle's code-review gate sends the whole phase diff
uncapped and deep-verify's 256 KB cap would otherwise have cut the test
files that sort after it; as a binary file it shows in the diff as one
line. The report
is descriptive only, with no doctor check, floor or refusal path
(dec-20261010-003), and the generated `docs/evidence/assurance.md` page is
not built here (dec-20261010-004). Out of scope, deliberately and filed:
moving the `summary.ts` and `doctor/run.ts` SUMMARY walkers onto the
exported one (rec-20261010-003), and that generated evidence page with a
staleness check that survives new settles (rec-20261010-004).

### Phase 328 — Fix website dependency advisories and audit the website lockfile in CI (rec-20260802-006)

**Objective.** Cleared the docs site's dependency advisories and closed the CI
gap that let them accumulate. `website/` is its own pnpm project with its own
`pnpm-lock.yaml`, but the required `security-success` check's `audit` job ran
`scripts/check-audit-exceptions.mjs` and `scripts/check-lockfile-overrides.mjs`
against the repo root only, so nothing ever audited it. Measured on
2026-10-13 with the gate's own pinned audit, run in `website/`, the site's
tree carried 1 critical (`GHSA-26w7-cxv4-gfx2`, astro, remote code execution
through AVIF image optimization), 12 high, 11 moderate and 2 low advisories;
the gate would have reported 13 failures. Every one has a release outside its
vulnerable range, so the fix is an in-range refresh plus range-keyed
per-major-line overrides in `website/package.json` (the phase 253/321/324
pattern), and no exception row was added; a doc test drives the gate's own
`decideAdvisories` to prove none covers the 13 ids. Both scripts gain an
optional project-directory argument, resolved by a pure `resolveProjectDir`
that refuses a missing, lockfile-less or out-of-repo directory rather than
falling back to the root, and the `audit` job runs each once more against
`website/`. Neither check needs `website/`'s `node_modules` (`pnpm audit`
reads the lockfile and queries the registry; the override check reads the
lockfile and manifest), so this adds two steps, not an install or a job.
The exceptions table stays single, at the repo root. `website/` is not published and the
scripts are repo tooling, so no published package changes and no changeset is
due (phase 326 precedent). Out of scope, deliberately: the root lockfile's
moderate advisories (rec-20261008-002, the next phase), `@changesets/cli` 3.x
(rec-20261010-007), a `@astrojs/starlight` 0.42 minor bump, `vitest` 5 and
the `docs.yml` action-pin drift (rec-20260805-001).

**As built (2026-10-13).** An in-range `pnpm update` (pnpm 9.12.0) moved
astro to 7.3.8, `@astrojs/starlight` to 0.41.11 (0.42 not taken), typedoc,
typedoc-plugin-markdown and starlight-typedoc, and vitest to 4.1.11; five
overrides, each keyed to the single major line the lockfile holds, cover
`brace-expansion`, `http-cache-semantics`, `js-yaml`,
`postcss-selector-parser` and `smol-toml`. The vitest specifier stayed at
`^4.1.10` because phase 260's test pins one identical specifier across every
workspace including `website/`. The website audit went from 1 critical / 12
high / 11 moderate / 2 low to 0 / 0 / 1 / 0. The one remaining advisory is
the moderate `GHSA-rj75-hqrm-r3gf` (`postcss-selector-parser <7.1.6`), patched
only in a major above the tree's 6.x line and reached through
`@expressive-code/core` → `postcss-nested`; it is left for a later
starlight/expressive-code bump rather than forced by a cross-major override.
`resolveProjectDir` lives in `check-lockfile-overrides.mjs` and is re-exported
by `check-audit-exceptions.mjs`; with no argument both behave as before, and
`check-audit-exceptions.mjs` always reads the exceptions table from the repo
root. `security.yml`'s `audit` job gained the two `website` steps with no new
install or job, and `docs/security/audit-exceptions.md` now says the job
checks both lockfiles against the one table. `check-audit-exceptions.mjs`
still cannot run end to end on Windows (rec-20261004-003), so the PR's Linux
`audit` job is the run of record for the two new steps.

### Phase 329 — Adopt changesets 3.x and retire the braces audit exception (rec-20261010-007)

**Objective.** Landed the substance of Dependabot #474 on a fresh branch
before the `braces` exception (`GHSA-vfj7-8cjw-p6xm`, phase 321) expired on
2026-11-18. After `@dependabot rebase`, #474 was red on `security-success`
and on core tests for a single reason. `@changesets/cli` 3.x no longer pulls
`read-yaml-file` or `js-yaml`, so the `pnpm.overrides` keys
`read-yaml-file@1.1.0` and `js-yaml@4.2.0` resolved nothing, and
`check-lockfile-overrides.mjs` reported them as `unresolved-target`, by
design. The phase bumps the root devDependency to `^3.0.3`, deletes both dead
keys, regenerates `pnpm-lock.yaml`, and retires the braces exception row,
because 3.x drops `braces` from the tree. That empties the exceptions table,
the healthy state per the phase 260/297 precedent. Root devDependency only:
no published package changes and no changeset. Out of scope: the root
lockfile's 13 moderates (rec-20261008-002), Node and pnpm `engines`, and
every override key the checker does not flag.

**As built (2026-10-13).** After the bump, `pnpm why` finds no `braces`,
`js-yaml` or `read-yaml-file` anywhere. The overrides checker passes with 7/7
targets satisfied, and `pnpm audit` shows only the 13 known moderates. A
throwaway `changeset version` under 3.0.3 bumped the five fixed-group
packages in lockstep and left testkit alone, and `extractChangelogEntry`
parsed the new heading. 3.x does write `No changes in this release.` under
fixed-group packages that have no changesets of their own, where 2.x left the
heading empty. The new `phase329-changesets-3x.test.ts` pins the manifest,
the lockfile, the retired row and the unchanged `.changeset/config.json`
(no removed-in-3.x `prettier` key, `@changesets/cli/changelog` resolvable).
The phase 321/324/328 tests that pinned the braces row, or used a non-empty
table as an anti-vacuity guard, were superseded to assert the retired state
against the table's column header rather than deleted. 3.0.3 also declares
`engines.pnpm >=10.0.0` against the pinned `pnpm@9.12.0`. With no
`engine-strict` this is a warning only, so it was left. The now-moot
rec-20261008-004 and rec-20261013-002 are archived.

### Phase 330 — Raise override floors past the 13 root moderate advisories (rec-20261008-002)

**Objective.** Cleared the 13 moderate advisories `pnpm audit` reported
against the root `pnpm-lock.yaml`, re-measured on 2026-10-15: hono 4.13.1
(4), ip-address 10.4.0 (4), qs 6.15.3 (2), fast-uri 3.1.7, vitest 4.1.10 and
`@vitest/mocker` 4.1.10, with nothing high or critical, so the
`security-success` gate never saw them. Eleven of the 13 (hono, qs,
ip-address and fast-uri) sit on cadence-core's production path through
`@modelcontextprotocol/sdk`; only the vitest pair is dev-only. The fix is durable
`pnpm.overrides` floors in the private root `package.json`, each a caret
range at the strictest patched version the audit names, rather than a bare
lockfile refresh that could drift back. Two new keys (`hono@<4.13.7`,
`qs@<6.16.0`), the fast-uri key moved from `<3.1.6` to `<3.1.8`, the
`ip-address@^10.0.0` target raised to `^10.7.1`, and two dev-only keys
(`vitest@<4.1.11`, `@vitest/coverage-v8@<4.1.11`). No published package
changes and no changeset. Out of scope: whether the audit gate should start
reporting moderates on production paths (split out as rec-20261015-001), the
website lockfile's one remaining moderate, and vitest 5.x.

**As built (2026-10-15).** A first probe bumped only the root `vitest` and
`@vitest/coverage-v8` devDependencies; that left a duplicate 4.1.10 for the
six workspace packages declaring `^4.1.10`, so vitest went through overrides
too and every published manifest stayed untouched. After `pnpm install` the
lockfile resolves a single hono 4.13.13 (including the `@hono/node-server`
peer path), qs 6.16.1, ip-address 10.7.4, fast-uri 3.1.8 and a single
vitest / `@vitest/mocker` / `@vitest/coverage-v8` 4.1.12. The overrides
checker passes 11/11 targets and `pnpm audit` reports 0 vulnerabilities of
any severity. The new `phase330-root-moderate-advisories.test.ts` pins the
override targets, the floors per resolved instance, a single distinct
vitest-family version, and the unchanged published specifiers. Against
`origin/main`'s manifest and lockfile its AC-1 test and AC-2 floor test
failed first; the single-version test and the AC-3 preservation check pass
on both trees by design. The fast-uri and ip-address assertions in
`lockfile-overrides-current-state.test.ts` were superseded with comments,
not deleted.

### Phase 331 — Checkpoint statusline sensor and state store (checkpoint Arc A Phase 2)

**Objective.** Built checkpoint Arc A Phase 2
(`docs/handoffs/HANDOFF-checkpoint-phase-2.md`): the sensor and the state
store. Nothing in it can block, inject, or gate.

- **The sensor.** `checkpoint statusline [--] <inner argv>` buffers Claude
  Code's statusline JSON and records a reading to
  `<project>/.cadence/checkpoint/reading.json` through core's
  `atomicWriteText`. Core gained that one public export (D-BR,
  dec-20261013-002), and checkpoint now depends on core at runtime.
- **The reading.** It keeps raw `used_percentage` plus the absolute token
  counts (D-BJ). `null`, absent, and `0` all classify as unknown, and no
  fallback percentage is computed (deferred to Phase 3 by operator choice).
- **Project resolution.** The project is the nearest `.cadence/` above
  `workspace.current_dir` (D-BS as interpreted by the operator on
  2026-10-15). The user-level `~/.cadence` / `CADENCE_HOME` store is
  excluded by realpath.
- **Pass-through.** The inner statusline is spawned with no shell, its
  stdout passes through byte for byte, and its exit code is forwarded.
- **The state store.** `state.ts` accepts CMD-C's seven edges and rejects
  the other 29 ordered pairs of the six states, each with a reason.
  `idle → armed` also refuses an unknown reading. `state.json` is written
  only by `transitionStore`, and nothing outside tests calls it.
- **The installer.** `checkpoint statusline-install --settings <path>`
  wraps an existing `statusLine` command by splicing one string token. It
  refuses non-UTF-8 files, shell syntax, and (on win32) first tokens that
  do not resolve to an `.exe`.

**Measured.** On win32, the wrapper's stdout was byte-identical (62 bytes:
SGR escapes, multibyte UTF-8, LF, no trailing newline) both through Git
Bash and through `powershell.exe -NoProfile -Command`, with and without
`--`. PowerShell 5.1 neither re-encoded the output nor stripped `--`. It
did collapse an inner exit code of 3 to 1 unless the command ends with
`; exit $LASTEXITCODE`. `cadence doctor` and `cadence summary verify-all`
output, and the boundary scan's filtering, were identical with and without
the new state files. Every task got an independent review: the reviews
caught a win32 corrupt-store-as-idle bug, an alias bypass of the
`~/.cadence` exclusion, and lossy UTF-8 transcoding in the installer. The
full record is in `docs/checkpoint/REPORT-checkpoint-phase-2.md`.

**Settled past code review.** `code-review` (host-cli) did not converge:
it reached 7 attempts against a limit of 3. Each of the five real
(host-cli) reviews before the last raised new findings, and all were fixed.
One attempt was a mock fallback after a codex timeout. The settle used
`--allow-code-review-failure`. The operator authorized finding 6 (Windows
ACL loss in core's `atomicWriteText`, `rec-20261016-001`). The flag also
went past finding 7 (inner stdout buffered until exit, now a Phase 3
precondition), which was not authorized beforehand; the operator kept the
settle and had it recorded. The SUMMARY records the bypassed review as a
plain `ran` and grades the phase `strong`. That is a core recording gap,
filed as `rec-20261016-002`, so read the phase as `mixed`.

**Slice 331-02 (2026-10-20).** It fixed 331-01's red CI legs and code-review
finding 7, from measurements (probe PR #573). Claude Code renders a
statusline only once the command exits, so the 250 ms deadline's "inside the
300 ms debounce" rationale was wrong. After a loaded windows-latest runner
missed even 1000 ms (run 39461022835), the operator set a 1500 ms hold
ceiling, kept abandon-with-one-notice, and added a documented
`CHECKPOINT_RECORD_DEADLINE_MS` override so recording tests no longer depend
on machine speed. The bin now runs `dist/cli.js` in-process (one Node start
fewer), inner stdout is streamed (no backpressure), and a statusline reader
that closes the pipe mid-run no longer crashes the wrapper. AC-5 runs
2 × 8 invocations to fit macOS's 20 s budget. The boundary base for this
second slice on an unmerged branch was scoped with a local `slice-base/331-02`
ref, by operator decision (a candidate finding in the phase report).

### Phase 332 — Code-review and security-audit findings bypasses reach gateBypasses (rec-20261016-002)

**Objective.** A settle that went past failing code-review HIGH findings or
security-audit CRITICAL findings, via `--allow-code-review-failure`,
`--allow-security-audit-failure` or `--force`, recorded the gate as
`status: 'ran'` with no `gateBypasses` entry. Phase 283's D-S cap reads
`gateBypasses`, so such a phase could grade `strong`. 331-01 did exactly
that: it bypassed two HIGH findings, one of them unauthorized, and its
SUMMARY says `strong`. This phase records each findings bypass as one
`error`-severity `gateBypasses` entry per gate. The entry's `flag` is what
the gate printed on stderr, and `--force` is named whenever it is set.
`deriveAssuranceRecord` is unchanged; the existing cap does the grading.
Out of scope:
- a per-finding bypass flag (filed as rec-20261016-005);
- re-deriving historical bypasses from the gate sidecar (filed as
  rec-20261016-003);
- any edit to 331-01's SUMMARY (D-BZ).

**As built (2026-10-16).**
- **Mechanism.** The handoff proposed a new anomaly type, but that design
  could not work: settle's `emit.anomalies` seam is a no-op, and gate emits go
  straight to the notifier. The anomaly's translator never sees them.
- **Design.** The fix follows the `pack-resolution`/`skill-audit`/evidence-floor
  precedent, a direct `GateBypass` push (D-CA, dec-20261016-004):
  - code-review and security-audit set a new
    `GateFlags.reviewFindingsBypass` (flag, count, highest severity) from the
    same values their stderr line prints;
  - `runSettleGates` turns it into `RunGatesResult.findingsBypasses`, read
    from each gate's own result;
  - settle joins those entries into the `gateBypasses` list that the
    assurance derivation receives, so the cap sees them.
- **`--force`.** The handoff assumed `--force` already recorded `force-used`
  for a failing code-review. It doesn't: `force-used` covers only
  structural, deep and interactive failures. So a `--force` findings bypass
  is now recorded too (D-CB, dec-20261016-005).
- **Security-audit.** It had the identical hole, and the same change closes it
  (D-CC, dec-20261016-006).
- **Tests.** Red-first settle-service tests for both gates pin:
  - the exact entry;
  - the bypassed count (two or three findings, so a constant count fails);
  - `--force` precedence;
  - no `force-used` double record;
  - the strict profile × standard tier cell without `anomaly-notify`;
  - a golden clean-settle SUMMARY;
  - an AC-2 proof that this entry alone moves an otherwise-`strong` grade
    to `mixed`.
- **Corpus re-derivation.** It reads the persisted `gateBypasses`, so it
  cannot see a pre-fix bypass (D-CD, dec-20261016-007). Measured on a scratch
  copy of 331-01's SUMMARY (blob `ef1ec808`): stored `strong`, re-derived
  `strong`, and `mixed` with the entry this phase records (ev-20261016-007).

### Phase 333 — Core-aware vitest worker cap (rec-20261008-005, rec-20260918-004)

**Objective.** The macOS CI leg kept timing out at 20 s in core tests that
spawn the CLI several times, on PRs whose diffs could not touch them. The
cause was `vitest.shared.ts`'s flat `maxWorkers: 12`. Phase 32.1 meant it as
a cap below a 24-core dev box, but on 3–4 vCPU CI runners it *raised* the
pool above vitest's own `cores - 1` default. The core suite ran about 10
tests at once on every leg, which oversubscribed the 3-vCPU macOS runner
about 4×. The fix is an exported pure `resolveMaxWorkers(cores)`, equal to
`max(1, min(12, cores))`, set as
`maxWorkers: resolveMaxWorkers(availableParallelism())`.
Out of scope:
- lazy CLI command loading for the ~290 ms / 523-module spawn cost (filed
  as rec-20261021-001);
- splitting the slow tests;
- `TIMEOUT_MS`.

**As built (2026-10-21).**
- **Probe evidence.** A throwaway PR, #575 (run 39613760426), carried the
  same formula before the DRAFT was written.

  | Leg | Concurrency | `milestone.test.ts:124` | Core suite |
  |---|---|---|---|
  | macOS | 9.8 → 2.5 | 20.1 s → 1.85 s | 572 s → 418 s |
  | Ubuntu | — | — | 342 s → 241 s |
  | Windows | — | — | 714 s → 874 s |

- **Windows trade-off.** The Windows suite slowed, and the operator accepted
  that over an OS-specific multiplier.
- **Supersession.** Phase 260's `maxWorkers: 12` literal assertion now
  checks that `maxWorkers` is set through `resolveMaxWorkers`. CLAUDE.md's
  worker-cap convention was updated with the operator's approval.

### Phase 334 — Clear the vite GHSA-587h high advisory with override floors

**Objective.** GHSA-587h-7wmj-h5pm (high, published 2026-10-20) failed
`security-success` on every PR from 2026-10-21. It hits the dev-only vite
7.3.6 that vitest pulls in as a peer, along with two moderate siblings
(GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw). The fix follows phase 330:
caret `pnpm.overrides` floors in the private root `package.json`. The
existing `vite@^6.0.0 || ^7.0.0 || ^8.0.0` target was raised in place from
`^7.3.5` to `^7.3.7`, not stacked with a second overlapping vite key, and a
`launch-editor@<2.14.2: ^2.14.2` floor was added. launch-editor was already
at the patched 2.14.2 under `@changesets/cli`. The root fix alone was not
enough. The audit job's website step, masked because the root step failed
first, also failed: GHSA-gfr2-rv44-r23c (high) against markdown-it 14.3.2,
reached through the website's direct `typedoc` devDependency. Separate PRs
would each fail on the other's advisory, so the same phase adds
`markdown-it@^14.0.0: ^14.3.3` to `website/package.json`, phase 328 style.
No published package changes and no changeset. Out of scope: vite 8,
vitest 5, and the website's postcss-selector-parser moderate (its patch is
the 7.x major).

**As built (2026-10-21).**
- **vite stayed locked.** A plain `pnpm install` rewrote the overridden peer
  specifiers but kept the locked vite 7.3.6 peer. pnpm 9.12 reuses a locked
  auto-installed peer even when its range no longer admits it.
  `--fix-lockfile` did the same.
- **Reverted boundary deviation.** A `pnpm update vite -r --depth Infinity`
  attempt churned 231 unrelated lines without moving vite. It was reverted
  from a backup.
- **What worked.** Hand-deleting the two stale `vite@7.3.6` lockfile blocks
  and re-running `pnpm install` re-resolved vite to 7.3.7. The resulting diff
  touches only vite, its integrity matches the registry, and
  `--frozen-lockfile` accepts it. The website's plain `pnpm install` moved
  markdown-it to 14.3.3 cleanly.
- **Audit results.** Root `pnpm audit` went from 1 high + 2 moderate to 0.
  The website went from 1 high + 1 low + 1 moderate to the 1 moderate alone.
  `check-audit-exceptions.mjs` and `check-lockfile-overrides.mjs` exit 0 for
  both projects. On Windows the audit script needed a scratchpad spawn shim
  for `corepack.cmd` (rec-20261004-003).
- **Independent review.** The website leg was found by the independent
  review, not by the original request, and added as AC-4/T3 after approval.
- **Test.** The new `phase334-vite-high-advisory.test.ts` was shown red first
  for the root floors and then for the website floor.

### Phase 335 — `cadence handoff` prune never deletes a git-tracked doc (rec-20261016-004)

**Objective.** With `handoff.retain` set, every `cadence handoff` pruned
`.cadence/handoff/SESSION-*.md` past the budget, including docs already
committed. Each run left tracked deletions the operator had to
`git restore`: eight recorded occurrences through 2026-10-16, a ninth on
2026-10-20, then 10 and 12 docs on 2026-10-21 and 2026-10-22. That
contradicted the config reference's "never silently destructive" claim. Both
prune entry points, `cadence handoff` and the `doctor --fix`
handoff-retention repair, go through `pruneHandoffDir`, so the fix lives
there. `selectPrunable` gains an optional tracked set that it filters out
after the keep window, and its output without one is unchanged.
`pruneHandoffDir` asks git which docs are tracked with a best-effort,
read-only `git ls-files`; a failed lookup protects nothing, as before. When
the budget would have pruned a committed doc, it prints one stderr notice.
Tracked docs are protected unconditionally, with no config knob. Tier
`complex` by `classifyTier` (10 files over the standard tier's 8), as the
operator's work order required.

### Phase 336 — checkpoint arc Phase 3: the `Stop` gate

**Objective.** The checkpoint package gains the first part of the arc that
can block a person. `checkpoint stop-gate` is a Claude Code `Stop` hook.
Once context usage crosses a threshold (a percentage, with the D-BJ
input-only absolute fallback; an unknown reading never blocks), it blocks
once with an instruction to write a `cadence handoff`. It settles only when
the newest SESSION doc validates at `cadence_handoff: 2` with no unfilled
sections. After a ceiling of consecutive re-blocks it releases instead,
recording `forced` plus a sticky `lastForcedAt`. `checkpoint session-start`
walks the store back to `idle` as a single winner behind an `open(…, 'wx')`
lock, and `checkpoint hooks-install` writes both hooks under their own
`_managedBy: 'cadence-checkpoint'` marker. Per D-CE (`dec-20261022-002`),
`settle run` reads the checkpoint store by path. A force-release inside the
draft's window, recorded in the settling checkout's own store, becomes a
`checkpoint-stop` / `ceiling-release` gate bypass, so that slice can't settle
as `strong`. Every hook path that is not a deliberate
block exits 0. Tier `complex`, as the operator's work order required.

### Phase 337 — doctor and onboard check that the host-cli binary exists (rec-20261027-001)

**Objective.** `assessReadiness` called a `host-cli` deep-verify ready from
config alone: `credsPresent('host-cli')` is unconditionally `true` (phase
165), and nothing checked that the binary would launch. On 2026-10-27, in a
Claude Code cloud session on cadence 1.71.0, a consumer repo with
`CADENCE_HOST_CLI_BIN=codex` got "ready" from both `cadence onboard` and
`cadence doctor` while `codex` was not installed, so every host-cli gate
would have fallen back to mock at settle. The spawn-time fallback was loud
and recorded, but the readiness surface the operator checks first said the
opposite, and `docs/providers.md`'s "Readiness reporting caveat" documented
the gap. The fix is pure core plus impure shell, and additive: a pure
`hostCliBinaryResolves(bin, facts)` that mirrors what the review spawn will
do (libuv's execvp-style PATH search on POSIX, the spawn path's own
`resolveHostCliCommand` on win32), `seamsUnresolvable` and `hostCliBin` on
`VerifierReadiness`, a doctor warning ahead of the `seamsDowngraded` one,
and `seamsUnresolvable` in onboard's `--json` payload. Login, reachability
and the self-invocation guard stay checked at spawn. Tier `complex`.

**As built.**
- **Presence probe.** `verify/host-cli-presence.ts` gains
  `hostCliBinaryResolves`, `hostCliBin` (env over `.env` over `claude`, the
  verifier factory's rule) and a best-effort `realHostCliPresenceFacts`
  whose fs checks never throw. It does not reuse doctor's `commandOnPath`,
  which is existence-only; `win32-command.ts` is unedited.
- **Readiness.** `assessReadiness` takes an optional injectable presence
  probe, called at most once and only when some seam is `host-cli`. `ready`
  is false when deep-verify itself is unresolvable, and a resolvable
  host-cli reason names the binary instead of "credentials present".
  `credsPresent`, `seamsDowngraded` and `cadence activate` are unchanged.
- **Surfaces.** doctor's `verification-readiness` warns on unresolvable
  seams first, naming any credential-downgraded seams in the same warning;
  onboard's `--json` `verifier` payload lists `seamsUnresolvable`.
- **Docs.** The providers.md caveat became an as-built amendment that keeps
  the phase-165 history and says what is still lazy; the activation
  paragraph and the commands.md row say a host-cli binary must be found.
  `phase337-host-cli-binary-readiness.test.ts` was shown red first.

### Phase 338 — Clear the zod, body-parser and undici high advisories with override floors (rec-20261027-002)

**Objective.** Three high advisories failed `security-success` on every PR
from about 2026-10-26: `main`'s scheduled security run on `572b331` went
red that day, and PR #583 hit it on 2026-10-27. In the root lockfile,
GHSA-mrhx-c7xc-m3w5 hit zod 4.4.3 (reached through `@anthropic-ai/sdk`;
patched 4.6.6) and GHSA-27r3-jxmh-p828 hit body-parser 2.3.0 (reached
through `@modelcontextprotocol/sdk`'s express; patched 2.4.0). The website
lockfile carried the same zod advisory (through `@astrojs/sitemap`) and
GHSA-xjj6-f33q-929c against undici 8.11.2 (through `astro>unifont`;
patched 8.12.2). As in phase 334, the audit job's website step was masked
because the root step failed first, so one phase fixes both. The fix
follows phases 330 and 334 with caret `pnpm.overrides` floors in the two
private manifests, scoped to the affected major so no other major is
dragged across a boundary: root `zod@^4.0.0: ^4.6.6` and
`body-parser@^2.0.0: ^2.4.0`; website `zod@^4.0.0: ^4.6.6` and
`undici@^8.0.0: ^8.12.2`. No published package changes and no changeset:
the published core and types packages keep asking for `zod ^4.4.3`, which
a fresh downstream install already resolves to a patched 4.6.x. Tier
`standard`.

**As built.**
- A plain `pnpm install` re-resolved cleanly in both lockfiles; phase 334's
  stale-lock trap did not recur. Root: zod 4.6.7, body-parser 2.4.0 (with a
  new `content-type@2.1.0` under it); pnpm rewrote the SDKs' zod peer ranges
  and the core/types importer specifiers to the override's `^4.6.6`.
  Website: zod collapsed onto the 4.6.7 astro already used, undici 8.12.3.
- Both `check-audit-exceptions.mjs` runs (root and website) report no
  high/critical advisories, and both `check-lockfile-overrides.mjs` runs are
  satisfied. The website's `pnpm test` and `pnpm build` pass.
- The rec and its evidence row are numbered `-002`: `-001` was already taken
  by phase 337's rec on its then-unmerged branch, and the CLI only sees the
  ledger on its own branch.

### Phase 339 — DRAFT/SPEC/UI-SPEC parsing and draft mutation tolerate CRLF, lone CR and a UTF-8 BOM (rec-20260918-005/006/007)

**Objective.** A DRAFT.md, SPEC.md or UI-SPEC.md saved on Windows still
failed with misleading errors after phase 310's CRLF fix. A UTF-8 BOM
(PowerShell's default) broke every parser's `^---` frontmatter anchor, and
lone-CR endings were not normalized. `parseSpecMd` and `parseUiSpecMd` had
the original CRLF bug, and so did `frontmatterStatus`, which made `cadence
draft set-objective/add-ac/add-task` refuse a PENDING CRLF draft as "status
unknown". The three mutations' `\n`-only splice regexes failed on CRLF
too. One pure normalizer in `parse/text-normalize.ts` now strips a leading
BOM and turns CRLF, then lone CR, into LF. Every parse entry point and
`frontmatterStatus` run it first. The mutations splice on normalized text
and write back in the detected style, the operator's 2026-10-29 choice: a
pure-CRLF file stays CRLF, a BOM is kept, and pure-LF output for a
payload with no `\r` is byte-identical to before. Tier `standard`.

**As built.**
- `parse/text-normalize.ts` exports `normalizeText` (BOM strip plus line-ending
  fold, returning the detected `{ bom, eol }`), its inverse `applyTextStyle`,
  and `foldLineEndings`. The mutations fold payload strings' line endings with
  `foldLineEndings` only, keeping a payload's leading U+FEFF as content, so an
  LF draft edited with a `\r`-free payload stays byte-identical. A HEAD-vs-new
  comparison over 44 mutation and error-path cases found 0 differences.
- Reviews caught three test files whose BOM constant had been written as a raw
  U+FEFF character rather than the `'\uFEFF'` escape. If an editor ever
  stripped that character, the constant would become `''`, and every input
  would read as BOM-prefixed. All are escapes now.
- The three fixture-precondition tests carry no AC token, so settle's
  coverage scan links each AC to an encoding-equivalence test first, avoiding
  phase 336's deep-verify rejection.

### Phase 340 — draft-read refuses only when the DRAFT's content changed since approve, not just its mtime (dec-20261029-001)

**Objective.** The `draft-read` gate (Phase 23.1) refused `settle run`
whenever DRAFT.md's mtime was newer than `state.draftReadAt`. An mtime is
not evidence of an edit: a `git checkout`, `git switch`, clone, pull or
copy to another machine gives an unedited DRAFT a fresh mtime, and the only
way past the refusal was `--allow-stale-draft`. Cadence Studio's
`cadence-state load --allow-build` hit exactly this when carrying a
mid-BUILD loop between PCs, and the planned `cadence state save/load`
(phase 341) would have inherited it. `draft approve` now also stamps an
optional `state.draftReadHash`: the sha256 of the DRAFT text after phase
339's `normalizeText`, so BOM and line-ending churn does not count as an
edit. When the mtime is newer, the gate refuses only if the current
normalized hash differs from the stamp; a match passes with a stderr
notice. State with no stamp keeps the mtime-only check. The refusal
message, the `--allow-stale-draft` flag, the gate sets and the tier ×
profile cells are unchanged, and the schema change is additive. Tier
`standard`.

**As built.**
- The hash compared at settle is of the same DRAFT text settle parsed for
  the run, so the gate does not re-read the file.
- Two follow-ups are recorded rather than built: rec-20261029-001 (once a
  stamp exists, refuse any hash mismatch regardless of mtime, which would
  need a new refusal message) and rec-20261029-002 (an edit landing between
  settle's DRAFT read and its lazy mtime stat passes the content check,
  where the mtime-only gate refused it). rec-20261029-003 tracks the MCP
  settle tool's `allowStaleDraft` description, which still says "mtime gate".

### Phase 341 — `cadence state save | load | list` carries loop state between machines through committed snapshots (dec-20261029-001)

**Objective.** `.cadence/state.json` is gitignored, so the live loop
position did not travel with a branch, and moving work to another machine
mid-loop lost it. Cadence Studio had built its own `cadence-state save |
load | list` script to carry a committed snapshot between PCs; this phase
moves that capability into core as `cadence state save | load | list`.
`save` writes `.cadence/snapshots/state-<stamp>-<host>.json`, a committed
directory, and keeps the newest 3. `load` is its own command, so `cadence
resume` stays read-only (D10). It treats the snapshot as untrusted input:
path-bearing fields must be plain identifiers (never overridable), and it
refuses on unknown state keys, another project, a missing phase directory
on this branch, or local work since this machine's last save or load. That
last check uses a machine-local sync marker in the new gitignored
`.cadence/local/` and never compares raw `revision` values across machines.
On success the session counters reset, progress is kept, and `revision`
becomes `max(local, snapshot) + 1`. Phase 340's content-hash `draft-read`
gate is what lets a mid-BUILD restore settle cleanly. Tier `standard`.

**As built.**
- `StateSnapshotZ` lives in the types package; the pure planners
  (`state/snapshot.ts`, `SNAPSHOT_KEEP = 3`) take every fact as an argument,
  and the service in `services/state-snapshot.ts` gathers them.
- The backend gained an additive `replaceState(state, expected)`, which
  writes an exact `revision` and refuses with the existing state-conflict
  error when the file no longer matches `expected` (a revision, `'absent'`
  or `'corrupt'`). `commit()` is unchanged.
- `.cadence/local/` joined the cadence-owned gitignore entries, and
  `doctor`'s `state-tracked` check covers it. Snapshot retention is a
  constant, recorded in DESIGN.md as dropped rather than deferred. The CLI
  is the only surface: no MCP tool, slash command or host-adapter change.

### Phase 342 — retire the needs-decision backlog and intake Cadence Studio's upstream asks (decisions only)

**Objective.** Cadence Studio's roadmap §3 listed nine upstream asks, and
Studio's own ledger held a tenth (rec-20261028-008, host-cli verifiers
inheriting the operator's Codex config). None of them was in this ledger.
Separately, 56 candidate recs had sat at `needs-decision`, some for 90
days. This phase files the Studio asks, deduplicated against active and
archived recs, and gives every undecided rec exactly one recorded
disposition (promote, defer with a reopen trigger, reject with a reason,
or shipped with a ref). It ships no product code; the ledger and the test
that pins it are the deliverable. Tier `standard`.

**As built.**
- 13 Studio recs, rec-20261030-001..013, filed under
  `scout-20261030-studio-intake`. The last three came from Studio's
  `docs/engine/probes.md`, which the independent review found had never
  reached §3. rec-20261030-004 (`fallback: "refuse"`) and -010 (verifier
  isolation) are phases 343 and 344.
- 59 triage decisions, dec-20261030-001..059: 11 promote, 2 shipped,
  22 reject, 24 defer. The population was 59, not the DRAFT's 56: three
  undecided recs had been soft-archived, so the active listing hid them.
  `needs-decision` fell from 59 to 5, all of them new Studio asks.
- The tree contradicted the ledger once: phase 315's design
  (dec-20260918-002..005) was never built, so rec-20260917-006 is
  promoted, not shipped. This phase's own settle shows the bug live:
  skill-audit counted `phase-build` as invoked from stale checkout history.
- The full table and the before/after histogram are in
  `phases/342-ledger-triage-studio-intake/342-01-TRIAGE.md`.

### Phase 343 — `verification.fallback: "refuse"` turns a silent mock downgrade into a refusal (rec-20261030-004)

**Objective.** When a verifier seam could not reach its configured real
provider (a missing Anthropic key, an unset local endpoint, a host CLI binary
that will not launch, a timeout, or the claude self-invocation guard), it
printed a loud notice and continued on mock, so an automated consumer such as
Cadence Studio or a CI job could settle on a mock by accident. This phase adds
an additive config setting `verification.fallback: "mock" | "refuse"`. Absent
or `"mock"` is byte-identical to 1.73.0; under `"refuse"` the call fails with
an error naming the seam and the cause instead of delegating to mock. Tier
`complex`.

**As built.**
- The setting is optional and is never written by `defaultConfig` or `cadence
  init`. The key sits under `verification`, not `verifier`, because it
  governs all seven seams (dec-20261030-060).
- `createVerifierFactory` is the single chokepoint; every production selection
  site passes the setting through `VerifierSelectOptions.fallback`. A host-cli
  `HostCliError` throws `VerifierFallbackRefusedError` at call time, with
  host-cli-client's trailing "Falling back to mock" sentence stripped from the
  cause. The selection-time downgrades return a lazily refusing proxy, so a
  seam that is never called never refuses (dec-20261030-062).
- No `ProviderSelectionTag` value was added: a refused call has no verdict to
  tag, so it is recorded as a gate refusal, and a bypassed refusal rides the
  existing `verifierFailure` / `reviewVerifierFailure` records
  (dec-20261030-061).
- deep-verify, code-review and security-audit refuse at settle, with their
  existing bypass flags. per-task-verify, plan-review, spec-review and
  ui-spec-review exit 1 from `build task`, `draft approve` or `spec approve`
  without changing loop state, and have no bypass.
- `doctor` gained an informational `verification-fallback` check, and its
  `verification-readiness` warnings say a seam will refuse under `"refuse"`.
- Filed, not built: the default flip (rec-20261030-014, reopen after Cadence
  Studio Phase 8) and the remaining fallback wording in `config explain` and
  `activate` (rec-20261030-015).

### Phase 345 — Claude Code's PreCompact hook writes a machine-facts record before compaction (rec-20261101-001)

**Objective.** Nothing in cadence reacted to compaction: no adapter installed
`PreCompact`, so when Claude Code compacted a session (by `/compact` or
automatically) the agent's position was lost with no record unless the
checkpoint Stop gate happened to fire first (ev-20261101-001/-003). This phase
maps Claude Code's `PreCompact` hook to a new `pre-compact` abstract event
whose core handler writes a separate, machine-facts-only record and never
blocks the compaction. The SessionStart banner and `cadence resume` point at
the newest record when it is newer than the freshest SESSION doc. Tier
`complex`.

**As built.**
- Operator decisions before drafting: phase number 345, not 344 (344 stays
  reserved for verifier isolation, rec-20261030-010); a separate record
  rather than a SESSION doc; Claude Code only, so the Codex adapter keeps
  `PreCompact` unmapped. Wiring Codex is filed as rec-20261102-001
  (needs-evidence: no Codex PreCompact payload has been captured yet).
- The first settle attempt, on the operator's PC with Codex, was refused by
  deep-verify on two ACs, both fixed before the settle: AC-3 (the writer
  stopped after 50 same-millisecond suffixes; it now takes the next free
  suffix after the highest on disk, retrying only lost races) and AC-6 (on
  Node 24+ for Windows the shim's `shell: true` plus args spawn made Node
  print a DEP0190 warning on every hook, so stderr was not one line; the
  shim now spawns one joined command string via host-toolkit's
  `planCoreSpawn`). That ships rec-20261104-001 for the Claude Code shim; the
  Codex shim and `doctor` still spawn with `shell: true` plus args.
- Records are `.cadence/local/precompact/PRECOMPACT-<YYYYMMDDTHHMMSS.mmmZ>.md`
  (a `-N` suffix on a same-millisecond collision), newest five kept. They
  carry `generated_at`, the JSON-quoted trigger, the loop facts, local git
  facts with no fetch, and the payload's field names only. The DRAFT first
  put them under `.cadence/handoff/` with a new gitignore entry; the
  independent DRAFT re-review moved them to `.cadence/local/`, gitignored
  since phase 341, which dropped the new entry and its churn (findings I7,
  N1-N3).
- Core handles `pre-compact` before the dispatcher's state and config reads,
  always exits 0, writes one stderr line and never stdout, and never creates
  `.cadence/`.
- The shim's exit clamp is a pure host-toolkit helper,
  `resolveHookShimExit`, not inline logic in `cli.ts`: `cli.ts` only runs as
  a subprocess, so its branches do not count toward coverage, and
  host-claude-code's branch-coverage gate had no headroom. A signal-killed
  core on `pre-compact` is reported in the same one stderr line.
- `CLAUDE_CODE_EXPECTED_HOOKS` gained `PreCompact`, so existing installs see a
  doctor `host-hooks` error until `cadence doctor --fix --wire-host`.
  `docs/claude-code.md`'s stale event table (no `SubagentStart` row, wrong
  count) was fixed, and a doc-content test pins the hook-events list in
  `docs/reference/commands.md` to `AbstractEventZ`.

### Phase 346 — Bypass honesty: a bypassed failing suite or coverage gap is recorded, shown and graded (rec-20260806-006, rec-20260726-005)

**Objective.** A settle that let a failing test suite through with
`--allow-failing-build` or `--force` left no trace an operator could use: the
`build-test-must-pass` bypass branch wrote nothing to stderr, the test runner
ran the suite with `stdio: 'ignore'` so its output was lost, and the bypass
reached `SUMMARY.json` only as a skipped `gates[]` entry, never
`gateBypasses`, so such a settle could grade `strong`. A bare `--force` past
real coverage gaps in assertion mode was not recorded either. This phase
makes both bypasses loud and durable, per dec-20261030-002's bundling. Tier
`complex`.

**As built.**
- Operator decisions: a bypassed failing suite is `error` severity, so the
  phase 283 rule caps assurance at `mixed`; the output tail is carried in the
  gateBypasses entry's new optional `detail` field.
- `runTestCommand` now spawns through a shell (same cwd and env, no timeout,
  stdin ignored) and streams stdout and stderr into a bounded ring: a failing
  run's `outputTail` holds at most the last 40 lines and 8 KiB, ANSI
  stripped, CRLF folded. The exit code alone decides pass or fail. The T2
  review found that waiting for `close` let a backgrounded grandchild hold
  settle open for its whole life (execSync with ignored stdio never waited on
  pipes), so the run resolves on the shell's exit plus a 500 ms pipe drain.
- The gate prints one stderr notice naming the flag that fired
  (`--allow-failing-build` wins over `--force`, the registry rule), the
  command, the exit code and the tail; every refusal, sealed or not, also
  shows the tail with its reason and outcome unchanged.
- Settle records one `error` `build-test-must-pass` gateBypasses entry
  (`reason` "<command> exited <code>", `detail` the tail). The T4 review
  found the anomaly context carried the tail and the webhook notifier POSTs
  events whole, so the tail now never enters a `build-test-bypassed` event;
  settle attaches it from the gate's own facts.
- The DRAFT was amended in BUILD three times, each with a decision and
  covered by `--allow-stale-draft` at settle: T4 declared
  `parse/summary-writer.ts` (settle's SUMMARY.md writer, now sharing one
  `renderGateBypassLines` with `summary render`; dec-20261112-001), T5
  declared `settle-retro.test.ts`, whose clean-run fixture relied on the bare
  `--force` coverage loophole and now has real AC-1 coverage
  (dec-20261112-002), and T6 declared `docs/cli.md` (dec-20261112-003).
- In assertion mode a bare `--force` over real gaps (absent, weak or
  skipped-only, the gate's own refusal buckets) is now a `warn`
  `test-coverage` bypass naming `--force`; `--allow-missing-coverage` is
  byte-identical to before.
- The first Codex deep-verify at settle rejected AC-1 and AC-3, and both
  were real. The ring was cut before ANSI stripping, so the payload of an
  OSC sequence longer than the ring leaked into the tail; escapes are now
  removed by a per-pipe streaming filter before text reaches the ring, and a
  sequence still open at the end of output is dropped whole. Trailing blank
  lines were trimmed before the 40-line cut, which refilled the window from
  older output; the cut now comes first. And the SUMMARY.md detail block had
  no blank line after its bullet, so CommonMark read it as a lazy
  continuation of the bullet's paragraph rather than a code block.
- The second Codex settle passed deep-verify, and its code-review raised one
  HIGH finding: the test command was recorded verbatim, so an inline
  credential (`API_KEY=... pnpm test`) reached the anomaly event, webhooks
  and the SUMMARY reason. Attempt 2 found URL userinfo surviving
  `redactSecrets`, and two pre-settle reviews found more pattern misses
  (`set "PGPASSWORD=x"`, npm's `sh -c` footer, JSON password keys). The fix
  stopped chasing shapes: `redactCommand` redacts every inline assignment
  value whatever the name, and the runner removes the values of
  secret-named environment variables and command assignments literally from
  the tail wherever they appear (dec-20261113-001).
- The third Codex code-review raised two more shapes (a `--password x` flag
  echoed in the output, an escaped quote inside a JSON password) and the
  review hit its 3-attempt limit. Every HIGH so far had been a secret in a
  new shape surviving into the committed tail, so the operator reversed the
  earlier "tail in gateBypasses" choice (dec-20261113-002): the tail is shown on
  stderr only, and the entry's `detail` says how many lines it had. Both
  shapes are also redacted on stderr.
- Later rounds (on the operator's second PC) kept finding new shapes in the
  command (`--user a:b`, quoted assignments with spaces or escaped quotes)
  and in the stderr tail (a bidi control missing from a character list), so
  the operator chose fail-closed designs (dec-20261116-001): every notice, refusal,
  anomaly and SUMMARY names the command by its program only, and the tail
  strips every Unicode control and format character by category. Tail
  secret redaction is stated as best-effort, stderr only.
- After that, deep-verify passed every AC. The remaining code-review HIGHs
  were stderr-tail redaction shapes (a URL password over a 256-character
  regex cap, a literal that is itself a key word rewriting the key first);
  the URL scan became a linear parser with no cap and the key patterns now
  run before the literals.

### Phase 347 — `settle run --dry-run`: see what settle would decide without spending a convergence attempt (rec-20261113-001)

**Objective.** Settle was the only way to run the real code-review and
deep-verify gates, and every failing code-review run spent one of the
draft's convergence attempts in its `CODE-REVIEW.json` sidecar; phase 346
spent three attempts across three PCs this way. `cadence settle run
--dry-run` runs settle's preconditions, gate set, gates and post-gate checks
through the same code, stops before finalize, and prints what settle would
decide and why; cadence writes and notifies nothing and spends no attempt.
Tier `complex`.

**As built.**
- Operator decisions 2026-11-17: a flag on `settle run`, not a new command;
  it stops at the first refusal exactly as settle does.
- `withDryRunPorts` (settle.ts) wraps the settle context: emit ports record
  the real `AnomalyEvent`s settle's own builders produce into a recorder, the
  code-review sidecar `write` keeps the would-be text in memory, and the
  prompter takes the non-interactive path. `buildSettleContext` is
  unchanged, and nothing under `gates/` or `verify/` was edited.
- `settleService` with `dryRun` refuses `--interactive` and `--ship-ref`
  with exit 2 before anything runs (the CLI checks first, the service
  again). Loop violations and the anomaly-check notification are recorded,
  not sent; no refused SUMMARY is written; it stops before
  `finalizeAndCloseSettle`. A pure `renderSettleDryRunReport` builds the
  stdout report and `CommandResult.data`; exit 0 would pass, 1 would refuse.
- The attempt prediction reads the would-be sidecar text, so two dry runs
  report the same attempt and a following real settle records it.
- Under `CADENCE_REQUIRE_TTY=1` with no TTY the dry run keeps the real
  prompter, so it refuses at `interactive-verdict` as settle does.
- Tests run the dry run and then the real settle on 12 AC-1 fixtures plus
  pack-resolution, require-tty and catch-block cases, comparing verdicts and
  `gates` arrays and hashing the whole tree around each dry run.
- Known limits, recorded rather than fixed: in a real TTY the interactive
  gate's "non-TTY" bypass notice still prints (fixing it would touch
  `gates/`); security-audit findings carry no file and show `-`; a gate
  that would prompt is reported as such, and the final verdict assumes that
  walk passes; the pack-resolution and skill-audit refusal lines are
  rebuilt to match the checks' stderr, guarded by tests.
- The first Codex deep-verify, run as a dry run at no cost in attempts,
  failed AC-1, AC-2 and AC-3. The DRAFT was amended in BUILD
  (dec-20261118-001). A dry run where settle would prompt now reports the
  outcome with every AC confirmed and says so on its own line, and the
  final line carries nothing appended. AC-3 asks for a finding's file only
  where it carries one. The fixture hash now includes `.git`. The settle
  runs with `--allow-stale-draft`.
- The second Codex dry run failed AC-1, AC-3 and AC-4. Both were fixed in
  code with no DRAFT change.
  - AC-1/AC-3: a would-prompt dry run now gives AC derivation an
    `interactiveVerify` pass for every AC, exactly what a fully confirmed
    walk produces, so a blocked task no longer refuses it where settle
    would not.
  - AC-4: `--dry-run --ship-ref ""` now exits 2. Under `--dry-run` the
    empty-value parse check lets the value through to the usage rule.
    Without `--dry-run` it is the same parse error, exit 1.
- The third dry run passed. The first real settle then refused at
  deep-verify, before code-review ran, so no attempt was spent. Codex found
  that AC-3's structured data carried only raw `gates`, so a
  findings-bypassed review read as plain "ran". The data now also carries
  `gateOutcomes` (ran, skipped, refused or bypassed with its flag, and the
  provider). One function builds both the data and the text lines.
- The next dry run (deep-verify again, no attempt spent) found that when
  the code-review agent itself fails, settle writes no sidecar, yet the
  report then said nothing about code-review. It now reports
  `no review completed — consumes no attempt (attempts stay at N of M)`,
  with N read from the sidecar already on disk. A test drives a failing
  review agent through a dry run and then a real settle.

### Phase 348 — Output-tail redaction: four known shapes closed, and a setting to hide the tail (rec-20261116-001, rec-20261117-002)

**Objective.** Phase 346 shows a failing suite's output tail on stderr
after best-effort redaction, and four known secret shapes got through it: a
credential flag or `-u user:pw` at the very start of the captured text, a
credential-named environment value that starts with `/`, a quoted auth
header such as `"Authorization":"Bearer x"`, and a run of short words from
a multi-word passphrase. This phase redacts those four named shapes and
adds `verification.buildTestOutputTail: "show" | "hide"` so a consumer that
captures settle's stderr can hide the tail. The claim is narrow: the named
shapes are redacted, redaction is documented as best-effort, and the tail
can be hidden. Tier `complex`.

**As built.**
- Operator decision dec-20261121-001, option 2 of three: fix the four known
  shapes and add the setting. The phase is numbered 348 because 347 was
  taken by `settle run --dry-run`.
- Each of the four shapes was proven by a failing test and then fixed in
  `verify/test-runner.ts`: the credential-flag and `-u` patterns also match
  at the start of the text; a credential-named environment value that starts
  with `/` and holds `+` or `=` is no longer taken for a path; a separate
  quoted-key pattern covers exactly `Authorization`, `Proxy-Authorization`,
  `Cookie` and `Set-Cookie` with a quoted value; and runs of two or more
  consecutive words of a multi-word literal (run of 8 or more characters,
  literal of at most 12 words) join the literal list.
- The independent T1 review found that the header pattern ran after
  patterns whose greedy non-space run could swallow a value's closing quote
  (`"Cookie":"sid=…; LANG=en"`). The header pattern now sees the raw text
  first.
- The key is optional and stays out of `defaultConfig` and a fresh
  `cadence init`, following the phase-343 `verification.fallback` precedent;
  absent means show. Under hide the gate prints
  `output tail: (hidden by config; N lines captured)` in place of the tail
  block on every refusal and on the bypass notice, and
  `flags.buildTestBypass` carries `hiddenTailLines` instead of `outputTail`;
  settle writes the hidden `detail` text from it. Show is byte-identical to
  phase 346, and the existing tests were not edited.
- AC wordings were corrected in BUILD to match verified behaviour
  (dec-20261121-002), so the settle runs with `--allow-stale-draft`: two or more spaces after `-u`
  are redacted, as they already were mid-text; an unquoted header key is
  left unchanged only when its value is quoted; and a `{}` config loads
  through `loadConfig` with the key absent, rather than parses.
- Known residue, recorded rather than fixed (dec-20261121-001: a shape
  beyond the four is reported, not chased):
  - the phase-346 quoted credential-key pattern has the same closing-quote
    ordering weakness the header pattern had: `"password":"a b; X=1"`
    becomes `"password":"[REDACTED]" b; X=[REDACTED]`, leaving `b;`;
  - a `/`-prefixed credential value with neither `+` nor `=` is still taken
    for a path;
  - a single word under 8 characters, and a run under 8 characters;
  - quoted header names other than the four (`"x-authorization"`,
    `"cookies"`), and an unquoted key with a quoted value;
  - an unquoted `Cookie:` or `Set-Cookie:` header line: the shared pattern
    only knows `Authorization:` followed by `Bearer`, `Basic` or `Token`.
- Before the first Codex run, a fresh agent read each AC clause by clause
  as the settle-time verifier does and predicted two failures; both were
  fixed first. AC-4: an assignment or flag pattern took only the first word
  of `DB_PASSWORD=blue cat`, so the run was gone and `cat` stayed;
  whitespace-holding literals and runs are now replaced before the
  patterns. AC-3: its last sentence claimed every unquoted header was
  already redacted, which is false for `Cookie:`; the AC now names what the
  shared pattern covers. A 45-line suite under hide is tested (40 counted).
  The two residue bullets not already in an AC are filed as
  rec-20261121-004.

### Phase 344 — Host-cli review agents are spawned with isolation flags, recorded on the gate entry (rec-20261030-010)

**Objective.** The host-cli review agents were spawned with no isolation
(`codex exec --json --skip-git-repo-check -`, `claude -p --output-format
json`), so the reviewer loaded the operator's own MCP servers, plugins,
hooks and global instruction files and shared their blind spots. This phase
passes `--ignore-user-config` to the codex family and `--setting-sources
project --strict-mcp-config` to the claude family, records the flags passed
on the SUMMARY's gate entry, adds `verification.hostCliIsolation: "on" |
"off"` (absent means on) as the way to turn it off, and reports it in
`cadence doctor`. The claim is narrow: these flags are passed and recorded.
Tier `complex`.

**As built.**
- Probe first. Before any code, a probe on the operator's PC (codex-cli
  0.156.1, Claude Code 2.1.330) measured what each candidate flag does;
  the record is `phases/344-verifier-isolation/probe/PROBE-RESULTS.md`. It
  took four rounds. Round 1 is discarded: its prompt contradicted the
  marker line it was meant to detect. Rounds 2 and 3 ran each cell twice
  and both runs agreed; round 4 was three claude calls read from the CLI's
  own init record. What each variant did:
  - codex as shipped: global `AGENTS.md` reaches the child; login works.
  - codex `--ignore-user-config`: `AGENTS.md` still reaches the child;
    login works.
  - codex `CODEX_HOME=<empty dir>`, alone or with the flag: login fails
    (exit 1).
  - codex `CODEX_HOME=<dir holding auth.json only>`: `AGENTS.md` does not
    reach the child; login works.
  - codex `-c project_doc_max_bytes=0`, alone or with the flag: `AGENTS.md`
    still reaches the child; with the flag, about 1,300 to 1,900 fewer
    input tokens than the control.
  - claude as shipped: global `CLAUDE.md` reaches the child; the user-level
    hook fires; 24 MCP servers, 119 tools, 14 plugins.
  - claude `--setting-sources project`: `CLAUDE.md` still reaches the
    child; the hook does not fire; 5 MCP servers, 92 tools, 4 plugins.
  - claude `--setting-sources project --strict-mcp-config`: `CLAUDE.md`
    still reaches the child; the hook does not fire; 0 MCP servers, 25
    tools, 4 plugins. Login works in all three claude cells.
- Operator decisions. codex ships `--ignore-user-config` alone: the
  login-only `CODEX_HOME` was measured to work but is not shipped, because
  it means copying the login and a refreshed token would be written to the
  copy. claude ships both flags. An opt-out key is added.
- T1: one pure helper, `hostCliIsolationFlags(family)`, feeds the argv
  (`buildInvocation`), the too-old-CLI hint, the gate-entry record and the
  doctor check, so they cannot disagree. The flags go after the fixed flags
  and before the model flag. A `nonzero-exit` whose stderr names a passed
  `--` flag gets a hint naming it and the setting; the call is not retried.
- T2: `verification.hostCliIsolation` is an optional enum kept out of
  `defaultConfig` and a fresh `cadence init`, following the phase-343
  `verification.fallback` precedent. It is threaded to seven selectors and
  the seven call sites that pass `fallback`. `VerifierSelectOptions` gains
  a test-only `spawnImpl` seam; no production caller passes it.
- T3: the three settle verifiers tag their result with the flags as a
  non-enumerable property, the way `providerSelection` is attached, only
  after a `hostCliJSON` call returned; the gates copy it to their identity
  flag and the registry lifts it onto the `deep-verify`, `code-review` and
  `security-audit` entries as `hostCliIsolation`. No `schemaVersion` bump.
- T4: `cadence doctor` gains `host-cli-isolation`, which reads the config
  and the binary's name and spawns nothing: `ok` naming the flags and the
  global instruction file that still reaches the reviewer, `warning` (no
  automatic fix) under `"off"`, and `ok` when no seam uses host-cli.
- Known limits, documented rather than fixed:
  - the global `AGENTS.md` and `CLAUDE.md` still reach the reviewer, and so
    do project-level instruction files and hooks, because the child runs in
    the project directory (rec-20260916-004);
  - the variants with `-m` / `--model` after the flags were not measured
    by the probe;
  - a model or effort level, or a sign-in setting, kept in user
    configuration is skipped along with the rest of it; the remedies are
    the seam's `model` key or `"off"`;
  - for codex nothing beyond the flag's `--help` text and the `AGENTS.md`
    result is claimed: what `config.toml` not loading removes was not
    measured;
  - the hint can misfire when a wrapper echoes its own command line on
    stderr before failing for another reason, which is why it says "may";
  - `per-task-verify` entries and the plan-review, spec-review and
    ui-spec-review sidecars do not record the flags.
- During T2's first red run the claude-family tests reached the real
  `claude` binary, because the spawn seam did not exist yet. Since then
  the tests that select host-cli verifiers through the `spawnImpl` select
  option (`host-cli-isolation-optout.test.ts`,
  `host-cli-isolation-provenance.test.ts`) run under a guard that points
  `PATH` at an empty directory and stubs `CLAUDECODE`, so a seam that
  stopped being forwarded fails fast instead of running an installed CLI;
  the client-level tests inject a fake spawn into `hostCliJSON` directly
  and the call-site tests use only mock providers.

### Phase 349 — Skill-audit names unobserved host hooks (rec-20261117-001)

**Objective.** A cloud session started in `/home/user`, the parent of the
repository, never loaded the repository's `.claude/settings.json`, so no
host hook fired: `skillAudit.invoked` stayed empty and a phase built with
`phase-build` read as a skill-audit miss, as if the agent had skipped the
skill. This phase makes the condition loud at three points, when a task is
recorded, in `cadence doctor`, and in settle's skill-audit refusal, dry-run
reason and bypass reason, and leaves the requirement, its refusal and
`--allow-skill-audit-miss` unchanged. Tier `standard`.

**As built.**
- Operator decision: option 1 of the rec, make the condition loud. A
  `cadence skill record` command was rejected, because an agent recording
  its own invocations is the self-report the repository exists to distrust.
- T1: the hook dispatcher stamps the new optional
  `state.session.lastHookEventAt` after the handler of every event it
  handles except `pre-compact`, whatever the telemetry settings, through a
  new revision-exempt `StateBackend.stampHookEvent` that re-reads
  `state.json` as `bumpSessionCounter` does. It skips the write while the
  on-disk stamp is live and under 60 seconds old, overwrites a future
  stamp, and a failure goes to the debug logger, never failing the hook.
  `cadence state load` clears the stamp. Pure `isHookLive` and the
  30-minute `HOOK_LIVENESS_WINDOW_MS` live in `hooks/hook-liveness.ts`.
- T2: `buildTaskService` computes `hooksObserved` from the state read
  before any per-task review agent runs and passes it through
  `RecordTaskOutcomeOptions`; direct `recordTaskOutcome` callers
  (`block`, `needs-context`) write no key. The stderr notice prints once,
  only where a CADENCE-managed entry is installed in `.claude/settings.json`
  or `.codex/hooks.json`, naming those paths. Three parity tests outside
  every task's files list failed by design; they now assert the key and
  compare with it stripped, and T2 was recorded with
  `--allow-boundary-breach` on operator approval (dec-20261123-001,
  corrected by dec-20261123-002).
- T3: `runSkillAuditCheck` builds the refusal line once, with the suffix
  naming the draft's tasks whose row has `hooksObserved: false` in draft
  order, and returns it so settle's dry run reports the same line instead
  of rebuilding it; the bypass reason carries the same suffix. The
  independent review found a crash on hand-built contexts with no
  `progress`; the ids are now read defensively.
- T4: `cadence doctor` gains `host-hooks-liveness`: `warning` only during
  BUILD with host hooks installed and no live stamp, `ok` otherwise, never
  `error`, and no automatic fix.
- Known limits, documented rather than fixed:
  - a host-cli review agent's child that loads project hooks (`codex` under
    `CADENCE_HOST_CLI_BIN=codex` with `.codex/hooks.json` installed) stamps
    the time too, so a session whose own hooks are dead can look live for
    up to 30 minutes after a review;
  - the stamp widens the non-CAS race `bumpSessionCounter` already accepts
    to any hook event, at most about once a minute per busy session;
  - over MCP (`cadence_build_task`) the caller does not see the stderr
    notice, because MCP tool responses drop stderr on success (existing
    rec-20260822-002); the row flag is still written.

### Phase 350 — Bounded ACs and the literal AC pass (rec-20261121-005)

**Objective.** Phase 347 needed six Codex review rounds to settle; phase
348, which ran a literal clause-by-clause AC pass before its first settle
run, saw that pass predict both of its real settle failures. This phase
makes the two process changes behind that result part of how CADENCE
builds itself, and gives the first a mechanical layer: `cadence draft
check` warns when an AC's Then-text promises a universal, the
`phase-build` skill requires a literal DRAFT review and a literal AC pass
with a dry-run first settle, CLAUDE.md tells authors how to write a
bounded AC, and the `bugfix` and `refactor` DRAFT templates stop tripping
the new warning. Tier `standard`.

**As built.**
- T1: `coherenceCheck` pushes one warn-severity `UNBOUNDED_AC_THEN` issue
  per AC whose Then-text uses a universal word, with the message
  `<id>'s Then-text uses universal word(s) "<w>", …; bound it with named
  example inputs and outputs, or move the boundary to a "Not covered:"
  line.` The exported `UNIVERSAL_AC_WORDS` is `any`, `every`, `each`,
  `same`, `unchanged`; the pure `findUniversalAcWords` cuts the Then-text
  at the first stop line (after leading spaces and tabs, `Not covered:`,
  case-insensitive), splits words on every non-ASCII-letter character and
  returns distinct matches lowercased in order of first appearance. It is
  never a block: `draft check` prints it and exits 0 on a warning-only
  result; `draft approve` approves and shows the message only as a
  `coherence-warn` anomaly line when `anomaly-notify` is in the cell. The
  `bugfix` template's AC-2 and the `refactor` template's AC-1 Then lines
  now name the tests they check instead of "unchanged"; their AC headings
  are as before.
- T2: the `phase-build` skill's Preconditions gain a **Literal DRAFT
  review** by a fresh agent, clause by clause, before `cadence draft
  approve` (or now, with re-approval after any fix, for a DRAFT approved
  without one); step 6 gains a read-only **Literal AC pass** after the
  whole-branch review that splits the ACs into atomic clauses, marks them
  `UNPROVEN` or `WEAK` and tries a falsifying input, its predicted failures
  fixed tests first; step 7's first settle run is `cadence settle run
  --auto --dry-run`. CLAUDE.md's `### The loop and its artifacts` states
  the AC-authoring rules: one claim per AC, named example inputs and
  outputs, none of the five universal words in a Then clause, a
  `Not covered:` line, and the `UNBOUNDED_AC_THEN` warning.
- T3: `docs/reference/commands.md`'s `draft check` section documents the
  warning and corrects its exit-code sentence (warning-only exits 0, a
  block exits 2).
- Known limits, documented rather than fixed:
  - the parser's Then capture is unanchored, so a capitalised `Then`
    followed by a space or line break anywhere above an AC's Then line
    (heading, Given or When) starts the
    scanned Then-text early
    (rec-20261124-001);
  - trailing prose after the last AC in the section is folded into that
    AC's Then-text and scanned;
  - a line written as `- Not covered:` or `**Not covered:**` does not
    stop the scan.

### Phase 351 — boundary-scan names its diff base (rec-20261125-001)

**Objective.** Phase 350's first real settle, right after a worker
restart, refused at `boundary-scan` naming seven test files from earlier
phases: the merge-base call against `origin/main` came back empty, and the
gate fell back without notice to a stale local `main` several releases
behind `origin/main`. This phase makes the gate's diff base explicit: the
upstream call is retried once, a remote-tracking ref whose merge-base
still cannot be computed is refused with a named reason (naming a shallow
clone when that is the cause) instead of falling back, and the remaining
local fallback is announced on stderr. Tier `standard`.

**As built.**
- T1: `resolveMergeBase(root, integrationRef, git = gitBestEffort)` in
  `packages/core/src/git/boundary-diff.ts` is exported and takes an
  injectable git runner. It asks for the merge-base of
  `origin/<integrationRef>` and `HEAD`, retries once on an empty answer,
  then checks `refs/remotes/origin/<integrationRef>`: when the ref
  resolves it returns `{ base: null, source: 'upstream-failed', shallow }`
  from `git rev-parse --is-shallow-repository` without consulting the
  local ref; when it does not, it takes the merge-base with the local
  `<integrationRef>` (`local`) or returns `none`. Every answer is trimmed.
  `collectUnscopedTouchedFiles` adds `baseSource`, `baseSha` and `shallow`
  to its result; `baseRefResolved` stays `true` exactly for `upstream` and
  `local`. The comment on `resolveMergeBaseSync` in
  `packages/core/src/git/diff.ts` now describes how it differs; its code
  is as before.
- T2: `runBoundaryScanGate`, after the empty-declared-files fail-open,
  prints `boundary-scan: origin/<ref> did not resolve; diffing against
  the merge-base with the local <ref> ref (<sha7>)` for a `local` base,
  and refuses an `upstream-failed` base with `settle run refused:
  boundary-scan could not compute the merge-base of origin/<ref> and HEAD
  after a retry.` plus re-run advice, or with the shallow-clone variant
  that suggests `git fetch --unshallow origin (or --deepen=<n>)`. A sealed
  gate's variants drop the bypass advice and say the gate cannot be
  bypassed. Unsealed, `--allow-boundary-scan-failure` or `--force` prints
  `boundary-scan: <flag> set; scanning working-tree changes only.`, runs
  the working-tree scan and returns `flags.boundaryScanBypassed` even when
  no offender is found. The `could not resolve a base ref` notice now
  prints only for `none`. The golden table in `boundary-scan.test.ts`
  expects the local-fallback line first for its no-`origin` repositories.
- T3: `docs/reference/config.md` gains a **Diff base** paragraph after the
  `boundaryEnforcement` scope note naming the four base sources, the
  notice, both refusals and the bypass line; a patch changeset for core;
  a doc-content test.
- Known limits, documented rather than fixed:
  - the `deep-verify` diff's `resolveMergeBaseSync` keeps the old order
    (no retry, any upstream failure falls back to the local ref); only
    its comment was corrected;
  - `build task`'s record-time check treats `upstream-failed` as an
    unresolved base (working-tree files only) and prints no new notice;
  - a transient failure of the upstream-ref check itself reads as "does
    not resolve" and falls back to the local ref, now with the notice;
  - boundary-scan bypasses still do not reach `SUMMARY.gateBypasses`, and
    with both `--force` and `--allow-boundary-scan-failure` set the stderr
    line names `--force` while gate provenance records
    `--allow-boundary-scan-failure` (rec-20261125-002).

### Phase 352 — boundary-scan bypasses are recorded (rec-20261125-002)

**Objective.** Phase 351 left a bypassed `boundary-scan` refusal visible
only on stderr and in gate provenance (`skipped`, `bypassed via <flag>`):
no entry reached `SUMMARY.json.gateBypasses`, so a SUMMARY could not tell
a settle that let out-of-boundary files through, or skipped the
committed-file scan on an `upstream-failed` merge-base, from a clean one,
and the assurance grade was not capped. With both `--force` and
`--allow-boundary-scan-failure` set, the stderr line named `--force` while
provenance recorded `--allow-boundary-scan-failure`. This phase makes the
bypass as loud and durable as a bypassed failing test suite, following
the phase 346 `build-test-bypassed` design. Tier `standard`.

**As built.**
- T1: `AnomalyTypeZ` in `packages/types/src/anomaly.ts` gains
  `'boundary-scan-bypassed'` as its last member. `runBoundaryScanGate`
  names the flag by one rule, `--allow-boundary-scan-failure` when that
  option is set, else `--force`, for both bypass lines, and every bypass
  return carries `flags.boundaryScanBypass` (`flag`, `causes` in the order
  `merge-base`, `offenders`, and the offending paths) beside
  `boundaryScanBypassed: true`. The phase 351 diff-base test's two `flags`
  expectations gain the new field.
- T2: the registry takes the `boundary-scan` provenance flag from
  `flags.boundaryScanBypass.flag`, with the options-based flag as the
  fallback. `collectAnomalies` gains `boundaryScanBypass` and
  `integrationRef` (settle passes `phaseGuard.integrationRef`, default
  `main`) and emits one error-severity `boundary-scan-bypassed` event per
  cause with context `{ flag, cause, files, integrationRef }`. The exported
  `gateBypassesFromAnomalies` maps each to a `boundary-scan` gate bypass
  whose reason reads `<n> file(s) outside the declared boundary: <files>`
  or `the merge-base of origin/<integrationRef> and HEAD could not be
  computed; committed files were not scanned`; the existing
  error-severity cap in `deriveAssuranceRecord` then grades a `strong`
  settle `mixed`. The warn `files-outside-boundary` events are unchanged.
- T3: a `boundary-scan-bypassed` row in `DESIGN.md`'s anomaly table; the
  `docs/reference/config.md` **Diff base** paragraph states the flag rule
  and the `gateBypasses` record; a minor changeset for core and types; a
  doc-content test.
- Known limits, documented rather than fixed:
  - the cap only lowers `strong`; a `weak` or `unverified` grade is left
    alone, so a mock-only settle stays `unverified`;
  - a refused settle's SUMMARY still records no `gateBypasses`, as before;
  - phase 332's findings bypasses keep their opposite flag rule;
  - the new anomaly's message does not list the file names; its context
    and the `gateBypasses` reason do.

### Phase 353 — test files are type-checked (rec-20261125-004)

**Objective.** No command in the pipeline type-checked `packages/*/tests`:
each package's `tsconfig.json` includes only `src`, `tsconfig.base.json`
excludes `tests`, and vitest strips types at run time. A strict test
config measured on 2026-11-27 found 0 errors in checkpoint,
host-claude-code, host-codex, host-toolkit and testkit, 5 in types and
289 in 62 core files. This phase makes a type error in a test file fail
`pnpm typecheck` and CI, fixes types' errors, and freezes core's 62 files
as a baseline that may only shrink. Tier `standard`.

**As built.**
- T1: `packages/types/tsconfig.test.json` (noEmit, `src/**/*` and
  `tests/**/*`, `rootDir` at the repo root so tests may import sibling
  packages' source) and the `typecheck` script
  `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.test.json`. The three
  AC literals in `plan.test.ts` gain `name` and `intelligence.test.ts`
  narrows an indexed access. `spec.test.ts`'s fixture is retyped as
  `z.input<typeof SpecZ>` instead of gaining a `name`, because its
  back-compat test depends on the omission (an amendment to the DRAFT's
  AC-4 Given). A ratchet test compiles types' test config and asserts no
  errors.
- T2: the same config and script in the other six packages; core's
  `exclude` lists the 62 baseline files. The ratchet test's pure
  `checkTestTypecheckRatchet` refuses an exclusion outside `BASELINE`, a
  baseline file no longer excluded, a deleted baseline file, and a
  baseline over its cap of 62.
- T3: CLAUDE.md's `pnpm typecheck` line and an Enforcement layers bullet;
  a doc-content test. No changeset: dev tooling only.
- Known limits, documented rather than fixed:
  - the ratchet does not run `tsc`, so it cannot see a baseline file that
    has started to compile cleanly while still excluded;
  - test files are still not linted (`eslint src`);
  - core's 62 baseline files are later phases' work.

### Phase 354 — AC clause capture skips the heading (rec-20261124-001)

**Objective.** `parseDraftMd` and `parseSpecMd` captured an AC's Given,
When and Then text with three unanchored regexes over the whole AC block,
so a capitalised `Then ` in the `### AC-N:` heading (phase 350's first
DRAFT) or earlier in the Given text started the Then-text there, and
deep-verify, plan-review, spec-review and the `UNBOUNDED_AC_THEN` scan read
the garbled text. A plain line-start anchor was measured and rejected: over
the 430 DRAFT and SPEC files then in `.cadence/phases` (2015 ACs) it
blanked 56 fields, 54 of them phase 46's one-line `Given …, When …, Then …`
ACs. Tier `standard`.

**As built.**
- T1: `parseAcClauses` in the new `packages/core/src/parse/ac-clauses.ts`
  implements the clause rule: the heading line is never searched; Given,
  When and Then are found in that order, each at the first line start that
  carries it within its range, else at its first inline occurrence; each
  clause keeps the legacy terminators and is trimmed.
- T2: both parsers call it, with the block split, heading regex and
  malformed-heading refusal untouched. Tests cover a heading holding the
  label, a BOM-and-CRLF copy, an `addAcceptanceCriterion` round trip (which
  before this phase read back `clause⏎Given g2⏎When w2⏎Then t2`), and the
  `UNBOUNDED_AC_THEN` scan. A corpus test pins phases up to 353: the clause
  rule differs from the legacy capture in exactly two fields, phase 157's
  AC-2 and AC-3 Then-texts, both heading-induced.
- T3: the caveat is removed from CLAUDE.md and `docs/reference/commands.md`
  (which now states the clause rule and keeps the trailing-prose limit); a
  patch changeset for core; a doc-content test.
- Known limits, documented rather than fixed:
  - trailing prose after a section's last AC is still folded into that
    AC's Then-text;
  - a Given text holding an inline `When ` with no line-start `When ` is
    still read as the When label, as before.
  - a block whose labels are out of order (`When` above `Given`) now gets an
    empty When-text, where the legacy capture read from the first `When `;
    no AC in phases up to 353 has that shape.

### Phase 355 — build task names an upstream-failed base (rec-20261125-003)

**Objective.** Since phase 351, `collectUnscopedTouchedFiles` reports an
`upstream-failed` merge-base (`origin/<ref>` resolves but its merge-base
with `HEAD` cannot be computed, for example in a shallow clone), but
`deriveTaskTouchedFiles` passed on only `baseRefResolved`. So `build
task`'s record-time check printed `git unavailable` in a repository where
git works when no working-tree change was visible, and silently checked
working-tree changes only when one was. This phase makes the notice name
what happened. Tier `standard`.

**As built.**
- T1: `deriveTaskTouchedFiles` also returns `baseSource` and `shallow`.
  The pure `touchedFilesNotice` in `build/task-touched-files.ts` returns a
  skipped line or a partial (working-tree changes only) line for
  `upstream-failed`, with the `git fetch --unshallow origin` /
  `--deepen=<n>` fix in a shallow clone, today's `git unavailable` line for
  `none` with an empty delta, and `null` otherwise.
- T2: `build task` prints that line. The skip/run condition is written as
  `baseRefResolved || delta.length > 0` with the same outcomes as before. A
  CLI test runs `build task` in a repository whose `origin/main` is an
  orphan commit: before the change it printed `git unavailable`, after it
  the skipped line.
- T3: `docs/reference/config.md`'s **Diff base** paragraph now describes
  the two lines; a patch changeset for core; a doc-content test.
- Known limits, documented rather than fixed:
  - the record-time check still sees only working-tree changes on an
    `upstream-failed` base; it does not fall back to the local ref as it
    did before phase 351;
  - "no working-tree changes are visible" means no newly attributable
    change: files already attributed to earlier tasks are subtracted first,
    as before.

### Phase 356 — MCP tool results keep stderr notices (rec-20260822-002)

**Objective.** `buildCadenceMcpServer` built every tool result's text as
`(io.stdout() || io.stderr()).trimEnd()`, so a tool that printed a stdout
line on success lost every stderr notice: a zero-AC `cadence_settle`
reached an MCP client as `Settled 01-01` without phase 288's "zero
acceptance criteria" notice. A plain concatenation was rejected because
several tools print a JSON report on stdout under `json: true`. Tier
`standard`.

**As built.**
- T1: the pure `toolResultContent(stdout, stderr, exitCode)` in the new
  `packages/core/src/mcp/tool-content.ts`: the first text item is exactly
  the pre-356 text (`(stdout !== '' ? stdout : stderr).trimEnd()`, else
  `ok` / `failed`), and a second item carries `stderr.trimEnd()` when
  stdout was non-empty and stderr has text. A whitespace-only stdout still
  takes the first item, as before.
- T2: the server builds `content` with it; `isError`, `structuredContent`
  and the thrown-error result are untouched. An in-memory MCP test runs a
  zero-AC settle (one item before the change, two after) and pins that
  `cadence_status` with `json: true` keeps a parseable first item.
- T3: a sentence in `docs/mcp.md`'s Tools section; a patch changeset for
  core; a doc-content test.
- Amendment outside the DRAFT's `files:` (operator-approved): converting
  rec-20260822-002 to this phase failed phase 342's ledger-triage test,
  which accepted only `candidate` or `shipped` for a 342-promoted rec. Its
  promote case now also accepts `converted` with a `convertedToPhaseId`
  (`packages/core/tests/docs/phase342-ledger-triage.test.ts`), so the next
  342-promoted rec drafted into a phase passes too.
- Known limits, documented rather than fixed:
  - a client that reads only the first content item still misses the
    notices;
  - MCP resources (`resources.ts`) still return stdout only, as data.

### Phase 357 — typecheck burn-down: declare the scripts tests import (rec-20261127-001)

**Objective.** First burn-down batch for phase 353's test-typecheck
baseline. Measured on 2026-11-27 with core's `tsconfig.test.json` and no
exclusions (62 files, 289 errors), 14 baseline files shared one cause: they
import the repo-root `scripts/check-audit-exceptions.mjs`,
`check-lockfile-overrides.mjs`, `publish-proof.mjs` and
`release-integrity.mjs`, which had no type declarations (TS7016), leaving
callback parameters implicitly `any` and one downstream TS2339. Tier
`standard`.

**As built.**
- T1: a hand-written `scripts/<name>.d.mts` beside each script (no `any`;
  `unknown` only for raw parsed input), written by a dispatched
  implementer and re-verified on the main thread. A parity test checks
  that each declaration names exactly the script's exports. The `.mjs`
  runtime code is unchanged.
- T2: the 14 files left core's `exclude` and the ratchet's `BASELINE`,
  which now holds **48** entries with `BASELINE_CAP` lowered from 62 to 48
  (phase 353's literal tests and titles updated, new `357-01/AC-2` and
  `AC-3` tests added). The residual errors needed only type-only test
  edits: `as const` on one failure literal in
  `check-lockfile-overrides.test.ts`, and three `spawnSync` test-double
  casts in `release-integrity.test.ts` routed through `unknown`. No
  declaration needed changing.
- T3: a doc-content test; no changeset (dev tooling only).
- Known limits, documented rather than fixed:
  - `release-integrity.d.mts`'s option bags take an explicit `undefined`
    (`?: T | undefined`), as the runtime does, under
    `exactOptionalPropertyTypes` (whole-branch review);
  - the declarations are hand-written, so a script's signature can drift
    from its `.d.mts`; the parity test catches renamed or missing exports,
    and the importing tests' compile catches only the shapes they use;
  - turbo does not hash `scripts/`, so editing `scripts/*` alone (a `.d.mts`
    or a `.mjs`) invalidates neither core's cached `typecheck` nor its
    cached `test` locally (CI runs uncached).

### Phase 358 — typecheck burn-down: doctor and intelligence fixtures (rec-20261129-001)

**Objective.** Second burn-down batch for the test-typecheck baseline.
Measured on 2026-11-29 with core's `tsconfig.test.json` and no exclusions
(48 files, 256 errors), two causes accounted for 12 files and 159 errors:
`tests/doctor/run.test.ts`'s `findCheck(checks: { name: string }[], …)`
returned `{ name: string }`, so its 70 reads of `.severity` / `.detail` /
`.remediation` failed (TS2339); and 11 `tests/intelligence` files typed
ledger fixtures as the parsed shape while omitting fields the Zod schemas
fill by default (`supersedes` on decisions, `archived` on the
recommendation ledger), 89 errors. Tier `standard`. Only test files change.

**As built.**
- T1: a generic `findCheck<T extends { name: string }>` in the doctor test,
  and the defaulted fields written out with their default value (`[]`) in
  the 11 intelligence files (before the `...p` spread in fixture helpers),
  plus `status: 'active' as const` on one widened literal in
  `context.test.ts`. The edits came from the DRAFT reviewer's scratch
  prototype and were proven insertion-only on the main thread (86 changed
  lines). The DRAFT's `z.input` fallback was dropped at review: a fixture
  typed as the schema's input re-creates the same error at an output-typed
  call site, and no test needed the field absent.
- T2: the 12 files left core's `exclude` and the ratchet's `BASELINE`,
  which now holds **36** entries with `BASELINE_CAP` lowered from 48 to 36
  (phase 353's count-bearing tests updated, phase 357's retitled without a
  count, new `358-01/AC-1` and `AC-2` tests).
- T3: a doc-content test; no changeset (test-only).
- Known limits, documented rather than fixed:
  - `tests/intelligence/store.test.ts` has the same defaulted-field error
    plus three TS2739 and one TS2532, and stays in the baseline;
  - each batch updates the earlier phases' count literals in the ratchet
    test.

### Phase 359 — typecheck burn-down: AC name and diffCapBytes fixtures (rec-20261130-001)

**Objective.** Third burn-down batch for the test-typecheck baseline.
Measured on 2026-11-30 with core's `tsconfig.test.json` and no exclusions
(36 files, 97 errors), 11 files failed only because fixtures typed as a
schema's parsed output omitted a field the schema fills by default: an
acceptance criterion's `name` (`.default('')`, 6 files, 25 errors) and the
verifier config's `diffCapBytes` (`.default(262144)`, 5 files, 13 errors),
the cause phase 358 fixed for `supersedes` and `archived`. Tier `standard`.
Only test files change.

**As built.**
- T1: the defaulted field written out with its parsed default in each
  erroring fixture (`name: ''`, `diffCapBytes: 262144`). The edits came
  from the DRAFT reviewer's scratch prototype and were proven
  insertion-only on the main thread (28 changed lines). No test depended
  on the field being absent; `config-explain/render.test.ts` already wrote
  `diffCapBytes: 262144` in one fixture.
- T2: the 11 files left core's `exclude` and the ratchet's `BASELINE`,
  which now holds **25** entries with `BASELINE_CAP` lowered from 36 to 25
  (count literals in the 353, 357 and 358 test bodies updated, new
  `359-01/AC-1` and `AC-2` tests).
- T3: a doc-content test; no changeset (test-only).
- Known limits, documented rather than fixed:
  - the 25 files left have no shared cause: four fail because
    `src/verify/code-review.ts` does not export `Finding` (a source change),
    the rest are `possibly undefined`, implicit `any` and single-file
    one-offs;
  - each batch still edits the earlier phases' count literals in the
    ratchet test (the DRAFT review caught phase 357's in-body literals,
    which phase 358 had left after retitling).

### Phase 360 — clear the cross-spawn critical advisory (rec-20261201-001)

**Objective.** GHSA-ghv9-86vm-4v8m (`cross-spawn` `>=7.0.0 <7.1.0`,
critical: command injection on Windows when spawning batch files; patched
7.1.0), published 2026-12-01T02:58Z, failed the security workflow's `audit`
job on every branch, `main` included, blocking merges (PR 627).
`cross-spawn@7.0.6` resolved through the root devDependency `eslint` and
through `@modelcontextprotocol/sdk`, a production dependency of the
published `cadence-core`; only the SDK's stdio client uses `cross-spawn`,
and core never imports it. Tier `standard`.

**As built.**
- T1: a major-scoped caret floor in the root `pnpm.overrides`,
  `"cross-spawn@^7.0.0": "^7.1.0"`, and a regenerated `pnpm-lock.yaml`
  (`cross-spawn` 7.0.6 → 7.1.2). `pnpm audit`: 0 critical, 0 high (the 10
  moderate and 3 low advisories predate this phase and do not block a
  merge). A doc test reads the committed files to pin the floor, the
  resolved version and the unchanged published manifests.
- T2: a doc-content test; no changeset (no published package changes) and
  no audit exception (the advisory is fixed).
- Known limits, documented rather than fixed:
  - the fix is repository-local, as in phase 338: a fresh downstream
    install of `cadence-core` already resolves `cross-spawn` 7.1.x through
    the SDK's caret, but a downstream lockfile pinned at 7.0.6 stays on it
    until refreshed;
  - the DRAFT first called `cross-spawn` dev-only; the literal review
    found the SDK path, and the DRAFT, the rec and both PRs were corrected.

### Phase 361 — docs sync: correct false statements and fill guide gaps (rec-20261201-002)

**Objective.** Bring the user-facing docs back in line with the code after an
operator-approved audit (2026-12-01), folding in rec-20260809-004 (README's
zero-prompt `init --demo` claim) and rec-20260726-006 (no `boundary-scan` row
in the gate universe). Tier `standard`.

**As built.**
- T1: README's CI section names Ubuntu, macOS and Windows and the three
  required checks; both READMEs drop "zero prompts"; README's and
  `docs/README.md`'s guide lists link exit codes, team rollout, the demo,
  the npm scope migration and CONTRIBUTING.md.
- T2: MCP tool counts corrected to `TOOLS.length` in three guides; DEMO.md's
  "`.skip` is NOT caught" section became a caught bonus beat from a real,
  dated replay; AGENTS.md points at CONTEXT.md, DESIGN.md, the decision
  ledger and CLAUDE.md; two pending changesets no longer describe gaps
  phases 352 and 354 closed; the Release re-run rule (CLAUDE.md,
  `docs/release.md`, the `release-cut` skill) is now "verify first; after a
  partial publish wait out the registry cache, then re-run", since pnpm
  9.12's `pnpm -r publish` skips published versions. The skill joined AC-7
  by an in-BUILD DRAFT amendment.
- T3: the gate total is 15 (3 always-fire, 11 deltas, and `boundary-scan`
  outside the matrix) in concepts.md, config.md, CLAUDE.md, CONTEXT.md and
  `cadence explain`; concepts.md gains a settle-time boundary-scan section;
  `--allow-boundary-scan-failure` is in both bypass tables and its help text
  names the merge-base refusal, the `gateBypasses` record and the `mixed`
  cap. A patch changeset covers the two source strings.
- T4: cli.md uses `--preset`; claude-code.md explains hooks that stay silent
  outside the repository root (`host-hooks-liveness`); CONTRIBUTING.md
  covers the Node floor, git hooks, the test typecheck ratchet, required
  checks and changesets.
- Known limits, documented rather than fixed:
  - `docs/agents/domain.md` still describes a `docs/adr/` layout
    (rec-20261201-004);
  - `cadence explain tiers` claims the coherence check verifies the tier,
    which nothing wires (rec-20261201-003); this phase declared `standard`
    with more files than that tier's documented cap;
  - the quickstart's sample DRAFT and concepts.md's structure were left for
    a later phase.

### Phase 362 — phase-scoped skill audit (rec-20260917-006)

**Objective.** Make skill-audit prove a required skill ran during the slice
being settled, folding in rec-20260917-008 (config.md's "invoked during a
phase" claim, false until now). `state.skillAudit.invoked` was append-only
and never reset, so one invocation in a long-lived checkout satisfied every
later slice there. Tier `standard`.

**As built.**
- T1: optional `state.skillAudit.lastInvokedAt` (no default); the
  skill-invoke hook stamps every invocation, a repeat included, with the
  dispatcher's clock, through the pure `applySkillInvokeAt` (capped at 100,
  evicting the oldest stamp, unparseable first). `invoked` keeps its writer.
- T2: `runSkillAuditCheck` counts only stamps at or after the active draft's
  `openDrafts[].since` (the slice-open anchor phase 336 also uses), through
  pure `sliceOpenTime`, `skillsInvokedSince` and `sliceInvokedSkills`; a
  missing skill's refusal, dry-run and bypass text says why (`before this
  slice opened`, `no invocation time recorded`); no usable open time falls
  back to the whole history with a stderr notice, printed only when
  something is required. Both SUMMARY paths build `skillAudit` explicitly,
  so the stamps never reach a SUMMARY and `invoked` is the slice's list.
- T3: config.md, commands.md, claude-code.md and packs-design.md describe
  the window; a minor changeset carries the upgrade note.
- Known limits, documented rather than fixed:
  - invocations recorded before this release carry no time, so a required
    skill must be invoked again inside an open slice after upgrading;
  - the window starts at `draft new`, so a required skill run before the
    slice's DRAFT exists does not count.

### Phase 363 — skill stamps leave state.json (rec-20261203-003)

**Objective.** Fix the stamp race the Codex review of v1.77.0 found in phase
362 (findings 362-1, 362-3, 362-4): stamps in `state.json` written without the
revision check could lose a structural commit, be erased by a stale commit,
and were audited from settle's start-of-run copy. Tier `complex`: the first
phase drafted and built in a cloud session and settled on the PC with Codex
under dec-20261203-001.

**As built.**
- T1: new `state/skill-stamps.ts` (pure `applySkillInvokeAt`, moved from
  hooks; `mergeSkillStamps`; `parseSkillStamps`; best-effort
  `readSkillStamps` and `writeSkillStamp`). The skill-invoke hook writes
  a new, uniquely named entry in `.cadence/local/skill-stamps/` on every
  invocation (append-only; the newest entry per skill counts); a repeat never
  writes `state.json`; a first one commits `invoked` only.
  `StateBackend.stampSkillInvocation` is gone.
- T2: `runSkillAuditCheck` and `sliceInvokedSkills` take the stamps as data;
  settle reads them right before the audit and records that read in the
  success SUMMARY; a refused SUMMARY reads them fresh. v1.77.0's
  `lastInvokedAt` is still read and merged.
- T3: config.md, commands.md, packs-design.md; a patch changeset.
- Known limits, documented rather than fixed:
  - `cadence state save`/`load` does not carry the stamps, so a slice
    moved between machines needs its required skills invoked again on the
    settling machine;
  - a first invocation during a long settle still bumps `revision` and can
    make settle's final commit refuse, as before this phase;
  - settle reads the stamps file on every run, so a corrupt file prints its
    notice even when nothing is required (whole-branch review, accepted).
- Settle-time Codex code review (PC), two dry runs. First: one HIGH,
  concurrent hooks overwriting each other's stamps in a single file (a
  20-way concurrent write test lost 19 stamps). Second, on one file per
  skill: two HIGHs, an eviction deleting a stamp refreshed after its listing,
  and an older same-skill write renaming over a newer one, plus a MEDIUM, read
  errors treated as eviction. Fixed by append-only entries (never
  overwritten; the newest per skill counts; pruning deletes only listed,
  superseded entries) and by reporting non-ENOENT read errors. Third: one
  HIGH, a read missing a skill whose listed entry was pruned mid-read by a
  hook that had just written a newer one; fixed by re-listing (up to five
  listings) whenever an entry vanishes. Fourth: one HIGH, a hex-encoded
  file-name prefix passing the 255-byte limit for skill names of 107+
  characters, fixed by a fixed-size SHA-256 prefix; and a MEDIUM, a listing
  error other than ENOENT read as an empty directory, now reported. DRAFT
  amended in BUILD.
- Whole-branch review fixes: the unreadable-file notice prints once on a
  skill-audit refusal (the refused SUMMARY reuses the audit's read); an
  unreadable stamps file no longer costs other skills' stamps (a hook replaces
  only its own skill's file); AC-4's test now requires
  `state.json` byte-identical, which v1.77.0's code fails.

### Phase 364 — skill-audit slices counted by key, not clock (rec-20261203-004)

**Objective.** Close the clock hole the Codex review of v1.77.0 found in
phase 362 (finding 362-2): the slice window compared stamp times with the
draft's opening, so a clock that moved back, or a slice moved to a machine
whose clock runs behind, could let an invocation from before the slice
count. Tier `complex`: drafted and built in a cloud session, settled on the
PC with Codex under dec-20261203-001.

**As built.**
- T1: `openDrafts` entries gain an optional `key` (a random UUID) that
  `draft new`, and `draft approve` when it creates the entry, record. Stamp
  entries gain `slice`: the hook writes the active draft's key, or `"none"`
  with no keyed draft active, and never writes `state.json` for it. Pruning
  keeps each skill's newest entry plus its newest entry for every key in
  `openDrafts`.
- T2: `readSliceStamps` returns, from one listing, the times (phase 363's
  read), the times of entries with no `slice` field, and the skills stamped
  with the asked-for key. In a keyed slice the invoked list is the keyed
  skills plus unkeyed stamps at or after the opening, sorted; a miss reads
  `<skill> (no invocation in this slice)`. Settle asks for the active key at
  both of its reads.
- T3: config.md's `skillAudit` section; a patch changeset.
- Known limits, documented rather than fixed:
  - drafts opened before this release have no key and keep the time window;
  - pre-364 stamp entries and v1.77.0's `lastInvokedAt` still count by
    time, so one stamped in the future keeps matching until the clock
    passes it;
  - a core older than this change drops the key from `state.json` (Zod
    strips it), and a pre-364 hook prunes keyed entries;
  - an invocation counts for the draft active when it ran;
  - a hook racing `draft new` stamps the key of the state it read.
- Settle-time Codex code review (PC), first dry run: one HIGH, a delayed
  hook pruning with stale open keys deleting a newer slice's stamp. Fixed by
  re-reading the open keys from `state.json` after the stamps are listed
  (nothing is pruned if that read fails); DRAFT amended in BUILD.
- Settle-time Codex code review, first real settle (attempt 1 of 3): one
  HIGH, the changeset naming only core though `cadence-types` gained
  `openDrafts[].key`. Not a defect in practice (`.changeset/config.json`'s
  `fixed` group bumps and publishes all five packages together, as
  `changeset status` showed), but the changeset now names types too.
- DRAFT reviewed twice by a fresh-context reviewer before approval: the
  first pass found an IDLE invocation stamped with no `slice` would still
  count by time (fixed by writing `"none"`), and pruning that could delete
  a slice's older entry when another skill was written (fixed by keeping
  the newest entry per open key for every skill).

### Phase 365 — skill-stamp cap never evicts an open slice's skill (rec-20261203-005)

**Objective.** Close Codex finding 362-5, which outlived phases 363 and 364:
past the 100-skill stamp cap, `planSkillStampDeletions` evicted the skill
whose newest stamp was oldest and deleted every one of its files, including
the newest entry for an open slice's key that phase 364 meant to keep. A
required skill invoked early in a keyed slice, followed by 100 other
distinct skills, lost its stamp and settle refused. Tier `complex`: drafted
and built in a cloud session, settled on the PC with Codex under
dec-20261203-001.

**As built.**
- T1: a skill with a listed entry whose `slice` is in `keepKeys` (an open
  slice) is exempt from the cap; the cap evicts only among the other skills,
  oldest newest-stamp first (unparseable first), never the skill just
  written, until at most 100 skills remain or no candidate is left. Nothing
  is evicted when the skill just written is missing from the listing.
  `applySkillInvokeAt`'s ranking moved into a shared private helper, its
  behavior unchanged.
- T2: config.md's `skillAudit` section documents the cap and the exemption;
  a core patch changeset.
- Known limits: keyless (pre-364) slices get no exemption; the store can
  exceed 100 skills by the skills open slices hold.
- DRAFT reviewed by a fresh-context reviewer before approval (Approve with
  nits; all seven applied: three added ACs, AC-2 names its read, docs and
  records split). The DRAFT's `files:` lines first lacked backticks, so the
  parser read no files and the build-time boundary check was skipped; fixed
  and re-approved in BUILD.

### Phase 366 — SessionStart names the freshest SESSION handoff (rec-20261210-002)

**Objective.** Checkpoint design Phase 5 (rehydrate), decided small by D-CH
(dec-20261210-002): after `/clear` or compaction a new session got only the
loop banner and never learned of the SESSION handoff the checkpoint Stop gate
had just made it write (live capture, 2026-12-10). Tier `standard`: hooks and
handoff code only.

**As built.**
- T1: `findSessionHandoffPointer` (`packages/core/src/handoff/session-pointer.ts`)
  resolves the doc through `locateFreshestHandoff`, the function `cadence
  resume` uses, and returns a repo-relative forward-slash path plus `label`
  and `generated_at` from the front matter only; `renderSessionHandoffPointerLine`
  prints `Session handoff: <path> (label: …, generated_at: …) — cadence resume
  replays it`, leaving absent parts out.
- T2: the SessionStart banner carries the line after the draft lines and
  before any `Pre-compaction record:` line; the dispatcher's lookup is
  best-effort. Phase 345's with-SESSION banner expectations now include the
  line (an intended output change; the exact-output assertions stay).
- T3: the false comment in `packages/checkpoint/src/session-start.ts` (core
  "already runs `cadence resume`") corrected.
- T4: `commands.md` and `claude-code.md` document the line; core patch
  changeset.
- Not gated on the SessionStart `source` (HookContext carries none); the line
  also prints on `resume`, where it is harmless.
- Built inline, test-first, without the `phase-build` skill; settled with
  `--allow-skill-audit-miss` (recorded in `gateBypasses`). The standard tier
  runs no code-review gate, so Codex reviewed the diff by hand after settle
  (`codex exec`, read-only): three findings. Fixed after settle: a UTF-8 BOM
  before the front matter dropped `label` and `generated_at` (BOM stripped, a
  test added); the docs overstated the match with `cadence resume`, which can
  also offer sibling worktrees' handoffs (reworded, full ranking order
  documented). Accepted as a known limit: the lookup reads every handoff doc
  on each SessionStart, and with a pre-compaction record the directory is
  scanned twice — 11.5 ms for this repo's 42 docs against a ~700 ms hook.

### Phase 367 — local hook commands the host's hook shell can run (rec-20261210-001)

**Objective.** `install --local` wrote `node <shim> hook --cadence "node
<core>"` with unquoted win32 backslash paths; under Git Bash every Cadence hook
failed with `MODULE_NOT_FOUND`. Tier `standard` (installer, shim transport,
doctor). Operator decision: shape C, a `--core-cli <path>` shim flag.

**As built.**
- T1: host-toolkit `formatHookPath` / `buildLocalShimPart` /
  `buildLocalHookCommand` (style `quoted`: single quotes, refusing quote
  characters or newlines; style `cmd`: unquoted, refusing whitespace and
  `" % ^ & | < > ! ( )`; backslashes to `/` only on win32), and pure
  `planCoreCliSpawn` / `planShimCoreSpawn`.
- T2/T3: both installers take `platform` (default `process.platform`).
  Claude Code writes `node '<shim>' hook --core-cli '<core>'` everywhere
  (it runs hooks through Git Bash or PowerShell, measured). Codex writes the
  same on Linux/macOS and, on win32, where it runs hooks through `cmd.exe`,
  `node C:/…/cli.js hook --core-cli C:/…/index.js`. Both shims gain
  `--core-cli`, run with their own node and no shell; it overrides `--cadence`.
  The two `local-roundtrip` tests now run through the host's real shell
  (PowerShell for Claude Code and `cmd.exe /d /s /c` for Codex on win32,
  `sh -c` elsewhere) instead of `shell: true`.
- T4: `cadence doctor`'s `host-hooks` and `codex-hooks` warn (no fix id) on a
  managed command still holding a backslash path.
- T5: `commands.md`, `claude-code.md`, a doc test, and a lockstep patch changeset.
- Codex review 1 (before settle) found Codex's win32 shell is `cmd.exe`, so
  the single-quoted form first built for Codex would have broken it (measured:
  `MODULE_NOT_FOUND`), plus three smaller issues (POSIX backslashes,
  `--local` + `--cadence`, empty `--cadence`). The DRAFT was amended in BUILD
  (ACs 13–17) and re-approved. Codex review 2: no high/medium; its low
  (the Codex warning wrongly blamed Git Bash) fixed. Both reviews and the PC
  measurements are saved beside the DRAFT.
- The new shim tests strip `NODE_V8_COVERAGE` from the spawned shim; local
  coverage runs on Windows also produced intermittent all-zero reports that
  did not reproduce on re-run (CI is the record).
- Built inline; settled with `--allow-skill-audit-miss` (operator-approved).
  Files changed outside the DRAFT's `files:` lists: the existing shape
  assertions in both adapters' `install.test.ts` and `local-roundtrip.test.ts`
  and in `powershell-transport.test.ts`, updated to the new form (settle
  flagged `host-codex/tests/local-roundtrip.test.ts`).
- Not done: an interactive Codex session running the installed hook.

### Phase 368 — checkpoint silent passes (rec-20261210-003, rec-20261203-001)

**Objective.** Two ways the checkpoint Stop gate let a session go without a
validated handoff and said nothing: an invalid doc left unchanged after a
block passed silently forever (the validator round trip moved `since` past the
doc), and a session reset (`startup`, `clear`, `compact`) while armed dropped
the owed handoff without a trace. Tier `complex` (it changes what a gate does;
dec-20261203-001). Operator decisions: report a reset like a force-release;
a fresh turn with the unchanged invalid doc stays silent (CMD-D).

**As built.**
- T1: the store keeps `armedAt` (set on `idle -> armed`, carried across
  `armed <-> written`, dropped on settle) and a sticky `lastResetArmedAt`
  (stamped on the guarded `armed -> idle` edge); a malformed sticky key makes
  both writers refuse, like `lastForcedAt`.
- T2: the Stop gate looks for the newest doc after `armedAt ?? since` and
  passes `handoffDocIsNew`. A doc that is not new counts as no doc on a fresh
  turn and is re-checked while `stop_hook_active`, so the ceiling of 3 and its
  force-release are reached. A pre-368 store keeps the old cutoff.
- T3: a SessionStart walk that crosses `armed -> idle` prints one stderr line
  (source, arming time, and the newest pre-compaction record when written
  after the arming); core exports `findNewestPrecompactRecord` for it.
- T4: settle reads both stamps in one parse; a `lastResetArmedAt` at or after
  the draft opened records `{ gate: 'checkpoint-stop', flag: 'session-reset',
  severity: 'error' }` and a `checkpoint-reset-while-armed` anomaly.
- T5: `docs/concepts.md`, a doc test, a minor changeset for core and types,
  and evidence on rec-20261203-002 that its paths should include
  `packages/checkpoint/src/`.
- Built inline. Files changed outside the first `files:` lists: the phase-352
  test that pinned `boundary-scan-bypassed` as the enum's last member (the
  DRAFT was amended in BUILD and re-approved).
- Codex review 1 (before settle): one medium — `Date.parse` rolls an
  impossible date over (`2026-02-31` becomes March 3; hour 24 is accepted), so
  a malformed stamp could count as a reset during the draft. Both validators
  (settle and the store's copy) now require a real calendar instant; this also
  covers phase 336's `lastForcedAt`. Codex review 2: no high/medium; its low
  (years 0-99 through `Date.UTC`) fixed. Both saved beside the DRAFT.

### Phase 369 — publish the checkpoint package (rec-20261210-004)

**Objective.** Make `packages/checkpoint` the sixth published package
(D-CI, dec-20261210-003) as `@thomas-powers-jr/cadence-checkpoint` (D-CK,
dec-20261212-001) with the bin `cadence-checkpoint` (D-CM, dec-20261212-003),
in the lockstep `fixed` group. Install stays opt-in. A `checkpoint-hooks`
doctor check reports whether the Stop hook, SessionStart hook and statusline
sensor are installed. Docs gain an install page that says what the threshold
measures (D-CL, dec-20261212-002: `used_percentage` is a percentage of Claude
Code's auto-compact window from 2.1.336; the null fallback reads low and is
documented, not changed). Tier `complex` (it changes the release surface).
Publishes nothing itself: the first publish is the next release.

**As built.**
- T1: the manifest drops `private`, takes core's version, ships `dist`, `bin`,
  a README and a LICENSE, renames the bin, and joins the `fixed` group, so
  `discoverPublicPackages` finds six packages. Tests that pinned the old
  facts (331-01/AC-10, the phase 329 fixed-group list, two usage-line
  assertions) were rewritten to the new truth.
- T2: `CHECKPOINT_MANAGED_BY` and `CHECKPOINT_STATUSLINE_COMMAND_RE` move into
  core (`doctor/checkpoint-hooks.ts`); checkpoint imports them. A test guards
  that core never imports checkpoint.
- T3: `checkpoint-hooks` reads project `settings.json`, `settings.local.json`
  and `~/.claude/settings.json` (a part counts if present in any); all three
  or none is `ok` (none says opt-in), one or two is a `warning`. `DoctorEnv`
  gains an optional `homeDir` for tests. After review: a leading UTF-8 BOM is
  stripped before parsing (the installers keep one), and the user file is
  read from `CLAUDE_CONFIG_DIR` when that is set. An older checkpoint test
  (331-01/AC-7) that forbade any doctor mention of `checkpoint` now holds the
  new check to "unchanged by the state files" instead.
- T4: `docs/checkpoint-install.md` (routed under Guides), CLAUDE.md and the
  release-cut skill count six published packages, DESIGN.md records that
  default-on is not yet.
- A literal DRAFT review before dispatch found eleven gaps, including three
  existing tests the change would break; the DRAFT was fixed and re-approved.
- Risk carried to the release: the first publish of a new package name needs
  an `NPM_TOKEN` allowed to create packages; a dry run cannot show that.

### Phase 370 — hook shims survive a core that exits before reading stdin (rec-20261211-001)

**Objective.** Both hook shims wrote the payload into core's stdin with no
`'error'` listener, so a core that exited before reading it crashed the shim
(`EPIPE`, or `EOF` on Windows) with exit 1 and a stack trace instead of core's
exit code. This was the likely cause of the macOS-only flake in both
packages' `shim-core-cli.test.ts`, which failed three times on 2026-12-11
(PR #655 and twice on PR #657). Reproduced locally with a 2 MB payload: 40 of
40 and 20 of 20 crashes. Tier `standard` (host adapters only).

**As built.**
- T1: `guardChildStdin` in a new `@thomas-powers-jr/cadence-host-toolkit/child-stdin`
  subpath attaches a persistent `'error'` listener: `EPIPE`, `EOF` and
  `ECONNRESET` are ignored, any other write error prints one `hook shim:`
  stderr line, and it never throws. `docs/host-adapters.md` now names the
  toolkit's four subpaths.
- T2: both shims call it between `spawn` and the first write; nothing else in
  routing, translation or exit handling changed. New end-to-end tests in
  both packages use a stub core that exits 7 without reading stdin and a
  payload with a 2,000,000-character pad, which makes the race happen on
  every run: red before the fix, green after (40 of 40 and 20 of 20 clean in
  the repro script).
- Not covered: the Claude Code PreCompact one-stderr-line promise can gain a
  second line on a rare non-pipe write error.

### Phase 371 — warn when a gate-changing phase is declared below complex or settles without a real review (rec-20261203-002)

**Objective.** dec-20261203-001 makes it a rule that a phase whose DRAFT
`files:` touch gate code declares `tier: complex` and settles where a real
review agent can run. Nothing checked it, which is how phases 349–362 settled
with no recorded AI review. Add the warnings, neither of which blocks. Tier
`complex`: the phase touches `services/settle.ts`, so it falls under its own
rule and settles on the PC with Codex.

**As built.**
- T1: `verification.gateChangingPaths` (glob patterns, default `[]`, so the
  check is off unless a project opts in), set in the field default, the
  object-level literal and `defaultConfig`. This repo's config lists
  `packages/core/src/gates/**`, `checks/**`, `verify/**`,
  `services/settle*.ts` and `packages/checkpoint/src/**`. The demo and
  tutorial `SANDBOX_CONFIG` literals gained `gateChangingPaths: []`
  (dec-20261212-004).
- T2: `matchGateChangingFiles` in a new `coherence/gate-change.ts`;
  `coherenceCheck` takes an optional fourth argument and adds a warn-severity
  `GATE_CHANGE_TIER` issue when a `quick-fix` or `standard` draft's task
  files match. `draft check` reads config best-effort before the check, so an
  unparsable config.json still lets a clean draft pass.
- T3: `gateChangeReviewGaps` reads the settle's `code-review` and
  `deep-verify` entries in `gates[]`; a missing, skipped, mock, fallback or
  empty-diff review, a review with no recorded provider, or a deep-verify
  verifier failure bypassed via `--allow-verifier-failure` is a gap
  (dec-20261212-005, dec-20261212-006). Settle emits a warn-severity
  `gate-change-unreviewed` anomaly, recorded as a
  `{ gate: 'gate-change-review', flag: 'unreviewed', severity: 'warn' }`
  entry in `SUMMARY.gateBypasses`; warn severity, so no assurance cap.
- Profile-blind by design: under the `auto` profile, or `strict × complex`
  without `--deep`, a gate-changing settle records the warning even at tier
  `complex`.

### Phase 372 — `--json` output for the mutating loop commands, with structured refusal reasons (rec-20261030-001)

**Objective.** Studio drives cadence-core as a subprocess and had to regex
human text such as `Approved 342-01; loopPosition=BUILD`. Give the nine
mutating loop commands (`draft new`, `draft set-objective`, `draft add-ac`,
`draft add-task`, `draft check`, `draft approve`, `build task`, `settle run`,
`spec approve`) a `--json` flag that prints one result envelope, and make each
refusal say where it stopped. Tier `complex`: the phase touches
`services/settle.ts`, so it settles on the PC with Codex.

**As built.**
- T1: `cli/json-output.ts` — the pure `buildJsonEnvelope` (`{ command, ok,
  exitCode, data, refusal }`; `refusal` is `null` on exit 0, otherwise
  `{ at, reason }`, with the reason falling back to the stderr written during
  the run) and `runJsonCommand`, which routes stdout-bound text (including
  direct `process.stdout.write` calls such as prompts) to stderr, captures
  stderr, restores both writes in `finally` and prints the envelope.
  `services/io.ts` gains `CommandRefusal` and `refuse()`.
- T2/T3: every non-zero return in the seven services behind the nine
  commands carries `data.refusal` with an `at` from a closed per-command list;
  settle reuses the `DryRunRefusal` it already built for `--dry-run`. Gate
  refusals that print their own reason (`coherence`, `approve`, `plan-review`,
  `per-task-verify`) carry `at` only, and the envelope reads the reason from
  stderr. MCP tools gain `refusal` in `structuredContent`.
- T4: `--json` on the nine commands; `build task`'s value checks and settle's
  `--dry-run` usage check become `usage` refusals. Without `--json` each
  command prints what it printed before.
- T5: `docs/reference/commands.md` documents the flag and the envelope.

### Phase 373 — name the remote-tracking ref in full where Cadence reads `origin/<integrationRef>` (rec-20261203-006)

**Objective.** Git resolves the short name `origin/main` through
`refs/tags/` and `refs/heads/` before `refs/remotes/`, so a local branch
literally named `origin/main` stood in for the remote. At `HEAD`, it made the
boundary-scan merge-base `HEAD` itself, so the committed-file scan came back
empty and the gate passed (Codex finding 351-1). Tier `complex`: the change
moves the base of the boundary-scan gate and of the diff the review agents
read.

**As built.**
- `resolveMergeBase` (`git/boundary-diff.ts`, the boundary-scan and
  `build task` boundary base), `resolveMergeBaseSync` (`git/diff.ts`, the
  review-diff base) and `gatherOccupancy` (`phases/occupancy.ts`, upstream
  phase claims) pass `refs/remotes/origin/<integrationRef>` to git. Printed
  text and the occupancy `location` still read `origin/<integrationRef>`; the
  local fallbacks are unchanged.
- Real-git tests build the trap (a local `origin/main` branch) and failed on
  the old code. `intelligence/scan.ts`'s hardcoded `origin/main...HEAD` is
  left for a separate fix.

### Phase 374 — hooks resolve the project root from a subdirectory (rec-20261212-001)

**Objective.** With the session's current directory in a project
subdirectory (`packages/core`), every Cadence hook failed with no visible
message. `cadence hook` took the hook payload's `cwd` as the project, found no
`.cadence/` there and stopped at `CADENCE not initialized here`; this
repository's own hook commands were also relative paths, so node could not
even find the shim. Phases 372 and 373 lost skill-audit stamps this way.

**As built.**
- `cadence hook` walks up from its working directory to the nearest directory
  holding `.cadence/config.json` or `.cadence/state.json`
  (`hooks/project-root.ts`), stopping at the first `.git` entry, and uses it
  for the dispatcher and the handler context. The marker is a file, so
  `~/.cadence/` (onboarding state only) is never a project, and a worktree
  stops at its own root. With no root it keeps the working directory.
- From a subdirectory, relative entries in the payload's `files` list are made
  absolute against the working directory first, since the boundary checks
  rebase only absolute paths: Codex names edited files relative to the
  session's directory (whole-branch review finding I-1).
- This repository's managed hooks now find the shim and core through
  `"$(git rev-parse --show-toplevel)/…"`, which Git Bash and PowerShell both
  expand. Real-CLI tests run `session-start`, `skill-invoke` and
  `pre-tool-edit` from a subdirectory. Checkpoint's own walker is unchanged.

### Phase 375 — the DRAFT parser reads bare `files:` paths and `draft check` warns on unread text (rec-20261214-001)

**Objective.** The DRAFT parser kept only backticked paths on a task's
`- files:` line, so a bare line such as `- files: src/a.ts, src/b.ts` parsed to
no files while `draft check` said `coherence: OK`. The task's boundary checks,
dispatch overlap detection and the `GATE_CHANGE_TIER` warning then saw
nothing. Phase 374's DRAFT settled this way.

**As built.**
- `parseFilesLine` (`parse/draft-parser.ts`): a line with a backtick keeps the
  backtick-only parse; a line starting with `(`, `_(`, a dash or the whole
  word `none`/`n/a` declares no files; any other line is split on commas
  outside braces, and each piece with no whitespace, parenthesis, backtick,
  brace or quote is a path. Other pieces go on the new optional `Task.filesDropped`. The files
  line is now read only from a line start.
- An empty `- files:` line no longer captures the next line as its value
  (`[ \t]*` in place of `\s*` after the colon).
- `coherenceCheck` adds the warn-only `FILES_NOT_PARSED` issue for a task
  with `filesDropped`. Across the committed DRAFTs, only phase 374's three
  tasks change: they now declare their files.

### Phase 376 — `cadence handoff` keeps a dotted branch name whole (rec-20261009-001)

**Objective.** `readGitFacts` read the branch from the `git status --short
--branch` header with `/^## (?:No commits yet on )?([^.\s]+)/`, which stopped
at the first `.` to drop the `...origin/<branch>` suffix, so a SESSION doc on
`docs/session-handoff-v1.81.0` recorded `docs/session-handoff-v1`.

**As built.**
- `parseStatusBranch` (`handoff/git-facts.ts`, pure, exported) strips `## `
  and `No commits yet on `, cuts at the first `...` and the first whitespace,
  and falls back to `HEAD` for a detached, empty or non-`## ` header.
  `readGitFacts` uses it, so `cadence handoff` gets the whole name. The
  PreCompact record already read the name from `rev-parse --abbrev-ref HEAD`
  (phase 345); only its fallback changes. Committed SESSION docs with a cut
  name are left as written.

### Phase 377 — clear the open Dependabot advisories (rec-20261216-001)

**Objective.** On 2026-12-15 GitHub listed 26 open Dependabot alerts, all
medium or low, across both lockfiles: root `hono`, `@hono/node-server`,
`fast-uri` and dev-only `minimatch`; website `astro`, `i18next`, `semver`,
`postcss-selector-parser`, `@vitest/mocker`, `css-what` and `minimatch`. The
one audit-exceptions row, picomatch `GHSA-fc5q-39xc-vjpf`, named an advisory
GitHub had since withdrawn.

**As built.**
- Root: major-scoped caret override floors for `hono` (`^4.13.16`),
  `@hono/node-server` (`^2.1.6`), `fast-uri` (`^3.1.9`) and `semver`
  (`^7.8.6`), replacing the `hono@<4.13.7` and `fast-uri@<3.1.8` keys;
  `eslint` `^10.17.0` and `@typescript-eslint/*` `^8.76.0`, whose
  dependencies already ask for minimatch 11.
- Website: `astro` `^7.4.7`; floors for `i18next`, `semver` and
  `postcss-selector-parser`; `css-what` `^7.0.0` -> `^8.1.0` across a major
  (svgo 4.1.0 still asks for `^7`), with the site build passing.
- `vitest` `^4.1.10` -> `^4.1.12` in all eight manifests that declare it, so
  phase 260's one-range rule holds; a website-only vitest override made the
  lockfile importer's specifier differ from the manifest's (phase 328's AC-5).
- Website `minimatch` stays on 10.x: a `^11.0.8` override broke the docs build
  (typedoc 0.28.20 calls `matchOne`, which minimatch 11 removed). Its two
  alerts are dismissed as tolerable risk when the phase lands; rec-20261216-002 tracks typedoc.
- The withdrawn picomatch row is removed, leaving the exceptions table empty.
  Earlier tests that pinned the replaced keys and the `^4.1.10` vitest range
  carry "superseded by 377-01" notes. No published package's runtime
  dependencies change, so no changeset.

### Phase 378 — @anthropic-ai/sdk 1.22.0 (rec-20261216-003)

**Objective.** cadence-core's runtime dependency `@anthropic-ai/sdk`, the
client behind the `anthropic` provider of seven review agents and
`activate/ping.ts`, sat at `^0.116.0`. Dependabot's #476 (0.120.0) was stale
and conflicted with `main` after phase 377. npm's `latest` was 1.22.0, and
the operator chose it over 0.137.0, the last 0.x.

**As built.**
- `packages/core/package.json` `^1.22.0`; the lockfile adds
  `@opentelemetry/api` 1.10.0, a new SDK runtime dependency. vitest declares
  it as an optional peer, so vitest's peer-resolved key and the importers'
  vitest `version:` lines gain an `(@opentelemetry/api@1.10.0)` suffix;
  vitest stays 4.1.12.
- SDK 1.0.0's breaking change is the API version: requests send
  `anthropic-version: 2026-10-21` instead of `2023-06-01`. That version
  rejects `temperature`/`top_p`/`top_k`, documents in assistant messages and
  citations in user messages; no `@anthropic-ai/sdk` call sends them.
- The whole-branch review found a change the changelog does not mark
  breaking: 1.x sends the API key as `Authorization: Bearer` instead of
  `X-Api-Key`. The Anthropic API accepts both; a gateway behind
  `ANTHROPIC_BASE_URL` that reads only `X-Api-Key` does not. With the API
  version and the richer error text, that made the changeset `minor`
  (operator decision). The SDK's license also moves from MIT to Apache-2.0.
- No source file changes. A new test builds a real `Anthropic` client with an
  injected `fetch` and drives `AnthropicVerifier` through it: the
  `json_schema` output format, `parsed_output`, `usage` and the `APIError`
  wrap (written and run on 0.116.0 first), then the API-version and auth
  headers. The provider tests elsewhere inject a stub client, so none of
  them ran the SDK's own `parse`.

### Phase 379 — clear the critical vite advisory (rec-20261216-004)

**Objective.** GHSA-p4f5-76q4-ffq7 (critical, published 2026-12-16): a
network-exposed Vite dev server permits remote code execution; vite
`>=7.0.0 <7.3.8` is vulnerable on the 7.x line. The root lockfile resolved
the dev-only vite 7.3.7 that vitest pulls in as a peer, so the security
workflow's audit job, which blocks on high or critical, failed on every PR.
The website lockfile's vite 8.4.4 is outside the advisory.

**As built.**
- The root override key `vite@^6.0.0 || ^7.0.0 || ^8.0.0` (phase 260's
  selector, raised by phase 334) is raised in place from `^7.3.7` to
  `^7.3.8`; one vite key, still the 7.x line.
- A plain `pnpm install` kept the locked vite 7.3.7 peer, as phase 334
  recorded for 7.3.6. Deleting the two stale `vite@7.3.7` lockfile blocks and
  re-running `pnpm install` resolved 7.3.8; the lockfile diff is the 7.3.7 ->
  7.3.8 swap on 18 lines plus the integrity line, and
  `pnpm install --frozen-lockfile` passes.
- `phase334-vite-high-advisory.test.ts`'s expected vite range moves to
  `^7.3.8` with a "superseded by 379-01" note; its 7.3.7 floor stays. No
  published package changes, so no changeset.

### Phase 380 — doctor's session axis only for the claude host-CLI family (rec-20260927-001)

**Objective.** `cadence doctor`'s `conduction-reachability` check reported
`code-review: blocked by session` whenever the code-review seam was
`host-cli` and `CLAUDECODE=1`, whichever host CLI binary was configured. The
runtime self-invocation guard it mirrors (`host-cli-client.ts`) applies only
to the `claude` family, so with `CADENCE_HOST_CLI_BIN=codex` the warning was
false and its remediation ("run outside Claude Code") was wrong.

**As built.**
- `checkConductionReachability` takes a fourth argument `bin` (default
  `'claude'`); the session axis fires only when `inferFamily(bin)` is
  `'claude'`. `runDoctor` passes `hostCliBin(process.env, root)`, the
  resolution `host-cli-isolation` already uses, so a binary set in the
  project `.env` counts. Nothing under `packages/core/src/verify/` changes.
- The `conduction-reachability` row in `docs/reference/commands.md` and the
  session bullet and step 3 of the code-review procedure in
  `docs/providers.md` state the `claude`-family condition, checked by a
  bounded doc-content test.
- Changeset: `@thomas-powers-jr/cadence-core` patch.

### Phase 381 — doctor's verification-readiness warns on deep-verify's claude session block (rec-20261030-005)

**Objective.** When deep-verify's provider was `host-cli` and its binary was
found, `cadence doctor`'s `verification-readiness` check reported `ok`, saying
the self-invocation guard is checked only when a review runs. Inside a Claude
Code session (`CLAUDECODE=1`) with a `claude`-family binary, that guard forces
every deep-verify review started from that shell to mock (or refuse, under
`verification.fallback: "refuse"`), so the `ok` was misleading.

**As built.**
- `packages/core/src/doctor/run.ts` gains `hostCliSessionBlocked(bin, env)`
  (`inferFamily(bin) === 'claude' && isClaudeCodeSession(env)`), the phase
  380 rule moved into one helper; `conduction-reachability`'s session axis
  calls it with unchanged behavior.
- `checkVerificationReadiness` warns when deep-verify uses `host-cli` and
  `hostCliSessionBlocked` holds for the readiness assessment's binary (env,
  then the project `.env`, default `claude`). The branch sits after the
  missing-binary warning and before the credential-downgrade one, so it
  carries any downgraded seams' names, the Claude Code login hint and the
  credential remediation. Its remediation is to run settle outside Claude
  Code or point `CADENCE_HOST_CLI_BIN` at a `codex` binary. A `codex` binary
  is not flagged. An optional `presence` parameter makes the binary probe
  injectable for tests; `runDoctor` passes none.
- The shared readiness reason in `packages/core/src/activate/assess.ts` is
  unchanged. The finding goes in `verification-readiness`, not
  `conduction-reachability`, whose profile axis would misreport deep-verify.
- The `verification-readiness` row in `docs/reference/commands.md` and the
  readiness caveat in `docs/providers.md` qualify the phase 337 "only
  discovered when a review runs" sentences and describe the new warning,
  checked by a bounded doc-content test.
- Changeset: `@thomas-powers-jr/cadence-core` patch.

### Phase 382 — verify phase names a failed test command by its program only (rec-20261121-002)

**Objective.** When the configured `verification.testCommand` failed,
`cadence verify phase` printed `verify phase: test command failed: <full
command> exited <code>` to stderr. Decision dec-20261116-001 says every notice
names the test command by its program only, because its arguments can hold
secrets; `displayCommand` in `packages/core/src/verify/test-runner.ts`
implements that rule and settle's notices already used it. The gap was found
by the 348-01 DRAFT review.

**As built.**
- `packages/core/src/services/verify.ts` prints
  `displayCommand(testResult.command ?? '<unknown command>')`, so a failing
  run shows, for example, `node [arguments not shown]`. `testResult.command`
  is typed `string | undefined`; the `?? '<unknown command>'` fallback is the
  one `packages/core/src/gates/build-test-must-pass.ts` uses, so a failed run
  with no recorded command prints `<unknown command>` instead of `undefined`.
  `displayCommand` is imported, not changed: nothing under
  `packages/core/src/verify/` is edited. Stdout, `--json` and exit codes are
  unchanged.
- The `verify phase` part of `docs/reference/commands.md` gains a paragraph
  after its exit codes saying how a failing test command is reported, checked
  by a bounded doc-content test.
- Changeset: `@thomas-powers-jr/cadence-core` patch.

### Phase 383 — guard tests against raw reads of consumable changesets (rec-20261008-007)

**Objective.** `changeset version` deletes each `.changeset/*.md` it consumes
at release, so a test that reads a specific changeset file with no fallback
goes red on the next release branch. It happened three times: phase 303 fixed
the 300 and 301 tests, and the phase 324 test threw `ENOENT` on
`release/v1.69.1` and needed phase 325. Nothing stopped a fourth.

**As built.**
- `packages/core/tests/support/changeset-read-guard.ts` holds a pure scanner,
  `findUnguardedChangesetReads(source)`. It finds `readFileSync`/`readFile`
  calls whose path, or the `const`/`let`/`var` the path names (typed or
  not), holds a specific changeset file other than the directory's
  `README.md`, and wrapper calls handed the changeset segments directly.
  A read counts as guarded when the same file calls `existsSync` on the same
  argument in code, not in a comment or a string; reads through
  `readChangesetOrConsumed` or `changesetEvidencePresent` are not raw reads.
- `packages/core/tests/docs/changeset-read-guard.test.ts` checks the scanner
  on named fixtures, including the phase 324 test as first committed
  (`d6f5c5f6`), and scans every `.ts` file under `packages/*/tests/`: no
  unguarded read, and at least the seven guarded reads that exist today.
- Test-only: no existing test changed, nothing under `packages/*/src/`
  changed, and no changeset, because no published package changes.

### Phase 384 — boundary-scan reads git paths unquoted (rec-20261203-007)

**Objective.** `collectUnscopedTouchedFiles` listed a phase's touched files
from `git diff --name-only` and `git status --porcelain`, split on newlines.
With git's default `core.quotePath`, both commands wrap a path holding a
non-ASCII byte in quotes and print those bytes as octal escapes (`café.ts`
became `"caf\303\251.ts"`), and `git status --porcelain` also quotes a path
holding a space. Under `boundaryEnforcement: block` a DRAFT declaring
`café.ts` was refused with the escaped name as an offender, and a bypass
recorded the escaped name (Codex finding 352-2).

**As built.**
- `packages/core/src/git/boundary-diff.ts` runs both commands with `-z` and
  parses the NUL-separated output with two new exported pure functions,
  `parseNameOnlyZ` and `parsePorcelainZ`. A rename or copy record in porcelain
  `-z` output is `XY <destination>\0<source>\0`, with `R` in X when staged and
  in Y for a working-tree rename; the parser keeps the destination and skips
  the source field.
- Settle's `boundary-scan` gate and `build task`'s record-time check both read
  through this function, so both now match and report names as written;
  tests cover the gate's refusal text, its bypass records and the build-task
  delta.
- The `boundary-scan` row in `docs/concepts.md` says paths are read with `-z`.
- Changeset: `@thomas-powers-jr/cadence-core` patch.

### Phase 385 — init --test-command and --test-glob flags (rec-20261030-008)

**Objective.** `cadence init` derived `verification.testCommand` and
`verification.testGlobs` from the repo and took no flag for either, so an
automated scaffold had to follow init with `cadence config set` calls, and the
project sat briefly without the test command `build-test-must-pass` needs.

**As built.**
- `init --test-command <cmd>` replaces the derived command, and a repeatable
  `init --test-glob <glob>` replaces the derived globs. Both go into init's one
  `config.json` write, stored as typed. The glob flag never splits on commas,
  so a brace glob such as `src/**/*.{test,spec}.ts` stays whole.
- The summary and the `--dry-run` preview mark flag values `(from --test-command)`
  / `(from --test-glob)`, and show a flag command by program only through
  `displayCommand` (dec-20261116-001). A derived command still prints in full
  (rec-20261217-001 stays open). The layout line still comes from the derived
  globs.
- A blank value, or either flag with `--claude-md`, `--agents-md` or `--ci`
  (modes that never write `config.json`), is refused with exit 2 before
  anything is written.
- `planInit` takes both values as options and records `testGlobsSource` /
  `testCommandSource`.
- The onboard half of the rec is dropped, not deferred: onboard's contract is
  that it never writes `config.json`, and `cadence config set` already sets
  both fields.
- Docs: the `commands.md` init options table and zero-prompt prose. Changeset:
  `@thomas-powers-jr/cadence-core` minor.

### Phase 386 — Record --allow-stale-draft and --allow-open-tasks bypasses (rec-20260917-005)

**Objective.** Two settle bypasses left no record in the durable artifact.
`--allow-stale-draft` made `draft-read` return a plain pass after its stderr
line, and `--allow-open-tasks` (or bare `--force`) made `structural-verifier`
pass with no stderr line at all, so a settled SUMMARY could not tell a bypassed
gate from one that passed. Scope as narrowed by dec-20261030-034.

**As built.**
- Both gates report their bypass through new `GateFlags` fields,
  `staleDraftBypass` and `openTasksBypass`, set only when the gate actually
  let something through.
- A structural-verifier bypass now prints
  `settle: <flag> set; proceeding past structural-verifier gate (<n> task(s) not terminal: ...)`.
  The flag named is `--allow-open-tasks` whenever it is set, else `--force`.
- Settle pushes a `warn`-severity `draft-read` entry and an `error`-severity
  `structural-verifier` entry into `SUMMARY.json.gateBypasses`, directly, as it
  already did for `pack-resolution` and `skill-audit`. The error entry caps
  `assurance.overall` at `mixed` (dec-20260816-006).
- Out of scope, per the decision: unifying `gateBypasses` with
  `gates[].skipReason`, either gate's `gates[]` entry, the `--dry-run` report,
  and the skill-audit unenforceable path.
- Docs: `commands.md`, `concepts.md` and `cli.md` rows for both flags.
  Changeset: `@thomas-powers-jr/cadence-core` minor.

### Phase 387 — code-review attempt budget visible (rec-20260806-007)

**Objective.** The `code-review` gate spends one convergence attempt per
failing review and keeps the count in the draft's `<id>-CODE-REVIEW.json`
sidecar, which every later `settle run` reads back, so the count is never
reset and a bypassed failing review spends an attempt too. None of this was
visible or documented: the bypass notice printed no count, the escalate
refusal said "after 3 attempts" when the sidecar held 7 (331-01), and
`config.md` described `convergence.maxAttempts` as bounding `spec-review` and
`plan-review` only. dec-20261030-018 left the counting choice to this phase.

**As built.**
- Counting is unchanged: bypassed failing reviews still count, because a
  bypass is a recorded human decision and the sidecar count is the only trail
  of how many failing reviews a draft went through.
- Each failing review prints one stderr line,
  `code-review: convergence attempt N of M for draft <id>, counted in <id>-CODE-REVIEW.json across settle runs (a bypassed failing review counts too); ...`,
  ending with which failing attempt escalates (below the limit) or that the
  limit is reached (at or past it). A passing review and a verifier throw
  print none; every existing stderr line and refusal reason is unchanged.
- The gate cannot tell a dry run from a real one, so `settle run --dry-run`
  prints the line for the attempt it would have been while writing nothing.
- Docs: the `convergence.maxAttempts` row of `config.md` now names all four
  convergent gates, the `concepts.md` budget note, and the
  `--allow-code-review-failure` rows of `commands.md`, `cli.md` and
  `settle run --help`. Changeset: `@thomas-powers-jr/cadence-core` minor.

### Phase 388 — IDLE surfaces name the latest settled phase (rec-20261004-007)

**Objective.** Finish what phase 322 started. `settle` returns the loop to
IDLE but leaves `state.activePhase` set, and `state.json` is per-checkout, so
on an IDLE primary checkout whose phases settle in worktrees that value is
only the last phase settled locally. Phase 322 relabelled `cadence status`,
STATE.md and the SessionStart banner; the context packet, `cadence inspect`
and the `cadence handoff` doc (and the MCP `cadence_handoff` and
`cadence_resume` tools) still presented it as the active phase.

**As built.**
- The CADENCE intelligence backend computes the latest settled phase once,
  best-effort, through phase 322's `findLatestSettledPhase`, and carries it
  as a new optional `lastSettledPhase` on `BackendStatus` and the context
  packet's `loop`, at every loop position.
- On IDLE, the context packet Markdown prints
  `- active: phase (none — loop is IDLE) · …` then `- last settled: <phase>`;
  `inspect` prints `- active phase: (none — loop is IDLE)` then
  `- last settled phase: <phase>`; the handoff doc's loop line reads
  `- Loop: IDLE · phase (none — loop is IDLE) · last settled <phase> · tier …`.
  Each falls back to naming the last phase in this checkout when no settled
  phase is found. Other loop positions keep the same lines; a packet with no
  loop position (no CADENCE backend) renders the handoff loop line as IDLE,
  as its front matter already did.
- The handoff front matter keeps `active_phase:` raw, because
  `cadence milestone status` reads it to find a phase's owning worktree, and
  gains a `last_settled_phase:` key. JSON outputs keep `activePhase` raw and
  add `lastSettledPhase`.
- Still raw on IDLE, filed as follow-ups: `cadence quickstart`'s header
  (rec-20261221-001), the pre-compaction record (rec-20261221-002) and
  milestone-status ownership (rec-20261221-003). The MCP
  `cadence://state.json` resource serves the raw file by design.
- Changeset: `@thomas-powers-jr/cadence-types` and
  `@thomas-powers-jr/cadence-core` minor.

### Phase 389 — Clear GHSA-wp8c-jm64-5g84 from the website lockfile

**Objective.** A new high advisory, GHSA-wp8c-jm64-5g84 (parse5
`>= 7.0.0, < 8.1.1`, denial of service, fixed in 8.1.1), made the security
workflow's `audit` job fail its website pass, so the required
`security-success` check was red on every PR (first seen on PR #700). The
website lockfile resolved parse5 7.3.0 through `hast-util-from-html` 2.0.3
and `hast-util-raw` 9.1.0.

**As built.**
- Two dependent-scoped floors in `website/package.json`'s `pnpm.overrides`,
  `hast-util-raw@^9.0.0: ^9.2.2` and `hast-util-from-html@^2.0.0: ^2.1.0`,
  whose releases depend on parse5 `^8.1.0` and `^8.0.0`. No parse5 override
  (it would cross a major under packages still asking for ^7) and no
  audit-exceptions row.
- The regenerated website lockfile moves exactly four packages: parse5
  7.3.0 → 8.1.1, hast-util-raw 9.1.0 → 9.2.2, hast-util-from-html
  2.0.3 → 2.1.0 and entities 6.0.1 → 9.0.0. The website test and build pass.
- `phase389-parse5-advisory.test.ts` pins the floors and the resolved
  versions. No published package changes, so no changeset (as in phases 377
  and 379).

### Phase 390 — Fix the beginner traps (AI-first onboarding, step 1)

**Objective.** The first step of the AI-first onboarding work the operator
approved on 2026-12-21: fix four things that trip a new user today, without
changing what a gate checks.

**As built.**
- `detectTestGlobs` writes one `*.test.<ext>` glob each for ts, tsx, js, jsx,
  mjs and cjs in its js/unknown fallback (rooted at `packages/` in a
  monorepo). Before, a project with `greet.test.js` was refused at settle
  with "no test files matched configured globs". The schema default and the
  scanner's own fallback globs are unchanged, and existing configs are not
  rewritten.
- The `/cadence-build` hint lists the four statuses `cadence build task`
  records (a test derives them from `TaskStatusZ`); it used to offer
  `PASS|FAIL|BLOCKED|ESCALATED`. The `/cadence-check` hint asks for the DRAFT
  path, the one argument `cadence draft check` takes; it used to offer a
  phase id and a task number.
- The nine tasks in the `bugfix`, `feature` and `refactor` templates carry a
  `stop:` condition, so approving an unedited template prints no
  `coherence-warn`. The `STOP_CONDITION_MISSING` warning itself is unchanged,
  and the plain skeleton (no `--template`) still gets it.
- The README, the core README, `docs/cli.md`, `docs/quickstart.md`,
  `draft approve --help` and init's closing note say what phase 116 made
  true: a non-TTY `draft approve` auto-passes with a stderr notice, and
  `CADENCE_REQUIRE_TTY=1` makes it refuse.
- Known cost: the scanner skips only `node_modules/`, `dist/`, `.git/` and
  `.turbo/`, so the `.js` globs can match old compiled tests in `build/` or
  `lib/`. `docs/reference/config.md` says so; the fix is filed as
  rec-20261221-010.
- Also filed while drafting: old model defaults (rec-20261221-004), `.spec.`
  files (-005), brace globs that never match (-006), unanchored `done:` and
  `stop:` parsing (-007), the quickstart walkthrough that cannot be finished
  (-008) and the `npm init -y` placeholder test script (-009).
- Changeset: `@thomas-powers-jr/cadence-core`,
  `@thomas-powers-jr/cadence-host-toolkit`,
  `@thomas-powers-jr/cadence-host-claude-code` and
  `@thomas-powers-jr/cadence-host-codex` patch.

### Phase 391 — The documented first loops finish

**Objective.** The three hands-on routes the docs offer a new user (the
quickstart walkthrough, `cadence init --demo`, the README's first real phase)
each ended in a settle refusal under init's defaults. Make them end in
`Settled` without changing what a gate checks. Source: rec-20261221-008,
widened from the walkthrough to the other two routes.

**As built.**
- The walkthrough creates a git repository and a `package.json` whose `test`
  script is `node --test`, uses two behavior ACs, gives its tasks `stop:`
  lines, and titles its tests `01-01/AC-1` and `01-01/AC-2`. Its sample
  outputs match the CLI.
- `init --demo` prints commands that finish: they write the
  `cadence-demo.txt` the demo task asks for (renamed from `hello.txt`, which a
  user's repo may already hold), then settle with a named `--evidence-floor-bypass`,
  because the demo has no test. Decision: a recorded per-AC bypass, not a
  seeded test, which would write language-specific files into the user's repo.
- Both READMEs' first real phase records its three tasks, shows the refusal,
  says to write a test per criterion, and settles again. They no longer say
  `cadence init` asks nothing.
- `packages/core/tests/support/doc-blocks.ts` reads a guide's fenced blocks
  and runs their commands, so a documented route that stops working fails a
  test. A line it does not know is an error. `init-demo.test.ts` no longer relaxes the
  evidence floor, which had hidden the demo's refusal.
- Filed while drafting: init's "Your first loop" block, the agent prompt, the
  `status` hint and the `/cadence-settle` hint do not say what a default
  settle needs (rec-20261222-001). Found in review: `draft check` prints
  `coherence: OK` for a DRAFT with no AC, and `docs/cli.md` says otherwise
  (rec-20261222-002).
- Changeset: `@thomas-powers-jr/cadence-core` patch.

### Phase 392 — Tests do not start git's background maintenance

**Objective.** Stop a random macOS CI failure at its cause. The `main` run for
`dd576e14` (run 50938389846) went red when `settle-dry-run.test.ts`
347-01/AC-1 listed `.git/objects/maintenance.lock` in its fixture and got
`ENOENT` opening it. Source: rec-20261222-003.

**As built.**
- `vitest.shared.ts` sets `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0` and
  `GIT_CONFIG_VALUE_0` in `test.env`, which git reads as
  `maintenance.auto=false`. A `git commit` in a test no longer starts
  `git maintenance run --auto --detach`, whose forked child can hold the lock
  after the commit returns. The failing test is unchanged.
- A test traces one commit with the setting and one without it, so it also
  shows that it can see maintenance start, and checks that the seven package
  configs carry the setting.
- Limits: the race was read from git 2.56.1's source and the CI log, not
  reproduced. The receiving side of a `git push` to a local remote drops the
  setting. Turbo does not hash `vitest.shared.ts`, so a change to it needs
  `turbo run test --force` (filed as rec-20261222-004).
- No changeset (test-only).

### Phase 393 — Clear two domutils advisories from the website lockfile

**Objective.** Two new high advisories, GHSA-42h4-gpjh-8xhf (excessive CPU use)
and GHSA-67qx-9g9r-35qr (output growth), cover domutils up to 4.0.2 and are
fixed in 4.1.0. They made the security workflow's `audit` job fail its website
pass, so the required `security-success` check was red (first seen on PR #704).
The website lockfile resolved domutils 3.2.2 through astro, svgo and
css-select 6.0.0.

**As built.**
- One override in `website/package.json`'s `pnpm.overrides`,
  `css-select@^6.0.0: ^7.0.0`. The newest svgo (4.1.0) still asks for
  css-select ^6, so this crosses a major under it, as phase 377's css-what
  override does. No domutils override (it would pair domutils 4 with
  css-select 6's domhandler 5) and no audit-exceptions row.
- The regenerated website lockfile moves css-select 6.0.0 → 7.0.0, domutils
  3.2.2 → 4.1.2, domhandler 5.0.3 → 6.0.1, domelementtype 2.3.0 → 3.0.0 and
  dom-serializer 2.0.0 → 3.2.0, and adds boolbase 2.0.0 and nth-check 3.0.1.
  The site never loads svgo: astro imports it only in its opt-in
  `svgoOptimizer`.
- `phase393-domutils-advisories.test.ts` pins the override and the resolved
  versions, because css-select 7's `domutils ^4.0.2` still admits the
  vulnerable 4.0.2. No published package changes, so no changeset.

### Phase 394 — Settle says its outcome in plain words

**Objective.** First half of step 2 of the AI-first onboarding work: the engine,
not the AI's paraphrase, tells a person whether the work is finished and why
not. A refused settle returned `{ at, reason }`, where `reason` uses CADENCE's
terms and names bypass flags, and nothing structured said which criterion was at
fault.

**As built.**
- A refusing settle returns `data.refusal.causes`, one of 26 kinds with its
  facts (`gates/refusal-cause.ts`). Gates return causes beside their existing
  `reason`; settle's own refusal sites must supply them to compile.
- A settle that is not a dry run returns `data.messages` in three wordings,
  `minimal`, `some` and `full`, from two pure renderers
  (`render/refusal-messages.ts`, `render/settled-messages.ts`).
- "Finished" is kept for a settle where each criterion is proven, each task is
  done and no bypass or waved-through review failure is recorded. The `mock` provider is called the placeholder check
  and never counts as a reviewer.
- Verdicts, refusal conditions, stdout and stderr, the `--json` envelope's
  top-level `refusal`, the dry run and the SUMMARY are unchanged.
- Limits: a refused result does not say which bypasses were used before the
  refusal (rec-20261203-008). The detail setting (`--detail`,
  `CADENCE_DETAIL`) and plain wording for setup, "what done means" and progress
  are left to a later phase.

### Phase 237 — Invariant promotion from recurring findings *(sketch — contingent)*

**Gate to entry.** Phase 236 settled and has produced enough routed findings for
`RetroRollup.findingCategories.recurring` to be non-trivially populated. This is
`needs-evidence` by design — entering early means promoting invariants from noise.

**Objective (sketch).** Consume the already-built
`RetroRollup.findingCategories.recurring` (phase 186) and split **recurring-unanchored** (an
invariant candidate — something that keeps going wrong that no criterion names) from
**recurring-anchored** (a spec-quality signal — criteria that keep being violated). Maps to
rec-20260727-008 (low, `needs-evidence`).

### Not yet phases

- **rec-20260727-007** — shared fingerprint primitive extraction from Déjà
  (`needs-evidence`). A prerequisite *investigation* for phase 236's finding identity, not a
  phase of its own. Resolve before 236 is drafted.
  **Resolved 2026-07-30 — rejected** (`dec-20260730-001`, evidence `ev-20260730-001`).
  Déjà is not consumable as a library (`main`/`exports` both null, unpublished under a name
  Cadence could depend on); its normalization layer carries tree-sitter and its matching
  layer carries better-sqlite3, both native, against core's zero-runtime-dependency bias;
  and the problems differ in shape — Déjà solves *retrieval* over an indexed corpus, Cadence
  needs *identity* across two small per-run sets. Reopen only if `undeclared`-tier findings
  become a material share of routed ledger entries **and** identity churn across refactors
  is measured rather than assumed.
- **rec-20260727-009** — counter-verifier as a kernel component (`raw-idea`).
- **rec-20260727-010** — Conductor as a CLI client (`raw-idea`).

Both `raw-idea` items are architectural raw material. They are recorded here so the arc's
shape is legible, and are deliberately **not** given phase numbers.
