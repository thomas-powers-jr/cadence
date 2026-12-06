# npm audit exceptions

CI runs `scripts/check-audit-exceptions.mjs` (`.github/workflows/security.yml`,
`audit` job) on every push, pull request, and the weekly security schedule.
That script runs the audit itself — via a pinned modern pnpm through
`corepack` rather than this repo's own pinned `pnpm@9.12.0`, since `pnpm
audit` under 9.12.0 hits npm's retired legacy audit endpoint (410 Gone —
pnpm/pnpm#11265; see the script's own comments for detail) — and cross-checks
any high or critical advisory it reports against the table below.

The `audit` job checks two lockfiles: the repo root's `pnpm-lock.yaml`, and
`website/pnpm-lock.yaml` (the docs site is its own pnpm project). It runs
`scripts/check-audit-exceptions.mjs` and `scripts/check-lockfile-overrides.mjs`
once with no argument for the root and once more with `website`. Both passes
are decided against the one exceptions table below, which always lives at the
repo root, so an exception row covers an advisory in either lockfile.

**Policy:** any high or critical advisory that is not listed in the table
below, or that is listed but whose `Expiry` date has passed, fails CI. To
accept a specific advisory temporarily, add a row with a justification and a
firm expiry date — do not add open-ended exceptions. When the expiry
arrives, the exception lapses automatically (the advisory starts failing
CI again) and must be re-justified or the underlying dependency must be
upgraded. Renewing an exception past its original expiry requires naming
*why the underlying fix slipped* (a link to what's blocking it) — restating
the original justification verbatim is not a valid renewal.

Advisory ids are the GHSA id (e.g. `GHSA-xxxx-xxxx-xxxx`) or, if GitHub has
not assigned one yet, the npm advisory id reported by `pnpm audit`. Expiry
dates are ISO 8601 (`YYYY-MM-DD`).

## What blocks a merge

Merge-blocking status differs by check, and the difference matters when
reading a green run. As of 2026-08-07, `main`'s branch protection
`required_status_checks.contexts` is `["ci-success", "security-success",
"codeql-success"]` — phase 255's T5 follow-up (registering the two
aggregators as required contexts, deferred at the time to a manual,
post-merge operator step) has been completed (`rec-20260807-002`). Both
`security-success` and `codeql-success` now genuinely block a merge to
`main`. What follows describes what each check *means* — the distinction
still matters, since a green `codeql-success` is a narrower guarantee than
a green `security-success` (see below).

`security-success` (`.github/workflows/security.yml`) aggregates
`secret-scan` and `audit` -- both genuinely fail their job on a real
condition: `audit` fails on an undocumented (or expired-exception)
high/critical `pnpm audit` advisory (the policy above), or on a
`pnpm.overrides` target that no longer covers every resolved instance of
that package in `pnpm-lock.yaml` (`scripts/check-lockfile-overrides.mjs`,
phase 253's drift detector); `secret-scan` fails on a credential gitleaks
detects in the diff. So a red security-success means something concrete
failed, and a green one means none of those conditions were present.
`codeql-success` (`.github/workflows/codeql.yml`) is different in kind: it
gates on the CodeQL `analyze` job *completing*, not on the scan finding zero
issues -- CodeQL's `analyze` step does not fail its own job by default when
it finds alerts; findings surface in the GitHub Security tab, not as a
failed job. Once both checks are actually registered as required, a PR will
still be able to merge with codeql-success green while CodeQL has open
findings. Read a green codeql-success as "the analysis job ran to
completion" only -- never as "no CodeQL findings."

## Exceptions

| Advisory ID | Package | Justification | Expiry |
| --- | --- | --- | --- |
| GHSA-fc5q-39xc-vjpf | picomatch | ReDoS through single-branch repeated extglobs, affecting `<=4.0.7`, with no patched version published (2026-11-18). Dev-only: picomatch 4.0.5/4.0.7 reach the lockfile only through `@changesets/cli` (via `@changesets/config` and `@manypkg/tools` -> `tinyglobby`) and `vitest`/`vite`/`fdir`, none of which ships in a published package. Those tools match only the repo's own glob patterns, never untrusted input. Upgrade with a `pnpm.overrides` floor as soon as a patched picomatch is published. | 2026-12-31 |
<!--
To add a new exception, append a row above this comment, e.g.:

| GHSA-xxxx-xxxx-xxxx | some-package | Vulnerable code path is unreachable in our usage; upstream fix tracked. | 2026-12-31 |
-->

## Secret-scan allowlist

`secret-scan` runs gitleaks with the repo-root `.gitleaks.toml`, which keeps
every default rule (`[extend] useDefault = true`) and adds one allowlist.
Historical test-fixture findings are suppressed separately, by fingerprint, in
`.gitleaksignore`.

- **CADENCE slice key** (added 2026-12-06, PR #641's red `secret-scan`).
  Since phase 364, a draft's `openDrafts` entry in `state.json` carries
  `"key": "<randomUUID>"`, a slice identity that is not a credential
  (`docs/reference/config.md`, `skillAudit`). A committed `cadence state save`
  snapshot of a keyed slice (`.cadence/snapshots/*.json`) therefore tripped the
  default `generic-api-key` rule, and every later mid-slice snapshot would
  have. The allowlist matches only a whole line that is exactly that JSON
  property with a lowercase UUID value (`regexTarget = "line"`); a non-UUID
  value, any other content on the line, or another field name is still
  scanned. `packages/core/tests/docs/gitleaks-slice-key-allowlist.test.ts`
  asserts the default rules stay on and pins what the regex does and does not
  match. The allowlist uses the single-table `[allowlist]` form: gitleaks
  8.24.3, the version CI pins, ignored the `[[allowlists]]` array form, which
  #641's scan showed. `packages/core/tests/fixtures/gitleaks/keyed-snapshot.json`
  holds a real slice-key line, so the secret scan of the PR that added it
  (and the weekly full-history scan) checks the allowlist end to end.

## Known CI configuration discrepancies (not audit exceptions)

- `.github/workflows/docs.yml:44` pins `pnpm/action-setup@v4`, while every
  other workflow that sets up pnpm (`ci.yml`, `release.yml`, and both jobs
  in `security.yml`) pins `@v6`. This is a real, minor version-pin drift —
  not a CVE, so it does not belong in the exceptions table above — noted
  here for visibility. Not fixed as part of phase 253 (out of scope); see
  `rec-20260805-001`.
