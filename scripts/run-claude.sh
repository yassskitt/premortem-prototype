#!/usr/bin/env bash
# Run Claude Code in a throwaway Podman container with access to one project folder.
#
# Usage:    ./scripts/run-claude.sh [claude arguments...]
# Project:  the current directory, or set PROJECT_DIR=/path/to/project
# One-off:  RUN_COMMAND="make install" ./scripts/run-claude.sh   (runs a command instead of Claude)
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
IMAGE="${CLAUDE_IMAGE:-agent-ready-claude}"
PROJECT_DIR="$(cd "${PROJECT_DIR:-$PWD}" && pwd -P)"
SLUG="$(basename "$PROJECT_DIR" | tr -c 'a-zA-Z0-9_.\n-' '-')"

# Refuse to hand over a folder that is clearly too broad.
if [ "$PROJECT_DIR" = "/" ] || [ "$PROJECT_DIR" = "$HOME" ]; then
  echo "Refusing to mount $PROJECT_DIR. Run this from inside a project folder." >&2
  exit 1
fi

# Build the image on first use.
if ! podman image exists "$IMAGE"; then
  podman build -t "$IMAGE" -f "$REPO_DIR/Containerfile" "$REPO_DIR"
fi

args=(
  run --rm -it
  # Map your user to the image's "node" user (uid 1000) so files you create stay yours.
  --userns=keep-id:uid=1000,gid=1000
  --cap-drop=all
  --security-opt no-new-privileges
  # Read-only system files; only the project folder, /tmp and the volumes below are writable.
  --read-only
  --tmpfs /tmp
  # Login and settings persist here, so your real home folder is never mounted.
  -v claude-home:/home/node
  # The one host folder Claude can see. :Z relabels it for SELinux hosts and is harmless elsewhere.
  -v "$PROJECT_DIR":/workspace:Z
  -e TERM
)

# Installed dependencies live in per-project volumes, not in the shared folder. A virtualenv or
# node_modules built on your machine won't work inside the Linux container, and vice versa.
# :U gives the volume to the container user on first use.
if [ -f "$PROJECT_DIR/backend/requirements-dev.txt" ]; then
  args+=(-v "$SLUG-backend-venv:/workspace/backend/.venv:U")
fi
if [ -f "$PROJECT_DIR/frontend/package.json" ]; then
  args+=(-v "$SLUG-frontend-node-modules:/workspace/frontend/node_modules:U")
fi

# Hide common secret files inside the project by mounting an empty file over each one.
for secret in .env .env.local .env.production .dev.vars; do
  if [ -f "$PROJECT_DIR/$secret" ]; then
    args+=(-v "/dev/null:/workspace/$secret:ro")
  fi
done

if [ -n "${RUN_COMMAND:-}" ]; then
  exec podman "${args[@]}" --entrypoint bash "$IMAGE" -c "$RUN_COMMAND"
fi
exec podman "${args[@]}" "$IMAGE" "$@"
