No high or medium findings.

- **Low — Codex doctor warning is factually host-wrong:** [run.ts](/C:/Users/softw/projects/cadence/packages/core/src/doctor/run.ts:602)  
  Scenario: a pre-367 Codex local hook on Windows contains backslashes. Codex runs it via `cmd.exe`, and the supplied PC verification records that exact pre-367 form succeeding under both `cmd /d /s /c` and `cmd /d /c`. Yet `cadence doctor` says “which Git Bash cannot run.” Git Bash is relevant to Claude Code, not Codex.  
  Fix: retain the required Codex warning, but describe it as a legacy backslash-form migration warning rather than a broken Git Bash command. Add a Codex-specific message assertion.

First-review findings are fixed:

1. **Codex single quotes on Windows:** fixed. Codex selects `cmd` style on `win32`; the generated paths are unquoted forward-slash tokens. The PC evidence and the local round-trip test now use `COMSPEC /d /s /c` with `windowsVerbatimArguments`.
2. **POSIX backslashes:** fixed. Normalization occurs only when `platform === 'win32'`; AC-14 tests preservation on Linux.
3. **`local + cadenceCommand` unsafe generated shim:** fixed. Both installers format the generated local shim via `buildLocalShimPart` while preserving the caller-provided `--cadence` value verbatim. AC-15 covers Claude; Codex has equivalent coverage.
4. **Empty `cadenceCommand`:** fixed. The truthiness branch preserves the prior no-override behavior; AC-16 tests it.

I checked the amended DRAFT, first review, PC verification, full diff/stat, and `git diff --check`. The refusal sets cover cmd control/expansion characters; `$` and backticks remain literal inside the single-quoted Bash/PowerShell form. I also verified `=`, `,`, and `;` reach `cmd.exe` as one argument. Drive paths normalize to `C:/…`; no additional drive/UNC defect was identified. The platform default, stdin/cwd/exit behavior, Codex `hostCapabilities`, and unchanged `--cadence` planner path remain intact.

AC-1 through AC-17 have corresponding assertions. Existing local-install assertions were updated to the new stricter command form rather than weakened. The only test gap related to the low finding is that doctor tests assert warning/remediation presence but not host-accurate wording.