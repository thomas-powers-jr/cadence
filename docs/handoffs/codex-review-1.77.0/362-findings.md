All findings remain present in the current tree.

1. **Blocking — [simple.ts](C:/Users/Thomas/Documents/Projects/cadence/packages/core/src/state/simple.ts:258):** The revision-exempt stamp can overwrite a newer structural state commit with an older whole-state snapshot. For example, the hook reads IDLE, `draft new` commits DRAFT with an open time, then the hook writes its snapshot: the command reports success, but state returns to IDLE and the draft is orphaned. The hook writes on every repeat invocation, without the liveness stamp’s throttle.

2. **Blocking — [skill-audit.ts](C:/Users/Thomas/Documents/Projects/cadence/packages/core/src/checks/skill-audit.ts:31):** A timestamp after the open time is accepted even when it came from an invocation before the slice. For example, invoke a required skill at 10:00, correct the machine clock back to 09:00, and open the next draft at 09:01; the old 10:00 stamp makes settle pass without an invocation in the new slice. This can also occur when moving state between machines with skewed clocks.

3. **Should-fix — [handlers.ts](C:/Users/Thomas/Documents/Projects/cadence/packages/core/src/hooks/handlers.ts:564):** A normal commit holding an older snapshot silently erases a completed repeat-invocation stamp because the stamp does not advance `revision`. For example, `draft approve` reads state, pauses for plan review, and a required skill is invoked; approval then commits its earlier snapshot successfully, so settle later refuses despite the invocation.

4. **Should-fix — [settle.ts](C:/Users/Thomas/Documents/Projects/cadence/packages/core/src/services/settle.ts:470):** Settle checks the state captured before its potentially long-running gates rather than the stamps present when skill-audit runs. If a required repeat invocation occurs while code review is running, its hook completes before the audit, but the audit sees the old stamp and refuses; a bypass would record a miss that was already remedied.

5. **Should-fix — [handlers.ts](C:/Users/Thomas/Documents/Projects/cadence/packages/core/src/hooks/handlers.ts:523):** Eviction can discard evidence of a required skill invoked in the current slice. If that skill runs first and 100 different skills subsequently run before settle, its stamp is evicted and settle refuses with “no invocation time recorded,” even though the required invocation occurred inside the window.

2 findings are blocking.
