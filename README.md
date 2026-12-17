# Pre-mortem Panel Prototype

**Product:** A multi-user app to facilitate running an effective pre-mortem for teams of 4 or more people. 

**Tech Stack:** A Django + React demo app wrapped in the scaffolding that makes agent-written changes safe to merge. **The agent proposes, CI verifies, a person approves.**

## Quick start

On the host (Podman 4.3+; macOS/Windows: `podman machine init --now`):

```sh
make container-install   # first time: deps into the container's volumes
make claude              # Claude Code, sandboxed to this folder
```

In Claude:

```
/spec <what you want>    # one-page spec, fact-checked; stops for your approval
/build                   # implements it on its own branch
/review                  # fresh-subagent review
/pr                      # writes the PR body once review is clean
/retro [period]           # dated retrospective page in docs/retro/
```

Back on the host:

```sh
make pr                      # push to a draft PR; after /pr, mark it ready + auto-merge
make deploy-staging          # build, run on localhost:8081, smoke-test
make promote VERSION=x.y.z   # you confirm; same image to :8080, tags the release
```

Without the container: `make install`, then `make dev` for the app at http://localhost:5173. The API restarts when a Python file is saved and React changes appear without a rebuild; Ctrl-C stops both. Add a facilitator with `make facilitator ENV=dev`.

## Rules of thumb

- **Non-trivial change** (new behaviour, API change, unclear edge cases): `/spec` first, approve before any code.
- **Small fix**: skip the spec, still `/review` and a PR. Nothing lands on `main` directly.
- **Commit before long sessions.** The container protects your disk, not this folder.
- **Read `git diff scripts/ Makefile` before running host commands** after a session. The agent can edit them; they run with your credentials.
- `make check` (lint, typecheck, tests) must pass. A Stop hook won't let the agent finish while it fails; CI runs the same command.

## Where things run

| Where | What | Notes |
| --- | --- | --- |
| Container | Claude, `make check`, edits, local commits | No GitHub credentials, no Podman, no `~/.ssh` |
| Host | `make pr`, `make ci-review`, deploys, tunnels | Your credentials, so you run these |
| Cloud session | `/next`: build the next approved spec, open its PR, fix up to two CI reviews | You start and watch it; it acts as you on GitHub |
| GitHub | `check`, `review`, `guardrails`, `spec-gate`; specs written from issues | All four required to merge |

## Your three decisions

1. **Approve the spec.** Check scope both ways: nothing extra, nothing silently dropped. A PR that adds a spec fails `spec-gate` until you add the `spec-approved` label; a new push removes it. Then merge it yourself: **Squash and merge** once every check is green, or **Enable auto-merge** while some are still running. To have Claude write a spec on GitHub, open a feature issue and add `needs-spec`. To have Claude build the next approved spec, start a Claude Code cloud session on this repository and type `/next`.
2. **Approve guardrail changes.** A PR touching `.claude/`, `.github/workflows/` or `CLAUDE.md` fails `guardrails` until you read the diff and add the `guardrails-approved` label. A new push removes it.
3. **Confirm production.** `make promote` lists the commits and waits for a typed `y`. The agent can't run it.

## Commands

| On the host | Does |
| --- | --- |
| `make dev` | API and frontend for development on `:5173`, reloading on save |
| `make demo [TO=<phase>]` | `make dev` on a fresh demo database, with six scripted contributors; `TO` plays the facilitator up to that phase |
| `make demo STORY=1` | The owner's whole story, from the story to edition day, in one window at `/demo/`; you run the console, "Next step" moves the owner |
| `make claude` | Start Claude in the Podman sandbox |
| `make container-install` | Install deps into the container's volumes |
| `make pr` | Push to a draft PR; after `/pr`, mark it ready and enable auto-merge |
| `make backlog` | Approved specs on `main` in build order, and what blocks the rest |
| `make ci-review` | Save a failed CI review for Claude, then run `/build` again (`/next` reads it itself) |
| `make deploy-staging` | Build committed work, run on `:8081`, smoke-test (rolls back on failure) |
| `make promote VERSION=x.y.z` | Same image to `:8080`, tag (you confirm) |
| `make rollback ENV=staging\|production` | Back to the previous image |
| `make facilitator ENV=dev\|staging\|production` | Add a facilitator account |
| `make tunnel ENV=staging` / `make tunnel-stop ENV=staging` | Public HTTPS URL so phones can join / take it down |
| `make verify-deploy` | Every deploy scenario on throwaway environments |

One test while iterating:

```sh
cd backend && .venv/bin/pytest pressday/test_press_days.py -k <name>
npm --prefix frontend test -- src/App.test.tsx
```

## When something pushes back

