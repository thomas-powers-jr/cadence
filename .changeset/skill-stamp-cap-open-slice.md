---
"@thomas-powers-jr/cadence-core": patch
---

The skill-stamp cap never evicts an open slice's skill (phase 365; rec-20261203-005). Stamp pruning keeps stamps for at most 100 skills, and past that cap it evicted the skill whose newest stamp was oldest, deleting every one of its stamp entries, including the newest entry for an open slice's key that phase 364 keeps. So a required skill invoked early in a keyed slice, followed by 100 other distinct skills, lost its stamp and settle refused with `(no invocation in this slice)`. A skill with a stamp entry in an open slice (its `slice` is a key in `openDrafts`) is now exempt: the cap evicts only among the other skills, oldest first, never the skill just written, until at most 100 skills remain or no other candidate is left. The store can therefore hold more than 100 skills only by skills open slices hold, plus the one just written. Slices opened before phase 364 have no key and get no exemption.
