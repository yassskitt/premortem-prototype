# Security model

## The core assumption

An agent that reads issues, PR descriptions and comments is reading text written by people who may not be you. Any of that text can contain instructions. Assume a prompt injection will eventually succeed, and design so that success is boring: limit what a hijacked run can reach and do.

## Controls

| Threat | Control |
| --- | --- |
| A stranger triggers the agent by opening an issue | `claude.yml` runs only for actors listed in the `CLAUDE_ALLOWED_ACTORS` repository variable, in addition to requiring an `@claude` mention |
| Injected text steals credentials | The agent job's environment holds only the Claude token and the job's `GITHUB_TOKEN`. No cloud or deploy credentials exist in that job |
| Injected text steals an OIDC token | `claude.yml` doesn't grant `id-token`. It is a permission the job doesn't hold |
| A hijacked run runs arbitrary commands | The CI agent's allowed tools are read-only `gh` commands. No shell, no network tools, no installs |
| The agent weakens its own rules | `guard_paths.py` blocks Edit and Write tool changes to `.claude/settings.json`, hooks and workflow files. It doesn't see shell commands: a Bash `sed` or redirect gets past it. So the hard control is on GitHub: `guardrails.yml` fails any PR touching `.claude/`, `.github/workflows/` or `CLAUDE.md` until a person adds `guardrails-approved`, and a new push removes that label |
| Text in a feature issue steers the spec writer | `claude-spec.yml` runs only when an actor in `CLAUDE_ALLOWED_ACTORS` adds `needs-spec`. Claude has no shell or web tools and can edit only under `docs/specs/`. The steps that push and open the pull request aren't Claude: they refuse anything but one new spec, and a person approves every spec through `spec-gate` |
| A spec merges without a person | `spec-gate.yml` runs on `pull_request_target` from `main`, checks out nothing, and passes a PR that adds a spec only on the event of a person adding `spec-approved`; a label added by a bot, such as the GitHub App, approves nothing. `guardrails.yml` checks the same for `guardrails-approved`. A push removes the label |
| The GitHub App token | It can write contents, pull requests and issues in this repository, so its pushes and pull requests run every check. In `claude-spec.yml` it is created after Claude's step, which can't reach it. In `claude.yml` it replaces the job's own token and is in reach of the agent there, with about the same scope; it expires after an hour. Install the App on this repository only |
| The builder session acts as the person on GitHub | `/next` runs in a Claude Code cloud session the person starts and watches, with their own GitHub access: it can push, open pull requests and label issues as them. Each `git push` asks them, in a permission mode that keeps `ask` rules. Its pull requests merge only through the four required checks, a change to guardrails still needs `guardrails-approved`, and `/next` hands over any guardrail change instead of making it. It builds one spec per session and refuses while an `agent-build` pull request is open. Text in an approved spec, the code or a CI review comment can steer it as it can a local `/build`; the checks and `make promote` remain behind it ([ADR 0005](adr/0005-builds-in-a-cloud-session.md)) |
| A merged pull request mislabels an issue | `backlog-labels.yml` runs on `pull_request_target` from `main` only for a merged pull request, checks out nothing, and reads each spec at the merge commit through the API. Its token can read contents and pull requests and write issues. The most a spec header can do is move labels on the issue it names, and only a merged pull request, which passed the required checks, is read |
| A pull request forges a review verdict to skip review | The CI review skips a commit with a passing `review-verdict` status and reviews only the change since an earlier one. A pull request can add a workflow that writes such a status with its own token, so `scripts/review_scope.py` trusts one only when its `target_url` names a run of `.github/workflows/claude-review.yml` on that same commit, that run ended the same way, and the workflow file at that commit is the base branch's. Anything else is ignored, and the review measures from the last trusted verdict or reviews everything. The script runs from the base-branch checkout, never the change's |
| The verdict writer | Only the `verdict` job in `claude-review.yml` holds `statuses: write`, so the token handed to the reviewer can't write a status. It writes one status, on the head commit, from the number the gate read |
| Over-broad token permissions | Workflow-level `permissions: {}` with the job granting only what it needs; `ci.yml` is read-only |
| A runaway run | `timeout-minutes` and `--max-turns` |
| A malicious change slips into a PR | Only collaborators can open same-repo PRs, and fork PRs fail the review check. `make check` and the CI review must pass before auto-merge. No person reads every diff by default: the person's checkpoints are the spec, any change to guardrails (`guardrails.yml`), and `make promote`, which lists every commit before production changes. Require an approving review in branch protection to put a person back on every merge |
| Injected text in a PR talks the CI reviewer into passing it | `claude-review.yml` has read-only tools plus one PR comment, no shell and no write access to code. A run that returns no result fails the check. The reviewer reads the pull request body's Review section, which the agent writes, but treats a finding there as closed only when the diff shows the fix or a reviewer or the person ended it; a builder's own decline stays a Fix now. Who ended each finding is the agent's own record, though, so a false attribution would close a finding: this narrows what a re-run raises again, and isn't a control against an agent that misreports A false pass still has to get through `make check`, and reaches production only through a person's `make promote` |
| Secrets in the repo | `.env` files are git-ignored, denied to the agent, and blocked from editing; settings fail closed without a real secret key |
| Writes without CSRF protection | A test asserts that a write without a token returns 403 |
| A local session reads files outside the project | Optional: `make claude` runs Claude in a Podman container that mounts only the project folder, masks `.env` files, drops capabilities and uses a read-only root ([`container.md`](container.md)) |

## Residual risks

- **A pull request runs its own copy of `ci.yml` and `claude-review.yml`.** On `pull_request`, GitHub uses the workflow files from the change itself, so a PR could edit those checks away. `guardrails.yml` runs on `pull_request_target`, which always uses the base branch's copy, so it still fails such a PR until a person approves it. It checks out no PR code, which is what makes `pull_request_target` safe here.
- **Action pins.** Every action is pinned by commit SHA, because a moved tag would run new code in your pipeline. After adding or upgrading an action, run `scripts/pin-actions.sh`; Dependabot keeps existing pins up to date.
- **Allow-list misconfiguration.** If `CLAUDE_ALLOWED_ACTORS` is empty the workflow never runs, which is safe. If it names someone who shouldn't have write-level influence, that person can steer the agent.
- **Pull requests from forks.** The agent reads PR content from anyone who can open one. The allow-list limits who can invoke it, not what it reads. Keep fork-workflow approval on for outside collaborators in repository settings.
- **A long-lived Claude token.** Rotate it if it may have been exposed. It is the one credential the job holds.
- **Agent-written code.** The agent can write a vulnerability that passes every test. The review step and the human approver are the control; nothing here replaces them.
- **The container limits files, not network.** A hijacked local session can still reach the internet, and it can modify anything in the mounted project folder. Commit before long sessions. An egress allow-list is the next step if that matters.
- **Partly tested.** On live pull requests: `guardrails.yml` in all its scenarios, `make pr` and auto-merge on the passing path, and a failing `check` or a Fix now review blocking a merge. On the host: every `make verify-deploy` scenario. The rest is listed in [the ledger](reviews/LEDGER.md) under "Open: Before public release". Verify those on a throwaway branch before relying on them.

## Reporting

If you find a vulnerability in this repo, open a private security advisory on GitHub rather than a public issue.
