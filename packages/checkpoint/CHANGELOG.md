# @thomas-powers-jr/cadence-checkpoint

## 1.82.0

### Patch Changes

- Updated dependencies [2398d7d]
  - @thomas-powers-jr/cadence-core@1.82.0
  - @thomas-powers-jr/cadence-host-toolkit@1.82.0

## 1.81.1

### Patch Changes

- Updated dependencies [db09a26]
  - @thomas-powers-jr/cadence-core@1.81.1
  - @thomas-powers-jr/cadence-host-toolkit@1.81.1

## 1.81.0

### Patch Changes

- Updated dependencies [9e49b8a]
  - @thomas-powers-jr/cadence-core@1.81.0
  - @thomas-powers-jr/cadence-host-toolkit@1.81.0

## 1.80.1

### Patch Changes

- Updated dependencies [812a4f3]
- Updated dependencies [6810c7a]
  - @thomas-powers-jr/cadence-core@1.80.1
  - @thomas-powers-jr/cadence-host-toolkit@1.80.1

## 1.80.0

### Patch Changes

- Updated dependencies [254a060]
- Updated dependencies [49e35ce]
  - @thomas-powers-jr/cadence-core@1.80.0
  - @thomas-powers-jr/cadence-host-toolkit@1.80.0

## 1.79.0

### Minor Changes

- 1966fb1: The checkpoint package (phase 369) now publishes as `@thomas-powers-jr/cadence-checkpoint`, with the `cadence-checkpoint` binary, in lockstep with the other packages. Install stays opt-in: nothing installs its Stop hook, SessionStart hook or statusline sensor for you. `cadence doctor` gains a `checkpoint-hooks` check that reports which of the three are installed, and the new install page (`docs/checkpoint-install.md`) explains how to install it and what the threshold measures.

### Patch Changes

- Updated dependencies [1966fb1]
- Updated dependencies [fbbe486]
  - @thomas-powers-jr/cadence-core@1.79.0
  - @thomas-powers-jr/cadence-host-toolkit@1.79.0
