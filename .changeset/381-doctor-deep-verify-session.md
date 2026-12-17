---
"@thomas-powers-jr/cadence-core": patch
---

`cadence doctor`'s `verification-readiness` check now warns when deep-verify's provider is `host-cli`, its binary is found and is in the `claude` family, and doctor runs inside a Claude Code session (`CLAUDECODE=1`) (phase 381, rec-20261030-005). Before, it reported `ok` there while the runtime self-invocation guard forced every deep-verify review started from that shell to mock (or refuse, under `verification.fallback: "refuse"`). A `codex` binary, or no Claude Code session, is reported as before. The warning also names any credential-downgraded seams and their remediation, and it uses the same family rule as `conduction-reachability`'s session axis.
