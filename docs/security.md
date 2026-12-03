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
| The agent weakens its own rules | `guard_paths.py` blocks edits to `.claude/settings.json`, hooks and every workflow file |
| Over-broad token permissions | Workflow-level `permissions: {}` with the job granting only what it needs; `ci.yml` is read-only |
| A runaway run | `timeout-minutes` and `--max-turns` |
| A malicious change slips into a PR | A person reads and approves the diff; the same CI checks run on every PR |
| Secrets in the repo | `.env` files are git-ignored, denied to the agent, and blocked from editing; settings fail closed without a real secret key |
| Writes without CSRF protection | A test asserts that a write without a token returns 403 |
| A local session reads files outside the project | Optional: `make claude` runs Claude in a Podman container that mounts only the project folder, masks `.env` files, drops capabilities and uses a read-only root ([`container.md`](container.md)) |

## Residual risks

- **Action pins.** Workflows reference tags (`@v4`, `@v1`) until you run `scripts/pin-actions.sh`. A moved tag runs new code in your pipeline. Pin by SHA, then let Dependabot update the pins.
- **Allow-list misconfiguration.** If `CLAUDE_ALLOWED_ACTORS` is empty the workflow never runs, which is safe. If it names someone who shouldn't have write-level influence, that person can steer the agent.
- **Pull requests from forks.** The agent reads PR content from anyone who can open one. The allow-list limits who can invoke it, not what it reads. Keep fork-workflow approval on for outside collaborators in repository settings.
- **A long-lived Claude token.** Rotate it if it may have been exposed. It is the one credential the job holds.
- **Agent-written code.** The agent can write a vulnerability that passes every test. The review step and the human approver are the control; nothing here replaces them.
- **The container limits files, not network.** A hijacked local session can still reach the internet, and it can modify anything in the mounted project folder. Commit before long sessions. An egress allow-list is the next step if that matters.
- **Untested here.** The workflows haven't run on GitHub and the container image has never been built. Verify both on a throwaway branch or machine before relying on them.

## Reporting

If you find a vulnerability in this repo, open a private security advisory on GitHub rather than a public issue.
