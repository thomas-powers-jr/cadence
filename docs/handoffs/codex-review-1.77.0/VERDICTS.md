# Verdicts on the Codex review of v1.77.0

Codex reviewed phases 350, 351, 352 and 362 on the PC (2026-12-03), with
`run.sh` from this folder; its answers are the `*-findings.md` files here. A
cloud Claude session then checked each finding against the code at `main`
`3a516f07`. Two findings were tested with real git rather than by reading
(351-1, 351-2, 352-2). Every confirmed finding is filed as a rec.

**Totals:** 16 findings. 13 confirmed, 1 refuted, 1 already fixed, 1 true but a
documented design boundary. 8 recs filed (rec-20261203-003 to -010).

| Finding | Codex | Verdict | Rec | Evidence |
| --- | --- | --- | --- | --- |
| 362-1 stamp write overwrites a newer structural commit | blocking | **Confirmed** | 003 (high) | `stampSkillInvocation` reads, mutates and writes `state.json` with no revision check and no throttle |
| 362-3 a stale commit erases a stamp | should-fix | **Confirmed**, same root as 362-1 | 003 | the stamp does not bump `revision`, so an older snapshot passes `commit()`'s check |
| 362-4 settle audits the state read at its start | should-fix | **Confirmed**, same root | 003 | `settle.ts` reads state once (~470) and audits that copy |
| 362-2 a backward or skewed clock admits a pre-slice stamp | blocking | **Confirmed** (needs a clock change or cross-machine load) | 004 (medium) | the window compares `Date.parse` values |
| 362-5 eviction can drop a current-slice stamp | should-fix | **Confirmed** (needs 100 distinct later skills) | 005 (low) | `applySkillInvokeAt` evicts the oldest stamp |
| 351-1 merge-base uses ambiguous `origin/<ref>` | blocking | **Confirmed, reproduced**; rated medium (needs a local branch named `origin/<ref>`) | 006 (medium) | git warned "refname 'origin/main' is ambiguous" and returned `HEAD` as the merge-base |
| 351-2 `--unshallow` leaves the integration ref shallow | should-fix | **Refuted** | — | in a `--depth 1 --single-branch` clone with `origin/main` fetched separately, `git fetch --unshallow origin` made the repo complete and the merge-base resolved |
| 351-3 bypass missing from `gateBypasses` at phase 351 | blocking at 351 | **Already fixed** by phase 352 | — | Codex says so too |
| 352-1 refused SUMMARY drops the boundary-scan bypass | should-fix | **True, by design** | 008 (low, needs decision) | `settle.ts` ~2402: the refused SUMMARY records no `gateBypasses` for any gate |
| 352-2 git's quoted paths read literally | should-fix | **Confirmed, reproduced**; pre-dates 352 | 007 (medium) | `diff --name-only` printed `"caf\303\251.ts"`, `status --porcelain` printed `"na\303\257ve.ts"` |
| 352-3 no end-to-end `gateBypasses` assertion | should-fix | **Confirmed** | 009 (low) | only component tests call `gateBypassesFromAnomalies` |
| 350-1 warning-only `draft check` exits 1 on a malformed config | should-fix | **Confirmed** | 010 (low) | config loads only on the warning path; its throw reaches the exit-1 catch |
| 350-2 AC-3 test checks the renderer, not `draft new` | should-fix | **Confirmed** | 009 (low) | the test calls `renderDraftTemplateBody` |
| 350-3 "does not modify any files" | should-fix | **Confirmed** | 010 (low) | `commands.md`; the file transport appends a coherence-warn |
| 350-4 anomaly-line wording ignores the transport | nit | **Confirmed** | 010 (low) | `commands.md` |

## What this says about the phase reviews

The in-session Claude reviews of these phases caught different defects than
Codex did. For 362 they found a revision conflict and fixed it by making the
repeat stamp revision-exempt; Codex found that the exempt write itself loses
updates. The cross-model pass found real, different bugs, which supports
dec-20261203-001. Rec 003 touches `state/`, `hooks/` and `checks/`, so under
that rule it settles at tier `complex` on the PC with Codex.
