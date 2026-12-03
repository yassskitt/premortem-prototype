#!/usr/bin/env python3
"""PreToolUse hook: deterministic guardrails for file edits.

Claude Code runs this before every Edit/Write. Exit code 2 blocks the call and sends
stderr back to the model as the reason. CLAUDE.md can only ask Claude to avoid these
paths; this hook makes it impossible, whatever the model decides.

Blocked:
  - Claude's own guardrails (.claude/settings.json, .claude/hooks/) and CI workflows,
    so the agent can't weaken the rules that constrain it.
  - Applied database migrations (new migration files are fine).
  - .env files.
"""

import json
import os
import sys
from pathlib import Path

PROTECTED_PREFIXES = (
    ".claude/settings.json",
    ".claude/hooks/",
    ".github/workflows/",
)


def violation(rel: str, exists: bool) -> str | None:
    if rel.startswith(PROTECTED_PREFIXES):
        return f"{rel} is human-owned (guardrails and CI). Ask the user to change it."
    name = Path(rel).name
    if name == ".env" or (name.startswith(".env.") and name != ".env.example"):
        return f"{rel}: env files are never edited by Claude. Use .env.example for documentation."
    parts = Path(rel).parts
    if "migrations" in parts and name != "__init__.py" and exists:
        return f"{rel} is an applied migration. Add a new migration instead of editing it."
    return None


def main() -> int:
    try:
        event = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0  # Not our event shape; never block on a parse failure.

    file_path = (event.get("tool_input") or {}).get("file_path")
    if not file_path:
        return 0

    root = Path(os.environ.get("CLAUDE_PROJECT_DIR", ".")).resolve()
    target = Path(file_path)
    target = (root / target if not target.is_absolute() else target).resolve()
    try:
        rel = target.relative_to(root).as_posix()
    except ValueError:
        return 0  # Outside the project; permission rules govern that.

    reason = violation(rel, target.exists())
    if reason:
        print(f"Blocked by .claude/hooks/guard_paths.py: {reason}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
