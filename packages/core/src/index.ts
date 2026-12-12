// Phase 295: core's first public JS export. `@thomas-powers-jr/cadence-core`
// has otherwise never had a library API — it is consumed as a CLI binary
// (`bin/cadence.cjs`) or spawned as a subprocess. This one static data
// constant is exported solely so `packages/host-claude-code`'s drift test
// (which depends on both this package and `@thomas-powers-jr/cadence-host-toolkit`)
// can pin it against host-toolkit's independent copy of the same list —
// core still never imports host-adapter code in the other direction.
export { CLAUDE_CODE_EXPECTED_HOOKS } from './doctor/host-hooks.js';
// Phase 308: same pattern, for `packages/host-codex`'s analogous drift test.
export { CODEX_EXPECTED_HOOKS } from './doctor/host-hooks.js';
// Phase 331: same narrow pattern, for a runtime consumer this time.
// `packages/checkpoint`'s statusline sensor writes its state files through
// this temp-file + rename writer instead of hand-rolling a second atomic
// writer (D-BR, dec-20261013-002). It is a stable I/O primitive, not engine
// logic, so exporting it does not couple checkpoint's validator grammar to core.
export { atomicWriteText } from './state/atomic-write.js';
// Phase 336: the checkpoint Stop gate names a SESSION doc's still-unfilled
// sections with core's own detector, so the two never disagree about what a
// leftover `<!-- … FILL IN … -->` marker means.
export { findUnfilledSections } from './handoff/placeholders.js';
// Phase 368: the checkpoint SessionStart handler names the newest pre-compaction
// record in its reset-while-armed notice with core's own finder, so the record
// it points at is the one `cadence resume` replays.
export { findNewestPrecompactRecord } from './handoff/precompact.js';
// Phase 369: checkpoint's hook marker and statusline wrapper pattern live here
// so checkpoint's installers and core's checkpoint-hooks doctor check match the
// same strings. Checkpoint imports them; core never imports checkpoint.
export { CHECKPOINT_MANAGED_BY, CHECKPOINT_STATUSLINE_COMMAND_RE } from './doctor/checkpoint-hooks.js';
