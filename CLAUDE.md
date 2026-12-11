# Agent-ready starter

A small Django + React demo. This file holds only what the code can't tell you; read the code for everything else.

## Verify your work

- `make check` runs lint, typecheck and tests for both halves. It must pass before you call anything done. A Stop hook enforces this, so you can't end a turn with it failing.
- One backend test: `cd backend && .venv/bin/pytest pressday/test_api.py -k <name>`
- One frontend test: `npm --prefix frontend test -- src/App.test.tsx`
- First time in a fresh checkout: `make install`. In the container, dependencies live in volumes; if `make check` says to install, ask the user to run `make container-install` from their host.

## Conventions the code won't show

- The API is JSON under `/api/`. Writes need a CSRF token (cookie `csrftoken` echoed as `X-CSRFToken`). Never add `csrf_exempt`.
- Validate input in the view and return `400` with `{"error": "..."}`. Don't let bad input reach the model layer.
- Never edit an applied migration. Add a new one.
- Secrets come from the environment. Never read, create or commit `.env` files.
- `.claude/`, `.github/workflows/` and `CLAUDE.md` are human-owned. A hook blocks edits to the first two. If a change there is needed, say so instead of working around it.

## Workflow

The loop: `/spec` → person approves → `/build` → `/review` → `/pr` → CI and CI review → auto-merge → `make deploy-staging` → `make promote` (person confirms).

- Non-trivial feature: run `/spec` first and wait for approval before building. Small fixes can skip the spec but still go through `/review` and a pull request.
- Specs can also start on GitHub: a feature issue with the `needs-spec` label gets a spec pull request from `claude-spec.yml`. Any pull request that adds a spec needs the `spec-approved` label to merge, the local loop's included. `make backlog` lists approved specs in build order.
- `docs/rubric.md` is the standard: `/build` holds work to it and `/review` grades by it.
- `/review` runs in a fresh subagent, never in the session that wrote the code. Findings live in `docs/reviews/LEDGER.md`; anything already closed there stays closed.
- Pushing, opening pull requests and deploying happen on the host (`make pr`, `make deploy-staging`, `make promote`): the container has no GitHub credentials and no Podman. Tell the person which command to run.
- The exception: in a Claude Code cloud session that a person or their scheduled task starts, `/next` pushes and opens its own pull request through `gh api`. Deploying still happens on the host.
- Promoting to production is the person's call. Never run `make promote` or create release tags yourself.
