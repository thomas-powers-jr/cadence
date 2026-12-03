#!/usr/bin/env bash
# Independent Codex review of the four gate-changing phases in v1.77.0.
# Run from the repository root (Git Bash on Windows is fine):
#
#   bash docs/handoffs/codex-review-1.77.0/run.sh             # all four phases
#   bash docs/handoffs/codex-review-1.77.0/run.sh 362         # one phase
#   bash docs/handoffs/codex-review-1.77.0/run.sh --dry-run   # build prompts only
#
# Each prompt is prompt.md, then the phase's DRAFT, then its squash commit's
# diff without .cadence/ artifacts. It is piped to `codex exec -` (the stdin
# form CADENCE's own host-cli seam uses) and the answer is written to
# <phase>-findings.md beside this script. Nothing else is written.
set -euo pipefail

HERE="docs/handoffs/codex-review-1.77.0"
CODEX="${CADENCE_HOST_CLI_BIN:-codex}"

# phase -> squash commit on main
declare -A COMMIT=(
  [350]=b82ef6ce
  [351]=1ea7320d
  [352]=ed1489d1
  [362]=d9641c4a
)

dry=0
phases=()
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    350|351|352|362) phases+=("$arg") ;;
    *) echo "unknown argument: $arg (expected 350, 351, 352, 362 or --dry-run)" >&2; exit 2 ;;
  esac
done
[ ${#phases[@]} -eq 0 ] && phases=(350 351 352 362)

[ -f "$HERE/prompt.md" ] || { echo "run from the repository root" >&2; exit 2; }

build_prompt() {
  local phase="$1" commit="${COMMIT[$1]}" draft
  draft=$(ls .cadence/phases/"$phase"-*/"$phase"-01-DRAFT.md)
  cat "$HERE/prompt.md"
  printf '\n\n---\n\n# Phase %s: approved DRAFT (%s)\n\n' "$phase" "$draft"
  cat "$draft"
  printf '\n\n---\n\n# Phase %s: squash commit %s (without .cadence/)\n\n```diff\n' "$phase" "$commit"
  git show --format='commit %H%n%s%n' "$commit" -- . ':(exclude).cadence'
  printf '```\n'
}

for phase in "${phases[@]}"; do
  if [ "$dry" -eq 1 ]; then
    out="$HERE/$phase-prompt.dry-run.md"
    build_prompt "$phase" > "$out"
    echo "phase $phase: prompt built ($(wc -c < "$out") bytes) -> $out"
  else
    out="$HERE/$phase-findings.md"
    echo "phase $phase: reviewing with $CODEX ..." >&2
    build_prompt "$phase" | "$CODEX" exec - > "$out"
    echo "phase $phase: findings -> $out" >&2
  fi
done
