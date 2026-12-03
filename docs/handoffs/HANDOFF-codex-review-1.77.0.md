# HANDOFF — Independent Codex review of the four gate-changing phases in v1.77.0

**To:** the operator, on the PC (Codex is not installed in cloud sessions)
**From:** Claude Code (cloud session), 2026-12-03
**Repo:** `thomas-powers-jr/cadence` @ `main`, v1.77.0 published
**Origin:** the 2 December state assessment. Phases 349–362 settled with no
AI code review in their record (every SUMMARY: `mixed`, `ai-verified: 0`,
`code-review` and `deep-verify` skipped). Four of them changed what a gate
does.

| Phase | Change | Squash commit |
| --- | --- | --- |
| 350 | Bounded ACs and the literal AC pass | `b82ef6ce` |
| 351 | boundary-scan names its diff base | `1ea7320d` |
| 352 | boundary-scan bypasses are recorded | `ed1489d1` |
| 362 | Skill-audit counts only invocations inside the open slice | `d9641c4a` |

## Why not `settle run --dry-run`

A dry-run settle cannot review these. `settle run` takes no draft or phase
argument and always works on the active draft, and these four are settled.
So the review is a plain Codex run over each phase's DRAFT and diff.

## What these phases already had

Each was reviewed in its session by fresh-context Claude subagents: a literal
DRAFT review before approval and a whole-branch review before settle. Those
reviews caught real defects (for 362, a `revision` compare-and-swap conflict
and a telemetry-off regression), but they sit only in PR bodies and task
notes, and they were the same model family as the builder. This run is the
cross-model review the record lacks.

## Run it

Prerequisites: Codex CLI on `PATH` and logged in (or `CADENCE_HOST_CLI_BIN`
pointing at it), a clean checkout of `main` at or after `427ebb3f`, and Git
Bash.

```bash
git switch main && git pull
bash docs/handoffs/codex-review-1.77.0/run.sh --dry-run   # optional: build the 4 prompts, check them
bash docs/handoffs/codex-review-1.77.0/run.sh             # all four, one after another
bash docs/handoffs/codex-review-1.77.0/run.sh 362         # or one phase
```

Each run writes `docs/handoffs/codex-review-1.77.0/<phase>-findings.md`. The
prompt is `prompt.md`, then the phase's DRAFT, then the squash commit's diff
without `.cadence/` artifacts (39–70 KB per phase). Codex is asked for
numbered findings with severity, file and line, and a concrete failure
scenario, ending with `Nothing blocking.` or a blocking count. It is told to
read but not write.

## Then

1. Commit the four `*-findings.md` files on a branch and push it (or paste them
   into a session).
2. A Claude session verifies each finding against the code and files every
   real one with `cadence recommendation add`, citing the phase and the
   findings file. A `blocking` finding becomes a `high` rec and the next phase.
3. Record the outcome on the assessment: reviewed, with N recs filed.

Done means four findings files committed and every finding either filed as a
rec or answered with why it is not a defect.
