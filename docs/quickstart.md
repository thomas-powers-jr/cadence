# CADENCE Quickstart

This guide starts with the fastest way to see CADENCE run — one command, zero
setup — then moves to scaffolding an editable bugfix, feature, or refactor
DRAFT from a template for your actual work. The longer manual walkthrough
later on shows every artifact in detail; other ways to see a demo (the
pre-`cadence demo` `tutorial` name, seeding the demo into your own repo) are
covered near the end, in [More ways to try it](#more-ways-to-try-it).

For the *why* behind the loop and the gate model, read
[docs/concepts.md](concepts.md) first. For exhaustive flag references, see
[docs/cli.md](cli.md) and [docs/reference/commands.md](reference/commands.md).

### How are you driving CADENCE?

Pick your surface — the loop is the same engine either way:

- **From a terminal (CLI):** you're in the right place — start at [Try it in 30 seconds](#try-it-in-30-seconds) below.
- **From Claude Code:** wire the adapter, then drive the loop with slash commands — jump to [Claude Code surface](#claude-code-surface).
- **From the OpenAI Codex CLI:** before opening Codex for the first time in this repo, run `cadence init --host codex` to scaffold Cadence, write `AGENTS.md`, and wire lifecycle hooks + prompt commands. This is the full first-run bootstrap. If the repo is already initialized, run `npx -y @thomas-powers-jr/cadence-host-codex install` plus `cadence init --agents-md`. See [docs/host-adapters.md](host-adapters.md) for how the Codex adapter maps onto the same engine.
- **From another MCP host** (Claude Desktop, Cursor, an agent): point it at the MCP server — jump to [MCP surface](#mcp-surface).

New and not sure? Run `cadence start` for a guided menu that picks the right setup command for you. For Codex specifically, prefer `cadence init --host codex` before the first Codex launch; the adapter-only install menu item is for repos that are already initialized.

---

## Table of contents

- [Try it in 30 seconds](#try-it-in-30-seconds)
- [Prerequisites](#prerequisites)
- [First real phase](#first-real-phase)
- [More ways to try it](#more-ways-to-try-it)
- [Step 1 — Set up a toy project manually](#step-1--set-up-a-toy-project-manually)
- [Step 2 — Draft a phase](#step-2--draft-a-phase)
- [Step 3 — Fill the DRAFT](#step-3--fill-the-draft)
- [Step 4 — Coherence-check the DRAFT](#step-4--coherence-check-the-draft)
- [Step 5 — Approve and enter BUILD](#step-5--approve-and-enter-build)
- [Step 6 — Implement and record tasks](#step-6--implement-and-record-tasks)
- [Step 7 — Settle the phase](#step-7--settle-the-phase)
- [Step 8 — Single-commit wrap-up](#step-8--single-commit-wrap-up)
- [Claude Code surface](#claude-code-surface)
- [MCP surface](#mcp-surface)

---

## Try it in 30 seconds

Zero setup, no repo writes: run the CLI with no arguments and it drops
straight into a real, offline refuse-then-succeed DRAFT→BUILD→SETTLE loop in
a disposable sandbox, then cleans up after itself:

```sh
npx -y @thomas-powers-jr/cadence-core
```

(Same walkthrough, run explicitly as `cadence demo`.)

---

## Prerequisites

- **Node.js ≥ 22**
- **Git**, with `user.name` and `user.email` set (the walkthrough makes two commits)
- For daily use, install the CADENCE CLI globally:

```sh
npm install -g @thomas-powers-jr/cadence-core
```

This gives you the `cadence` command used throughout this guide.

---

## First real phase

When you are ready to use Cadence on actual work, **preview before you commit**.
Inside your real repo, run a non-destructive fit-check first — it resolves the
project name, gate profile, layout, test globs, provider status, and the exact
files init would write, and touches nothing:

```sh
cadence init --dry-run
```

If the detected settings look right, run init for real (add the same flags you
previewed, e.g. `--gate-profile`, `--activate`):

```sh
cadence init
```

Then pick the template that matches the work:

```sh
cadence draft new --title "Fix login timeout" --template bugfix
cadence draft new --title "Add CSV export" --template feature
cadence draft new --title "Split billing service" --template refactor
```

Pick one command, then edit the generated DRAFT. Templates are scaffolds, not
proof: tune the Objective, Acceptance Criteria, Tasks, and Boundaries until they
describe your real slice. Then continue:

```sh
cadence draft check .cadence/phases/01-fix-login-timeout/01-01-DRAFT.md
cadence draft approve 01-fix-login-timeout 01
cadence done T1        # repeat for each task you complete
cadence settle run --auto
```

Before you settle, put each criterion's id, such as `01-01/AC-1`, in the title of a
test that checks it. Settle needs a test command too: `cadence init` picks one up
from your project (for example `scripts.test` in `package.json`), or you can pass
it with `cadence init --test-command`.

If you are unsure what state you are in, run `cadence start` for a guided menu
or `cadence progress` for the next exact command.

Driving CADENCE with an AI agent? Run `cadence agent-prompt --goal "<your goal>"`
(also printed at the end of `cadence init`) and paste the result to your agent —
it scaffolds the DRAFT, keeps the ACs testable, and stops for your approval.

---

## More ways to try it

Prefer the pre-`cadence demo` name? `cadence tutorial` still works — same
walkthrough, no install, no repo writes, run explicitly by its original name:

```sh
npx -y @thomas-powers-jr/cadence-core tutorial
```

Want the demo seeded into your own repo instead of a throwaway sandbox? This
path writes a real `.cadence/` scaffold and a ready-to-approve demo phase in a
scratch repo — there is no DRAFT hand-editing cliff:

```sh
mkdir -p ~/projects/my-toy-app
cd ~/projects/my-toy-app

cadence init --demo
cadence draft approve 01-demo 01
echo "Hello, loop" > cadence-demo.txt
cadence done T1
cadence settle run --ac AC-1=pass --evidence-floor-bypass "AC-1:demo has no test, checked by hand"
```

That is the whole loop: DRAFT → BUILD → SETTLE → IDLE. The demo has no test, so
the last command accepts AC-1 by hand: a bypass, recorded in the SUMMARY. In
real work, a test proves each criterion, as the walkthrough below shows.

`cadence init --demo` derives the project name and gate profile, then seeds
`.cadence/phases/01-demo/01-01-DRAFT.md` with an Objective, AC-1, and T1
already filled in. Use this when you want to feel the loop in your own repo
before designing your own phase.

---

## Step 1 — Set up a toy project manually

Create a scratch directory **outside** the cadence repo. Make it a git
repository, and give it a `package.json` whose `test` script runs Node's
built-in test runner, so there is nothing to install:

```sh
mkdir -p ~/projects/hello-cadence
cd ~/projects/hello-cadence
git init

cat > package.json << 'EOF'
{
  "name": "hello-cadence",
  "version": "1.0.0",
  "scripts": { "test": "node --test" }
}
EOF
```

> The `cat > … << 'EOF'` commands in this guide need a POSIX shell: macOS, Linux,
> or Git Bash on Windows. In another shell, create the file in your editor with the
> lines between the two `EOF` markers.

Initialise CADENCE:

```sh
cadence init
```

In a terminal, `cadence init` asks which verifier provider to use, then whether
to enable the other verifier gates. Press Enter at both to keep `mock`, the
offline default.

Output:

```
Initialized CADENCE in …/hello-cadence/.cadence (profile=team)

  CADENCE initialized
  ───────────────────
  project       hello-cadence
  location      …/hello-cadence/.cadence
  preset        team  (config preset — workflow defaults: solo|team|production)
  gate profile  auto  (gate strictness: strict|standard|auto)
  layout        single-package
  test globs    **/*.test.ts, **/*.test.tsx, **/*.test.js, **/*.test.jsx, **/*.test.mjs, **/*.test.cjs
  test command  npm test
  scaffolded    config.json, state.json, PROJECT.md,
                ROADMAP.md, MILESTONES.md,
                SPECIAL-FLOWS.md, STATE.md, CLAUDE.md,
                CONTRIBUTING.md
                phases/ handoff/ research/ archive/

  Your first loop
  ───────────────
  1. cadence draft new --title "Fix login timeout" --template bugfix
  2. edit the generated DRAFT — templates are scaffolds, not proof
  3. cadence draft approve 01-fix-login-timeout 01
  4. cadence done T1  (repeat for each task you complete)
  5. cadence settle run --auto
  …
```

`test command  npm test` comes from the `package.json` you just wrote. Settle runs
that command in [Step 7](#step-7--settle-the-phase); without one it has no
executed test to rely on, and refuses.

The gate profile is `auto` because the repository has fewer than 20 commits.
`auto` is the hands-off profile — CADENCE drives; anomalies surface
automatically with no interactive prompts. This keeps the quickstart clean.
For stricter profiles (`standard`, `strict`), see
[docs/concepts.md — Profiles × tiers](concepts.md#profiles--tiers).

Commit the setup before starting phase work, so the phase's own changes stand
apart from it:

```sh
git add .
git commit -m "chore: set up CADENCE"
```

---

## Step 2 — Draft a phase

A *phase* is one named unit of work. Create a DRAFT scaffold for a phase called
`01-add-greeting`, task number `01`:

```sh
cadence draft new 01-add-greeting 01 --title "Add greeting module"
```

Output:

```
Created …/.cadence/phases/01-add-greeting/01-01-DRAFT.md
```

The file contains a template you fill in. Open it now. (For your own work, the
`--template` flag in [First real phase](#first-real-phase) starts you from a
fuller scaffold.)

---

## Step 3 — Fill the DRAFT

Open `.cadence/phases/01-add-greeting/01-01-DRAFT.md` and replace the template
placeholders. A minimal, real DRAFT for this tutorial:

```markdown
---
phase: 01-add-greeting
id: 01-01
tier: quick-fix
status: PENDING
---

# 01-01 — Add greeting module

## Objective

Add a `greet()` function that returns a greeting, with a test for each behavior.

## Acceptance Criteria

### AC-1: greet() greets by name
Given the name `World`
When `greet('World')` is called
Then it returns `Hello, World!`

### AC-2: greet() has a friendly default
Given no name
When `greet()` is called
Then it returns `Hello, friend!`

## Tasks

### T1: Add src/greet.js
- files: `src/greet.js`
- action: export `greet(name)`, with `friend` as the default name
- verify: `greet('World')` returns `Hello, World!`
- done: AC-1
- stop: halt and ask if another module already exports `greet`

### T2: Add src/greet.test.js
- files: `src/greet.test.js`
- action: write one test per acceptance criterion, with its id in the title
- verify: `npm test` passes
- done: AC-2
- stop: halt and ask if a test passes without `src/greet.js`

## Boundaries

- DO NOT modify any file outside `src/`
```

Key fields:
- `tier: quick-fix` — the lightest tier, for a small change like this one
- `AC-N` — structured acceptance criteria (`Given / When / Then`)
- `tasks` — what the AI executes, what it verifies, which AC it closes
- `done: AC-N` — the mapping from task completion to AC satisfaction
- `stop:` — when whoever is doing the task should halt and ask instead of guessing

For the full field reference, see
[docs/reference/commands.md — draft new](reference/commands.md).

---

## Step 4 — Coherence-check the DRAFT

Before approving, run the structural coherence check:

```sh
cadence draft check .cadence/phases/01-add-greeting/01-01-DRAFT.md
```

Output (clean DRAFT):

```
coherence: OK
```

The check reads the DRAFT's structure. Among other things, it reports:
- A task that lists `files:` but has no `stop:` condition
- Text on a `files:` line that is not a path
- An AC whose `Then` promises something unbounded, such as `every` or `any`
- A file that `PROJECT.md` marks as `DO NOT edit`, which blocks approval

It does not judge whether the ACs are the right ones, and it does not report a
missing AC, so read the DRAFT yourself. Fix any reported issues before
continuing.

---

## Step 5 — Approve and enter BUILD

```sh
cadence draft approve 01-add-greeting 01
```

Output:

```
Approved 01-01; loopPosition=BUILD
```

Because the gate profile is `auto` and the tier is `quick-fix`, no interactive
`approve` gate fires — the command exits immediately. Under the `strict`
profile, or the `standard` profile above the `quick-fix` tier, you would see a
Y/N prompt. A non-TTY run (CI, agents) auto-passes
that gate with a stderr notice, unless `CADENCE_REQUIRE_TTY=1` is set, which
makes it refuse.

Check the current state:

```sh
cadence status
```

Output:

```
CADENCE — hello-cadence
  loop:  BUILD
  phase: 01-add-greeting
  draft: 01-01 — Add greeting module
  tier:  quick-fix
  profile: auto
  …

  TASKS
  ────────────────────────────────────
  T1  PENDING  Add src/greet.js       → AC-1
  T2  PENDING  Add src/greet.test.js  → AC-2

  ACS
  ────────────────────
  [ ] AC-1  pending
  [ ] AC-2  pending

NEXT: cadence build task <id> --status=<DONE|...>  OR  cadence settle run --ac AC-1=pass
  In BUILD phase. Record task outcomes, then settle.
```

The `NEXT:` line lists the general forms. This guide records both tasks, then
settles with `--auto`.

---

## Step 6 — Implement and record tasks

Write the code for T1 (you or the AI):

```sh
mkdir -p src

cat > src/greet.js << 'EOF'
/** Returns a greeting. */
function greet(name = 'friend') {
  return `Hello, ${name}!`;
}

module.exports = { greet };
EOF
```

Record the outcome as soon as the task is finished, so CADENCE can tell which
files it touched:

```sh
cadence build task T1 --status=DONE
```

```
Recorded T1: DONE
```

Now T2, the tests:

```sh
cat > src/greet.test.js << 'EOF'
const { test } = require('node:test');
const assert = require('node:assert');
const { greet } = require('./greet.js');

test('01-01/AC-1 greets by name', () => {
  assert.strictEqual(greet('World'), 'Hello, World!');
});

test('01-01/AC-2 greets a friend by default', () => {
  assert.strictEqual(greet(), 'Hello, friend!');
});
EOF
```

The ids in the titles matter. Settle looks for `01-01/AC-1` and `01-01/AC-2` in
the test titles to link each acceptance criterion to a test that asserts
something. The `01-01/` part is this DRAFT's id, so a later phase's `AC-1` cannot
borrow this test.

Record T2:

```sh
cadence build task T2 --status=DONE --notes "one test per acceptance criterion"
```

```
Recorded T2: DONE
```

Valid `--status` values: `DONE` | `DONE_WITH_CONCERNS` | `NEEDS_CONTEXT` |
`BLOCKED`. Use `cadence done T1` as a shortcut for `build task T1
--status=DONE`.

After both tasks are recorded, `status` shows the ACs as passing. That view
reflects your task records only; settle checks the tests:

```sh
cadence status
```

```
CADENCE — hello-cadence
  loop:  BUILD
  …
  TASKS
  ───────────────────────────────────
  T1  DONE    Add src/greet.js       → AC-1
  T2  DONE    Add src/greet.test.js  → AC-2

  ACS
  ────────────────────
  [x] AC-1  pass
  [x] AC-2  pass
```

---

## Step 7 — Settle the phase

Close the loop. `--auto` derives AC verdicts from task statuses (both `DONE` →
both ACs pass), then checks them against evidence: a test for each AC, and a
passing `npm test`.

```sh
cadence settle run --auto
```

```
Settled 01-01
```

If settle refuses, its message says which check failed. Make sure `npm test`
passes and that the test titles carry the full ids, then run the command again.

What this proves: each AC has a test that names it, and the test suite passed.
The default `mock` verifier is an offline placeholder, not real verification — no
AI has judged whether the tests are good ones. `cadence activate` turns on a real
verifier; see [docs/providers.md](providers.md).

`settle` writes four phase artifacts, next to the DRAFT and the
`01-01-PROGRESS.json` task log that `build task` has been filling in:

| Artifact | Purpose |
|---|---|
| `01-01-SUMMARY.md` | Human-readable record of AC verdicts, task outcomes, decisions |
| `01-01-SUMMARY.json` | Machine-readable full record |
| `01-01-RETRO.md` | Short retrospective: what was bypassed, blocked or left open |
| `01-01-RETRO.json` | The same retrospective, machine-readable |

The loop is now IDLE:

```sh
cadence status
```

```
CADENCE — hello-cadence
  loop:  IDLE
  last settled: 01-add-greeting
  profile: auto
  …

NEXT: cadence draft new --title "..."
  No active draft. Start the loop by drafting a new unit of work.
```

---

## Step 8 — Single-commit wrap-up

A completed phase produces exactly **one commit**, once the gates have
verified the work:

```sh
git add src/greet.js src/greet.test.js .cadence/
git commit -m "feat: add greeting module (01-01)"
```

Why one commit? The gates already re-verified the work before this point —
source, tests, and settle artifacts (SUMMARY, RETRO, PROGRESS) land together in a
single, atomic record. See
[docs/concepts.md — Single-commit convention](concepts.md#single-commit-convention)
for the full rationale.

---

## Claude Code surface

If you use Claude Code as your AI editor, install the host adapter to get hooks
and slash commands:

> **Published on npm.** `npx @thomas-powers-jr/cadence-host-claude-code install` works directly; or use the local build for dogfood/monorepo work:

```sh
cadence-host-claude-code install --local
```

Output:

```
Installed CADENCE hooks → …/hello-cadence/.claude/settings.json
Installed CADENCE slash commands → …/hello-cadence/.claude/commands/
Start a new Claude Code session to activate.
warning: --local wrote machine-absolute paths into .claude/settings.json.
Do NOT commit it — add it to .gitignore; other clones/machines cannot
resolve these paths. Re-run install per machine instead.
```

The `--local` flag resolves the absolute paths of your local workspace builds.
**Do not commit `.claude/settings.json`** when using `--local` — the paths are
machine-specific.

`install` writes 15 slash commands into `.claude/commands/`:

| Command | What it does |
|---|---|
| `/cadence-progress` | Show CADENCE's next suggested action |
| `/cadence-next` | Show ranked legal next moves at the current loop position |
| `/cadence-draft` | Scaffold a new DRAFT.md |
| `/cadence-check` | Run coherence check on a draft |
| `/cadence-approve` | Approve a draft and enter BUILD |
| `/cadence-done` | Mark a task DONE |
| `/cadence-build` | Record any task outcome |
| `/cadence-block` | Mark a task BLOCKED |
| `/cadence-needs-context` | Mark a task NEEDS\_CONTEXT |
| `/cadence-settle` | Close the loop and write SUMMARY |
| `/cadence-handoff` | Scaffold a SESSION handoff doc with machine facts pre-filled |
| `/cadence-resume` | Replay the freshest session handoff + live context (read-only) |
| `/cadence-recommend` | Rank actionable strategic recommendations and advise the next move (top 5) |
| `/cadence-scout` | Divergent→convergent ideation dialogue that lands survivors as Praxis recommendations |
| `/cadence-dispatch` | Compute the next wave-based subagent dispatch plan from the active BUILD draft |

### Typical Claude Code session

Start a new Claude Code session after `install`. The agent sees the same loop
state the CLI sees — both talk to the same `.cadence/` directory:

1. At session start, CADENCE hooks surface the current phase and next action.
2. Type `/cadence-draft 02-add-farewell 01 --title "Add farewell module"` to
   scaffold a DRAFT (same as `cadence draft new …` on the CLI).
3. The agent fills the DRAFT, runs `/cadence-check`, and calls
   `/cadence-approve` when ready.
4. During implementation, the agent calls `/cadence-done T1`, `/cadence-done
   T2`, etc. as it completes each task.
5. When all tasks are done, the agent calls `/cadence-settle --auto` to close
   the loop.
6. At session stop, the CADENCE hook confirms loop state is consistent.

For full hook mechanics, the gate-vs-profile matrix, and how the agent drives
CADENCE, see [docs/claude-code.md](claude-code.md).

---

## MCP surface

Not on Claude Code? Any MCP-capable host (Claude Desktop, Cursor, other agents)
can drive the same loop over [MCP](https://modelcontextprotocol.io) — no bespoke
adapter. It's a local subprocess, not a service: the host launches
`cadence mcp serve` over stdio, scoped to your repo.

Point your host at the command (for a global install, `command: "cadence"`):

```jsonc
// .mcp.json (Claude Code) or your host's MCP config
{ "mcpServers": { "cadence": { "command": "cadence", "args": ["mcp", "serve"] } } }
```

The host then has 22 tools — among them `cadence_progress`/`status`/`recommend`
(read) and `cadence_draft_new`/`draft_check`/`draft_approve`/`build_task`/
`settle`/`spec_new`/`spec_approve` (write) — that run the exact same loop you ran
by hand above. Command-boundary gates (coherence, the settle gate stack, spec-review)
run just as on the CLI; **ambient edit-time gates require host hooks and are not
available over MCP** — for those, use the Claude Code adapter. Full setup and the
tool table: [docs/mcp.md](mcp.md).

---

## What's next

| Topic | Where to go |
|---|---|
| Concepts: the loop, profiles, tiers, gate matrix | [docs/concepts.md](concepts.md) |
| Every CLI command and flag | [docs/cli.md](cli.md) |
| Claude Code host adapter in depth | [docs/claude-code.md](claude-code.md) |
| Drive the loop from any MCP host | [docs/mcp.md](mcp.md) |
| LLM provider setup (for `--deep` verify) | [docs/providers.md](providers.md) |
| Config file reference | [docs/reference/config.md](reference/config.md) |
| Command reference (all flags) | [docs/reference/commands.md](reference/commands.md) |
