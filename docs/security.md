# Security model

## The core assumption

An agent that reads issues, PR descriptions and comments is reading text written by people who may not be you. Any of that text can contain instructions. Assume a prompt injection will eventually succeed, and design so that success is boring: limit what a hijacked run can reach and do.

## Controls

| Threat | Control |
| --- | --- |
| A stranger triggers the agent by opening an issue | `claude.yml` runs only on an `@claude` mention from an actor listed in the `CLAUDE_ALLOWED_ACTORS` repository variable |
| Injected text steals credentials | The agent job holds only the Claude token and the job's `GITHUB_TOKEN`; no cloud or deploy credentials exist there |
| Injected text steals an OIDC token | `claude.yml` doesn't grant `id-token` |
| A hijacked run runs arbitrary commands | The CI agent's allowed tools are read-only `gh` commands: no shell, network tools or installs |
| The agent weakens its own rules | `guard_paths.py` blocks Edit and Write changes to `.claude/settings.json`, `.claude/hooks/` and workflows, but not shell commands. The hard control is `guardrails.yml`, which fails any pull request touching `.claude/`, `.github/workflows/` or `CLAUDE.md` until a person adds `guardrails-approved` |
| Text in a feature issue steers the spec writer | `claude-spec.yml` runs only when an allowed actor adds `needs-spec`, gives Claude no shell or web tools, and pushes only a single new spec, which a person approves through `spec-gate` |
| A spec merges without a person | `spec-gate.yml` runs from `main`, checks out nothing, and passes a new spec only once a person (not a bot) adds `spec-approved`; a new push removes the label. `guardrails.yml` does the same for `guardrails-approved` |
| The GitHub App token | It writes contents, pull requests and issues in this repository only, and expires after an hour. In `claude-spec.yml` it is created after Claude's step; in `claude.yml` it is in the agent's reach, with about the same scope as the job's own token |
| The builder session acts as the person on GitHub | `/next` runs with the person's GitHub access, one spec per session, and refuses while an `agent-build` pull request is open. Its pull requests merge only through the four required checks, guardrail changes are handed over, and production stays behind `make promote` ([ADR 0005](adr/0005-builds-in-a-cloud-session.md), [ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| A builder rewrites what was agreed | `spec-gate.yml` fails a pull request that changes an approved spec's acceptance criteria, beyond ticking a box, until a person adds `spec-approved`. It reads both versions through the API and runs nothing from the pull request |
| A merged pull request mislabels an issue | `backlog-labels.yml` runs from `main` only for a merged pull request, checks out nothing, and can at most move labels on the issue a merged spec names |
| A pull request forges a review verdict to skip review | `scripts/review_scope.py`, run from the base branch, trusts a `review-verdict` status only when it comes from `main`'s `claude-review.yml` run for this pull request on that commit; otherwise the review covers everything. It reads the pull request from the run's `pull_requests` field, verified on the first live pull requests only |
| The verdict writer | Only the `verdict` job in `claude-review.yml` holds `statuses: write`, so the reviewer's token can't write a status |
| Over-broad token permissions | Workflow-level `permissions: {}`, with each job granting only what it needs |
| A runaway run | `timeout-minutes` and `--max-turns` |
| A malicious change slips into a PR | Only collaborators open same-repo pull requests and fork pull requests fail the review check; `make check` and the CI review gate the merge. A person checks the spec, guardrail changes and `make promote`, not every diff, unless branch protection requires an approving review |
| Injected text in a PR talks the CI reviewer into passing it | `claude-review.yml` has read-only tools and one comment, and fails when it returns nothing. It trusts the pull request body's record of who ended a finding, which the agent writes, so a false attribution closes a finding; the ledger tracks this as deferred. A false pass still has to get through `make check`, and reaches production only through `make promote` |
| Secrets in the repo | `.env` files are git-ignored and blocked from editing, and the deny rules stop reading the root `.env`, `.env.local`, `.env.production` and `.dev.vars`. Settings fail closed without a real secret key |
| Writes without CSRF protection | Tests assert that a write without a token is refused, such as `test_every_write_refuses_a_request_without_a_csrf_token` and `test_phone_writes_need_a_csrf_token`; each phase's tests have their own |
| A local session reads files outside the project | Optional: `make claude` runs Claude in a Podman container that sees only the project folder ([`container.md`](container.md)) |

## Residual risks

- **A pull request runs its own copy of `ci.yml` and `claude-review.yml`.** On `pull_request`, GitHub uses the workflow files from the change itself, so a PR could edit those checks away. `guardrails.yml` runs on `pull_request_target`, which always uses the base branch's copy, so it still fails such a PR until a person approves it. It checks out no PR code, which is what makes `pull_request_target` safe here.
- **Action pins.** Every action is pinned by commit SHA, because a moved tag would run new code in your pipeline. After adding or upgrading an action, run `scripts/pin-actions.sh`; Dependabot keeps existing pins up to date.
- **Allow-list misconfiguration.** If `CLAUDE_ALLOWED_ACTORS` is empty the workflow never runs, which is safe. If it names someone who shouldn't have write-level influence, that person can steer the agent.
- **Pull requests from forks.** The agent reads PR content from anyone who can open one. The allow-list limits who can invoke it, not what it reads. Keep fork-workflow approval on for outside collaborators in repository settings.
- **A long-lived Claude token.** Rotate it if it may have been exposed. It is the one credential the job holds.
- **Agent-written code.** The agent can write a vulnerability that passes every test. The review step and the human approver are the control; nothing here replaces them.
- **The container limits files, not network.** A hijacked local session can still reach the internet, and it can modify anything in the mounted project folder. Commit before long sessions. An egress allow-list is the next step if that matters.
- **Partly tested.** What is still unverified is in [the ledger](reviews/LEDGER.md) under "Open: Before public release".

## Reporting

If you find a vulnerability in this repo, open a private security advisory on GitHub rather than a public issue.
