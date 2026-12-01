# Contributing

## Setup

You need Node 22 or later and pnpm (the repo pins `pnpm@9.12.0` in
`package.json#packageManager`; a newer global pnpm hands off to it). From the
repository root:

```bash
pnpm install
pnpm build
pnpm test
git config core.hooksPath .githooks
```

The last line wires the tracked git hooks:

- `.githooks/pre-commit` is the doc-sync gate: a commit that bumps
  `packages/core/package.json`'s version must mention the new version in
  `CLAUDE.md` and `CHANGELOG.md`.
- `.githooks/pre-push` runs `pnpm turbo run lint typecheck test build` before
  any push that updates `main`.

## Workflow

CADENCE itself is built with TDD. Every new feature or bug fix starts with a
failing test, then implementation, then commit. Tests live in
`packages/<pkg>/tests/`, mirroring `src/`.

- Run a single package: `pnpm --filter @thomas-powers-jr/cadence-core test`
- Run one test file: `pnpm --filter @thomas-powers-jr/cadence-core test -- tests/path/to/file.test.ts`
- Build everything: `pnpm build`
- Type-check: `pnpm typecheck`
- Lint: `pnpm lint`

`pnpm typecheck` compiles each package's tests as well as its source, through
that package's `tsconfig.test.json` (vitest strips types, so it never catches a
type error in a test). Core still excludes a baseline of older test files;
`packages/core/tests/docs/test-typecheck-ratchet.test.ts` lets that list shrink,
never grow. Fix a baseline file, then remove it from both lists.

The repo plans and builds its own work through CADENCE's DRAFT→BUILD→SETTLE loop.
If you work with an AI agent, point it at `CLAUDE.md`, the operating manual for
agent sessions here.

## Pull requests

- Land through a branch and a pull request; `main` is branch-protected, for
  admins too, and squash-merged.
- `main` requires three checks: `ci-success` (lint, typecheck, test and build on
  Node 22 across Ubuntu, macOS and Windows), `security-success` (secret scan,
  `pnpm audit` and the lockfile-overrides check) and `codeql-success`.
- One logical change per PR.
- Add tests for behavior changes.
- A PR that changes a published package adds its own `.changeset/*.md`
  (`pnpm changeset`); the release PR only consumes them.
- If a behavior or doc change fails a doc-content test under
  `packages/core/tests/docs/`, fix the doc and the code together; never loosen
  the test.
