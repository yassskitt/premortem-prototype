# 0004: Specs are written and approved on GitHub, apart from building

**Status**: accepted

## Context

A spec was written, approved and built in the same session, so approving specs waited on someone being at the keyboard to build them. The [backlog plan](../product/backlog-workflow-plan.md) splits the loop into a spec stream and a build stream that meet at `main`. This decision covers the spec stream. Building stays as it is until the plan's later phases.

## Decision

- **Writing.** A person opens a feature issue and adds `needs-spec`. `claude-spec.yml` has Claude write and fact-check the spec. Claude can read the repository and write files under `docs/specs/`. It has no shell and no web tools.
- **Publishing.** Steps that aren't Claude check that exactly one new spec was written, push it, and open the pull request. They use a GitHub App token, because a pull request opened with the job's own `GITHUB_TOKEN` starts no checks.
- **Approval.** Adding the `spec-approved` label approves the spec. `spec-gate.yml` is a required check that fails any pull request adding a spec until a person adds that label. Any push removes the label. The local loop follows the same rule: a `make pr` pull request that adds a spec needs the label too.
- **The backlog.** A spec on `main` is approved. Its header line says what it depends on and who builds it, and `make backlog` lists the buildable specs in approval order.
- **Two approvals.** Each label gate ignores labels other than its own. A pull request that changes guardrails and adds a spec then needs both labels, in either order.

## Consequences

- A person approves a spec from anywhere they can add a label, without a session.
- Approval becomes a label event on GitHub, with a name and a time, instead of a line in a chat.
- The App token is a second credential in Actions. It lives in the steps after Claude's in `claude-spec.yml`, and in `claude.yml`, where it replaces the job's own token so that `@claude`'s pushes to a spec pull request run the checks again.
- Text in an issue can steer the spec writer. The worst it can do is write a bad spec, and a person reads every spec before it merges.
- Changes to a spec already on `main` are not gated. They will need to be before an unattended builder edits specs.
