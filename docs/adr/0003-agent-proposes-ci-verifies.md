# 0003: In CI the agent proposes and CI verifies

**Status**: accepted

## Context

Running the agent in GitHub Actions lets people delegate work from an issue or PR. It also puts an agent that reads untrusted text next to repository write access.

## Decision

In `claude.yml` the agent can edit files and open or update PRs, but its shell is limited to read-only `gh` commands. It doesn't run tests or install packages. `ci.yml`, a separate job with read-only permissions, runs `make check` on the result, and the agent reads that outcome with `gh pr checks`. A person approves the merge.

## Consequences

- A hijacked run can't execute arbitrary commands or reach deploy credentials, because none are present.
- The feedback loop is slower than running tests inside the agent's session. The local Stop hook provides the fast loop for people working with the agent on their own machine.
- Package installs in CI would execute code from the checked-out ref, which may be a PR from a fork. Keeping them out of the agent job avoids that.
