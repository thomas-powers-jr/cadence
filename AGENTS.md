# Agent Guide

Configuration for AI agents working in this repo. See `docs/agents/` for the details each section links to.

Read `CLAUDE.md` before changing anything: it is the operating manual for every agent in this repo, whatever the host. It covers the DRAFT→BUILD→SETTLE loop, test-first work, branch-and-PR landing, changesets and the named failure modes.

## Agent skills

### Issue tracker

Issues live in GitHub (`thomas-powers-jr/cadence`), managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout — `CONTEXT.md` (the glossary) and `DESIGN.md` (locked decisions and rejected alternatives) at the repo root; there is no ADR directory. Smaller decisions live in the `.cadence/intelligence/` decision ledger (`cadence decision list`).
