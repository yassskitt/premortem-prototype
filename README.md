# Pre-mortem Panel Prototype

A reference repo for working with an AI coding agent without giving up engineering judgment. It pairs a small Django + React app with the scaffolding that makes agent-written changes safe to merge: a single definition of "good", rules the agent can't break, a least-privilege GitHub workflow, and a review process that remembers what it already decided.

The app is deliberately small: the skeleton of a facilitated pre-mortem, where a facilitator runs a "press day" that people join from their phones and follow on a shared screen. The point is the loop around it.

## The loop

| Step | What happens | What enforces it |
| --- | --- | --- |
| Spec | A one-page spec with acceptance criteria, fact-checked against the code by a fresh subagent | `/spec` skill, then **a person approves** |
| Build | The agent builds on a branch against the checklist and records any departure from the spec | `/build` skill, [`docs/rubric.md`](docs/rubric.md) |
| Check | `make check` runs lint, typecheck and tests for both halves | Stop hook blocks "done" while it fails; CI runs the same command |
| Guardrails | The agent can't edit its own rules, CI workflows, `.env` files or applied migrations | `PreToolUse` hook and deny rules locally; on GitHub, `guardrails.yml` holds any PR touching them until **a person approves** |
| Review | A reviewer that didn't write the code reports every finding as fix now, ledger or dismiss | `/review` skill locally; `claude-review.yml` on every PR, failing on any fix now; `make ci-review` hands a failed CI review back to the agent |
| Merge | The PR merges itself once CI and the review pass | `make pr`, auto-merge, required status checks |
| Deploy | Staging gets any committed build, usually the merged one; production gets the same image, and only from `main` | `make deploy-staging`, then `make promote`, which **a person confirms** |

Read [`docs/ai-workflow.md`](docs/ai-workflow.md) for why each rule is enforced the way it is, and [`docs/security.md`](docs/security.md) for the threat model.

## Try it

```sh
make install        # Python venv + npm install
make check          # lint, typecheck, tests (19 backend, 3 frontend)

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

## Deploy locally

Two Podman environments on your machine, run from the host (not from Claude's container):

```sh
make deploy-staging           # build the current branch (committed work only), run it on localhost:8081, smoke-test it
make promote VERSION=0.1.0    # confirm, move that image to localhost:8080, tag v0.1.0
make rollback ENV=staging     # or ENV=production: back to the previous image
make facilitator ENV=staging  # add a facilitator account: asks for a username, email (leave blank) and password
make verify-deploy            # run every deploy scenario against throwaway environments
```

Staging keeps its database between deploys, so a branch's migrations stay in it after you deploy something else. If `main` then fails its smoke test on staging, start staging's data afresh: `podman rm -f agent-ready-staging && podman volume rm agent-ready-staging-data`, then `make deploy-staging` and `make facilitator ENV=staging`, since the reset removes the accounts too.

A failed smoke test puts the environment back on its previous image. Open the console in Chrome or Firefox at `http://localhost:8080` (staging: `8081`). Writes fail in Safari there, most likely because it won't send the app's `Secure` cookie over plain HTTP (seen with the earlier task list). Details are in [`docs/specs/deploy-pipeline.md`](docs/specs/deploy-pipeline.md).

To let phones join, put the environment on a public address:

```bash
make tunnel ENV=staging       # start a Cloudflare quick tunnel, print its https://…trycloudflare.com address, smoke-test it
make tunnel-stop ENV=staging  # take it off the internet again
```

The console stays on `localhost`: through the tunnel, sign-in and every facilitator page answer `404`. Phones, any browser including Safari, join over HTTPS at the address the console shows, by the QR code on the shared screen; open the shared screen from the console's public link too. Each start gives a new address, and a deploy, promote or rollback stops the tunnel, so run `make tunnel` again after one. `cloudflared` runs in a container, so nothing is installed on the host; the tunnel needs internet access and no Cloudflare account. Details are in [`docs/specs/slice-2-tunnel.md`](docs/specs/slice-2-tunnel.md).

## Layout

```
backend/        Django JSON API (accounts, press days), pytest, ruff
frontend/       React + TypeScript (Vite), Vitest
.claude/        Agent config: permissions, hooks, skills
.github/        CI, the @claude workflow, Dependabot, PR template
docs/           Workflow, container, security, architecture, decisions, review ledger
scripts/        run-claude.sh (container launcher), deploy.sh, smoke.py, open-pr.sh, pin-actions.sh
deploy/         Production image of the app (Containerfile, entrypoint)
Containerfile   Image for running Claude Code in Podman
```

## Setup after cloning

1. Create the GitHub repository, add it as `origin`, and install the `gh` CLI on your host (`gh auth login`).
2. Workflow actions are pinned by commit SHA. After adding or upgrading an action, run `./scripts/pin-actions.sh` and commit the result; see [`docs/security.md`](docs/security.md).
3. Add the `CLAUDE_CODE_OAUTH_TOKEN` secret, used by the CI review and the `@claude` workflow. For `@claude`, also set the repository variable `CLAUDE_ALLOWED_ACTORS` to your GitHub username.
4. In repository settings, turn on **Allow auto-merge** and **Allow squash merging**, and create a label named `guardrails-approved`.
5. Allow `pull_request_target` for `guardrails.yml`: **Settings → Actions → Policies**, create a policy that allows that event for that workflow, and set it to **Active**. GitHub blocks the event on public repositories by default, and without the policy `guardrails` fails on every PR. A policy is an allowlist: one that covers the whole repository must also list every other event the workflows use (`push`, `pull_request`, `issues`, `issue_comment`, `pull_request_review`, `pull_request_review_comment`).
6. Protect `main`: require the status checks `check`, `review` and `guardrails`. If you also require branches to be up to date, a PR that falls behind `main` needs **Update branch** before it can auto-merge. That update is a new push, so a PR touching guarded paths loses `guardrails-approved` and needs approving again. `make pr` won't turn on auto-merge until all three are required. Require `review` and `guardrails` only once their workflow files are on `main`: GitHub never runs a check that `main` doesn't have yet, so a pull request waiting on it would wait forever. Add a required approving review only if you want a person on every merge; see the PR row in [`docs/security.md`](docs/security.md).

## What hasn't been verified

Not yet confirmed: that the `@claude` workflow (`claude.yml`) runs as intended, that a review returning no result fails (tested locally only), that `make pr` leaves auto-merge off when a required check is missing (seen live only before the rulesets fix), that `make ci-review` saves a failed review, and that the CI review leaves findings the branch already settled closed. `make verify-deploy` passes; what it doesn't cover is listed in [`docs/specs/deploy-pipeline.md`](docs/specs/deploy-pipeline.md). Treat these as untested until each has run once. What has been verified is recorded in the ledger's Closed section ([`docs/reviews/LEDGER.md`](docs/reviews/LEDGER.md)).
