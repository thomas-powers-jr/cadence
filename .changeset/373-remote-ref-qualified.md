---
"@thomas-powers-jr/cadence-core": patch
---

A local branch literally named `origin/<integrationRef>` (for example `origin/main`) no longer stands in for the remote-tracking ref (phase 373, rec-20261203-006). Git resolves the short name through `refs/heads/` before `refs/remotes/`, so with such a branch at `HEAD` the boundary-scan merge-base was `HEAD` itself, its committed-file scan came back empty and the gate passed. The boundary-scan and `build task` boundary base (`resolveMergeBase`), the review-diff base (`resolveMergeBaseSync`) and the upstream phase-occupancy read (`gatherOccupancy`) now pass `refs/remotes/origin/<integrationRef>` to git. Printed text still names `origin/<integrationRef>`.
