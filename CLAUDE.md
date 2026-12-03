# Agent-ready starter

A small Django + React demo. This file holds only what the code can't tell you; read the code for everything else.

## Verify your work

- `make check` runs lint, typecheck and tests for both halves. It must pass before you call anything done. A Stop hook enforces this, so you can't end a turn with it failing.
- One backend test: `cd backend && .venv/bin/pytest tasks/test_api.py -k <name>`
- One frontend test: `npm --prefix frontend test -- src/App.test.tsx`
- First time in a fresh checkout: `make install`. In the container, dependencies live in volumes; if `make check` says to install, ask the user to run `make container-install` from their host.

## Conventions the code won't show

- The API is JSON under `/api/`. Writes need a CSRF token (cookie `csrftoken` echoed as `X-CSRFToken`). Never add `csrf_exempt`.
- Validate input in the view and return `400` with `{"error": "..."}`. Don't let bad input reach the model layer.
- Never edit an applied migration. Add a new one.
- Secrets come from the environment. Never read, create or commit `.env` files.
- `.claude/`, `.github/workflows/` and `CLAUDE.md` are human-owned. A hook blocks edits to the first two. If a change there is needed, say so instead of working around it.

## Workflow

- Non-trivial feature: run `/spec` first and wait for approval before building.
- After a meaningful change: run `/review`. Findings live in `docs/reviews/LEDGER.md`; anything already closed there stays closed.
- `/release` is human-invoked only.
