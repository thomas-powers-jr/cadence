---
"@thomas-powers-jr/cadence-core": patch
"@thomas-powers-jr/cadence-host-toolkit": patch
"@thomas-powers-jr/cadence-host-claude-code": patch
"@thomas-powers-jr/cadence-host-codex": patch
---

Fix four things that tripped new users. `cadence init` now writes test globs for `.test.js`, `.test.jsx`, `.test.mjs` and `.test.cjs` files beside `.test.ts` and `.test.tsx` when it finds a `package.json` or no known language marker, so a plain JavaScript project is no longer refused at settle with "no test files matched configured globs". Existing `.cadence/config.json` files are not rewritten: add the globs to `verification.testGlobs` yourself if you need them. The scanner skips only `node_modules/`, `dist/`, `.git/` and `.turbo/`, so a project that compiles tests into another folder should pass `--test-glob`. The `/cadence-build` hint lists the statuses the CLI accepts (`DONE`, `DONE_WITH_CONCERNS`, `NEEDS_CONTEXT`, `BLOCKED`) and the `/cadence-check` hint asks for the DRAFT path; re-run the host installer to refresh command files that are already installed. The `bugfix`, `feature` and `refactor` draft templates give each task a `stop:` condition, so approving an unedited template no longer prints coherence warnings about it. The READMEs, `docs/cli.md`, `docs/quickstart.md`, `draft approve --help` and init's closing note now say that a non-TTY `draft approve` auto-passes the approve gate with a notice, and that `CADENCE_REQUIRE_TTY=1` makes it refuse.
