---
"@thomas-powers-jr/cadence-core": patch
---

The first loops the docs and `cadence init --demo` offer now settle. `init --demo` prints commands that finish with init's default config: they write the `cadence-demo.txt` the demo task asks for, and settle with a named, recorded `--evidence-floor-bypass` because the demo has no test. The seeded demo DRAFT has a `stop:` line and an AC about `cadence-demo.txt`. The quickstart walkthrough now sets up and uses real tests, and the README's first real phase says which tests to write before settling again.
