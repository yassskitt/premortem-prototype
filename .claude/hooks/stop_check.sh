#!/usr/bin/env bash
# Stop hook: Claude cannot end its turn while `make check` fails on the current files.
#
# Exit 2 sends stderr back to the model and keeps it working. Claude Code ends the turn
# anyway after a few consecutive blocks, so a check that can't be fixed won't loop forever.

hooks="$(cd "$(dirname "$0")" && pwd)"
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# Nothing changed (a question, a review): don't spend time re-running the suite.
if [ -z "$(git status --porcelain 2>/dev/null)" ]; then
  exit 0
fi

# Dependencies not installed: say so, but don't trap the session.
if [ ! -x backend/.venv/bin/ruff ] || [ ! -d frontend/node_modules ]; then
  echo "make check skipped: run 'make install' first." >&2
  exit 0
fi

# Skips the suite when these exact files already passed it.
output="$("$hooks/check_once.sh" 2>&1)"
status=$?
if [ "$status" -ne 0 ]; then
  echo "make check failed. Fix these before finishing:" >&2
  echo "$output" | tail -n 60 >&2
  exit 2
fi
exit 0