| Message | Meaning / action |
| --- | --- |
| `Blocked by guard_paths.py` | Guardrail or workflow: you make the change; the PR needs `guardrails-approved`. `.env`: secrets stay in your environment, never committed. Applied migration: ask for a new migration instead. |
| `make check failed` | Stop hook. The agent keeps working; after a few failed attempts the turn ends and it's yours. |
| `make check skipped: run make install` | Run `make container-install` on the host. |
| Frontend tests time out in the container | Busy host. Run `make check` on the host before suspecting the code. |
| `guardrails` red | PR touches guarded paths. Read the diff, add `guardrails-approved`. |
| `spec-gate` red | PR adds a spec or changes an approved spec's acceptance criteria. Read it, add `spec-approved`. |
| `review` red | A Fix now, or an empty result (fails closed). `make ci-review`, then `/build`. |

## Deploy gotchas

- Use Chrome or Firefox for `localhost:8080`/`:8081`; Safari won't send the `Secure` cookie over HTTP.
- The console stays on `localhost`; through a tunnel, facilitator pages return `404`. Phones join via the QR code on the shared screen.
- A deploy, promote or rollback stops the tunnel, and each start gives a new address. Run `make tunnel` again.
- Staging keeps its database. If `main` fails its staging smoke test after a branch's migrations, reset: `podman rm -f agent-ready-staging && podman volume rm agent-ready-staging-data`, then `make deploy-staging` and `make facilitator ENV=staging`.

## Setup after cloning

1. Create the GitHub repo, add it as `origin`, and `gh auth login` on the host.
2. Add the `CLAUDE_CODE_OAUTH_TOKEN` secret. For `@claude`, set the variable `CLAUDE_ALLOWED_ACTORS` to your GitHub username.
3. Turn on **Allow auto-merge** and **Allow squash merging**; create the labels `guardrails-approved`, `spec-approved`, `needs-spec`, `spec-in-review` and `spec-failed`, and for `/next` `queued`, `building`, `agent-build`, `needs-person`, `needs-hand-check` and `backlog-status`. An issue moves `spec-in-review` → `queued` when its spec merges, `building` while `/next` builds it, and loses `building` when the build merges; `agent-build` marks `/next`'s pull request, and `needs-person` marks one it handed over.
   For scheduled builds, open an issue titled "Backlog", label it `backlog-status` and pin it; each `/next` run rewrites its body. Then, in Claude Code, create a scheduled task on this repository that starts a new session each time it fires, with the prompt `/next`, in Auto mode, three times each weekday outside 06:00–09:00 Pacific, with notifications off. Hand-overs reach you on GitHub only: the `needs-person` label, its comments and the Backlog issue.
   For specs from issues, create a GitHub App with Contents, Pull requests and Issues set to write and Actions and Checks set to read, and install it on this repository only. Add its client ID and private key as the secrets `BACKLOG_APP_CLIENT_ID` and `BACKLOG_APP_PRIVATE_KEY`, and its slug as the variable `BACKLOG_APP_SLUG`. With the variable set, `@claude` also pushes with the App's token, so its pushes run the checks; without it, `@claude` uses the job's own token as before.
4. **Settings → Actions → Policies**: allow `pull_request_target` for `guardrails.yml`, `spec-gate.yml` and `backlog-labels.yml` and set it **Active**. A repo-wide policy must also list `push`, `pull_request`, `issues`, `issue_comment`, `pull_request_review`, `pull_request_review_comment`.
5. Protect `main`: require `check`, `review`, `guardrails` and `spec-gate`, but only once their workflow files are on `main`. `make pr` won't enable auto-merge until all four are required.
6. Actions are pinned by SHA. After adding or upgrading one, run `./scripts/pin-actions.sh` and commit.

## Layout

```
backend/    Django JSON API, pytest, ruff
frontend/   React + TypeScript (Vite), Vitest
.claude/    Agent permissions, hooks, skills (human-owned)
.github/    CI, review, guardrails, spec writing and approval, backlog labels, @claude workflow, issue template
docs/       Rubric, specs, review ledger, ADRs, security, container
scripts/    Container launcher, deploy, smoke test, PR helper
deploy/     Production image
```

Docs come in two kinds:

- **Reference, kept current**: this README, [`docs/architecture.md`](docs/architecture.md), [`docs/security.md`](docs/security.md), [`docs/container.md`](docs/container.md), [`docs/ai-workflow.md`](docs/ai-workflow.md) and [`docs/rubric.md`](docs/rubric.md). Where one points to the code, the code is the full answer.
- **Records, not updated after they're written**: specs in `docs/specs/`, ADRs in `docs/adr/`, the product brief and plan in `docs/product/`, the design handoff in `docs/design/advance-edition/` and the review ledger, [`docs/reviews/LEDGER.md`](docs/reviews/LEDGER.md). They say what was true or decided when written.

## More

For the reasoning behind each rule (advisory vs enforced, the safeguard layers, the rule inventory), read [`docs/ai-workflow.md`](docs/ai-workflow.md). What is still unverified on a live pull request is in [the ledger](docs/reviews/LEDGER.md) under "Open: Before public release".
