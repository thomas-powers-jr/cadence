Found 3 findings.

- **Medium** — [session-pointer.ts:30](/C:/Users/softw/projects/cadence/packages/core/src/handoff/session-pointer.ts:30)  
  A valid UTF-8 BOM-prefixed handoff (`\uFEFF---\n…`) is located and selected, but the anchored front-matter regex fails. The banner then omits both `label` and `generated_at`.  
  Fix: strip an initial BOM before CRLF normalization/matching, and add a BOM fixture test.

- **Medium** — [dispatcher.ts:76](/C:/Users/softw/projects/cadence/packages/core/src/hooks/dispatcher.ts:76), [locate.ts:69](/C:/Users/softw/projects/cadence/packages/core/src/handoff/locate.ts:69)  
  Every SessionStart now waits for a full `locateFreshestHandoff` scan: directory listing plus `readFile` and `stat` for every candidate. If a pre-compaction record exists, the phase-345 scan runs first, so the handoff directory is scanned twice sequentially. `handoff.retain` is optional/default-unbounded, so a long-lived repo with thousands of handoffs can noticeably delay session startup; the catch is best-effort only after the work completes.  
  Fix: use a bounded/deadline-aware lookup for the hook, or share one scan/ranking result with the pre-compaction lookup when applicable.

- **Low** — [commands.md:630](/C:/Users/softw/projects/cadence/docs/reference/commands.md:630), [claude-code.md:192](/C:/Users/softw/projects/cadence/docs/claude-code.md:192)  
  The docs overstate the relationship to `cadence resume`: the banner uses local `locateFreshestHandoff`, while `cadence resume` can list or interactively select a sibling worktree candidate. The ranking description also omits filename-date and mtime fallbacks when `generated_at` is absent.  
  Fix: say it names the same local candidate as `cadence resume --local`/local resolution, and document the full ranking order.

Checked: local resume selection including ties, dangling pointers, and custom non-glob labels; repo-relative forward-slash rendering on normal generated filenames; CRLF/missing-close/empty-value behavior; stdout/error handling; AC-1–7 assertions; and the phase-345 expectation update. The phase-345 tests remain exact-output assertions rather than being weakened.