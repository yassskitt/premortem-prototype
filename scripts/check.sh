#!/usr/bin/env bash
# Run the given make targets side by side, as `make check` does with its steps.
#
# Each step's output is held until every step has ended, then printed whole under the step's
# name: passing steps first, failing ones last, so the end of the output is what went wrong
# (the Stop hook keeps only its last lines). Exits non-zero if any step failed.
#
# Plain bash 3 and no make features beyond running a target, so it works with the make and
# bash that macOS ships.

set -u
cd "$(dirname "$0")/.." || exit 1

logs="$(mktemp -d)" || exit 1
trap 'rm -rf "$logs"' EXIT

steps=("$@")
pids=()
for step in "${steps[@]}"; do
  make --no-print-directory "$step" > "$logs/$step" 2>&1 &
  pids+=($!)
done

# Background jobs start with Ctrl-C ignored, so pass an interrupt on as SIGTERM, which make
# forwards to the step's own commands. Otherwise they keep running after the prompt returns.
trap 'kill "${pids[@]}" 2>/dev/null; exit 130' INT TERM

passed=()
failed=()
for i in "${!steps[@]}"; do
  if wait "${pids[$i]}"; then
    passed+=("${steps[$i]}")
  else
    failed+=("${steps[$i]}")
  fi
done

for step in ${passed[@]+"${passed[@]}"}; do
  echo "==> $step: passed"
  cat "$logs/$step"
done
for step in ${failed[@]+"${failed[@]}"}; do
  echo "==> $step: FAILED"
  cat "$logs/$step"
done

if [ "${#failed[@]}" -gt 0 ]; then
  echo "make check failed: ${failed[*]}"
  exit 1
fi
