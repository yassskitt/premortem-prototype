# Agent-ready starter

A reference repo for working with an AI coding agent without giving up engineering judgment. It pairs a small Django + React app with the scaffolding that makes agent-written changes safe to merge: a single definition of "good", rules the agent can't break, a least-privilege GitHub workflow, and a review process that remembers what it already decided.

The app is deliberately tiny (a task list). The point is the loop around it.

## The loop

| Step | What happens | What enforces it |
| --- | --- | --- |
| Spec | Non-trivial work starts with a one-page spec and acceptance criteria | `/spec` skill, then a human approves |
| Build | The agent implements against the checklist | `CLAUDE.md` says how to verify |
| Check | `make check` runs lint, typecheck and tests for both halves | Stop hook blocks "done" while it fails; CI runs the same command |
| Guardrails | The agent can't edit its own rules, CI workflows, `.env` files or applied migrations | `PreToolUse` hook, deny rules |
| Review | A read-only review scoped to the diff, against a ledger of past findings | `/review` skill, `docs/reviews/LEDGER.md` |
| Merge | A person reads the diff and approves | Branch protection (see below) |

Read [`docs/ai-workflow.md`](docs/ai-workflow.md) for why each rule is enforced the way it is, and [`docs/security.md`](docs/security.md) for the threat model.

## Try it

```sh
make install        # Python venv + npm install
make check          # lint, typecheck, tests (12 backend, 3 frontend)

make dev-backend    # Django on :8000
make dev-frontend   # Vite on :5173, proxies /api to Django
```

## Run Claude Code in a container

To keep the agent away from the rest of your computer, run it in a Podman container that mounts only this folder:

```sh
make container-install   # first time: installs dependencies into the container's volumes
make claude              # start Claude Code in the container
```

Requires Podman 4.3 or later. Configuration, limits and maintenance are in [`docs/container.md`](docs/container.md).

## Layout

```
backend/        Django JSON API (tasks), pytest, ruff
frontend/       React + TypeScript (Vite), Vitest
.claude/        Agent config: permissions, hooks, skills
.github/        CI, the @claude workflow, Dependabot, PR template
docs/           Workflow, container, security, architecture, decisions, review ledger
scripts/        run-claude.sh (container launcher), pin-actions.sh
Containerfile   Image for running Claude Code in Podman
```

## Setup after cloning

1. Run `./scripts/pin-actions.sh` (needs the `gh` CLI) and commit the result. Workflows reference tags until you do; see [`docs/security.md`](docs/security.md).
2. To use the `@claude` workflow: add the `CLAUDE_CODE_OAUTH_TOKEN` secret and set the repository variable `CLAUDE_ALLOWED_ACTORS` to your GitHub username.
3. Protect `main`: require the CI check and one approving review.

## What has and hasn't been verified

- Verified: the backend and frontend test suites, lint, typecheck and production build all pass locally. The two hooks were exercised against sample events: blocked edits to guardrails, workflows, `.env` files and applied migrations, and a Stop hook that blocks on a failing check and passes on a clean one.
- Not run: the GitHub workflows have never executed on GitHub, `pin-actions.sh` has not been run against the live API, and the container setup was written without a container runtime, so the image has never been built. The launcher's arguments were checked against a stand-in for `podman`. Treat all three as untested until you run them once.
