# 0001: One check command

**Status**: accepted

## Context

An agent stops when work looks finished. Without something to run that returns pass or fail, a person becomes the test suite, and mistakes wait until someone notices. Separate definitions of "good" for the agent, CI and humans drift apart.

## Decision

`make check` runs lint, typecheck, and the backend and frontend tests, including a migration-drift check. The Stop hook, `ci.yml` and the contributor docs all run exactly that command.

## Consequences

- A change that passes locally and in the agent's turn passes CI, barring environment differences.
- The check has to stay fast, since the Stop hook runs it. If it grows, split a quick `check` from a slower `check-full` and run the slow one only in CI.
- The check is only as good as its tests. It proves the pinned behavior still holds, not that the change is right; that is the review's job.
