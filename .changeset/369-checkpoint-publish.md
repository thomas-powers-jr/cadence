---
"@thomas-powers-jr/cadence-core": minor
"@thomas-powers-jr/cadence-checkpoint": minor
---

The checkpoint package (phase 369) now publishes as `@thomas-powers-jr/cadence-checkpoint`, with the `cadence-checkpoint` binary, in lockstep with the other packages. Install stays opt-in: nothing installs its Stop hook, SessionStart hook or statusline sensor for you. `cadence doctor` gains a `checkpoint-hooks` check that reports which of the three are installed, and the new install page (`docs/checkpoint-install.md`) explains how to install it and what the threshold measures.
