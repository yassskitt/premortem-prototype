# 0002: Hooks over prose for rules that can't bend

**Status**: accepted

## Context

A line in `CLAUDE.md` is read by the model, which can decide it doesn't apply. That is useful for judgment calls and wrong for rules like "never weaken your own guardrails".

## Decision

Rules with no acceptable exceptions are enforced by the harness: a `PreToolUse` hook for protected paths and applied migrations, deny rules for network tools and secrets, and `ask` rules for anything that publishes. `CLAUDE.md` keeps only judgment-level guidance and facts the code can't show.

## Consequences

- The agent can't talk itself past a guardrail, and a clear block message tells it what to do instead.
- Hooks are code that needs tests; `guard_paths.py` was exercised against sample events.
- A rule that was only a preference shouldn't become a hook. Over-enforcement makes the agent brittle.
