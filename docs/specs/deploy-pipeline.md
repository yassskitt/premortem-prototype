# Spec: local deploy pipeline

**Summary.** Committed code reaches two local Podman environments. `make deploy-staging` builds an image from the current branch's committed HEAD, starts it as staging and smoke-tests it. `make promote` moves that same image to production after you confirm, smoke-tests it and tags the release. If a smoke test fails, the environment goes back to the image it ran before. Everything runs on your host, because the Claude container has no Podman.

**Goal.** From a clean `main`, you can deploy to staging, promote the tested image to production with a tagged version, and roll back either environment with one command each.

## Acceptance criteria

- [ ] **Image.** `make image` builds `agent-ready-app:<short-sha>` in two stages: Node builds `frontend/dist`, then Python 3.13 runs gunicorn as a non-root user. gunicorn runs one process with threads, so the ledger's "more than one process" trigger for Postgres doesn't fire. `gunicorn` and `whitenoise` are added to `backend/requirements.txt`.
- [x] **Serving.** With whitenoise middleware, `WHITENOISE_ROOT` set to the built frontend and `WHITENOISE_INDEX_FILE = True`, one process serves `/` (`index.html`), `/assets/…` and `/api/…`. The frontend directory comes from `DJANGO_FRONTEND_DIR`; when unset, nothing is served at `/`, as today.
- [ ] **Data and secrets.** The SQLite path comes from `DJANGO_DB_PATH`, which defaults to today's path, so each environment's database sits in its own named volume. The container runs migrations on start. `DJANGO_SECRET_KEY` comes from a Podman secret created once per environment, passed with `type=env`. No `.env` file is read or written.
- [x] **Local HTTP.** Containers run with `DJANGO_SSL_REDIRECT=0` and `DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1`. Cookies stay `Secure`. Chrome and Firefox accept them on `http://localhost`; Safari may not, so the docs say to use `localhost` in Chrome or Firefox.
- [x] **Smoke test.** `scripts/smoke.py <url> [--read-only]` uses only the standard library. It exits 0 only if `/healthz` returns `{"status": "ok"}`, `/` returns the app's HTML and `GET /api/tasks/` returns JSON. Without `--read-only`, it also creates a task and reads it back. It reads `csrftoken` from `Set-Cookie` and sends the cookie and `X-CSRFToken` itself, because Python's cookie jar won't send a `Secure` cookie over HTTP. Any failure exits non-zero and names the step. *Changed 2026-12-04 with slice 1, which removed tasks: it checks `GET /api/auth/me/` instead, and without `--read-only` it posts a sign-in with an unknown username and expects `401`, so it writes nothing in either mode.*
- [ ] **Deploy to staging.** `make deploy-staging` refuses a dirty tree. Otherwise it builds HEAD of the current branch, replaces the staging container on `127.0.0.1:8081` and runs the full smoke test. *Changed 2026-12-04, so a branch can be tried on staging before it merges: staging used to refuse any branch but `main`. `make promote` refuses an image whose commit isn't on `main` instead. Staging keeps its database between deploys, so a branch's migrations stay in it after something else is deployed there (see "Rollback doesn't reverse migrations" in the ledger); the README says how to start staging's data afresh if `main` then fails there.*
- [ ] **Promote.** `make promote VERSION=x.y.z` refuses when staging isn't deployed, when it already matches production, when the tag already exists, or when staging's commit isn't on `main`. Otherwise it shows the staging commit and the commits since the last tag, and waits for you to type `y`. It then retags the staging image to production on `127.0.0.1:8080` without rebuilding, runs the read-only smoke test, and creates the annotated tag `vx.y.z` on that commit. It prints the push command instead of pushing.
- [ ] **Rollback.** A failed smoke test restores the environment's previous image and smoke-tests that image: full on staging, read-only on production. On a first deploy, with no previous image, the container is stopped and the failure reported. `make rollback ENV=staging|production` does the same on demand.
- [x] **One at a time.** A second deploy while one is running exits with "deploy in progress".

## Edge cases

- Port already in use: the start fails, and the error names the port.
- A migration followed by a rollback: old code runs against the new schema. Rollback doesn't reverse migrations. This is documented and accepted for a local prototype.
- The production smoke test only reads, so it never writes test tasks into production data.

## Out of scope

- Automatic staging deploys; starting a deploy manually was chosen. Postgres, authentication, TLS, remote hosts and image registries. CI building the image, which needs an edit to `.github/workflows/`, a human-owned path.

## Test plan

- **Backend (pytest, in `make check`):**
  - With `DJANGO_FRONTEND_DIR` pointing at a fixture `index.html` (no real build), `/` serves it and `/healthz` still works.
  - With `DJANGO_DB_PATH` set, the database goes to that path.
  - `smoke.py` passes against pytest-django's `live_server`, with `CSRF_COOKIE_SECURE` turned on so the secure-cookie path is exercised. It fails when `/healthz` is broken, and in `--read-only` mode it makes no writes.
- **Frontend:** no changes, so no new tests.
- **Host (`make verify-deploy`, needs Podman):** a script runs every scenario on throwaway names and ports. It covers deploy, promote, each promote refusal, a forced smoke failure and its rollback, a first-deploy failure, a port in use and the lock. You run it once on your host and paste the output into the PR.

Serving and Smoke test are proven by `make check`; the rest need Podman and are proven by `make verify-deploy` on the host.

Host results, 2026-12-04: `make verify-deploy` passed all 22 scenarios, and a real `make deploy-staging` from `main` passed its smoke test. Local HTTP and One at a time are ticked: the first by hand, the second by a scenario. Five boxes stay open because parts of them are unasserted:
- **Deploy to staging**: the deploy works, but no scenario runs it from a dirty tree, so that refusal is untested.
- **Image**: no scenario checks the user or the Python version; they come from the Containerfile.
- **Data and secrets**: shown only indirectly: the app can't start without `DJANGO_SECRET_KEY`, and writes succeed after the migrations ran. No scenario checks that each environment has its own volume, that the secret is passed with `type=env`, or that no `.env` is read; those come from `scripts/deploy.sh`.
- **Promote**: the scenarios answer `y` through a pipe, so nothing checks that the staging commit and the commits since the last tag are shown, that any other answer refuses, that the push command is printed, or that the tag is annotated rather than just present.
- **Rollback**: only staging's is exercised. Production's rollback, with its read-only smoke test, isn't.

Local HTTP was checked by hand on staging: adding a task works in Chrome and Firefox and fails in Safari, as expected.

## Deviations

- The app image has its own ignore file, `deploy/app.containerignore`, passed with `--ignorefile`. The root `.containerignore` belongs to Claude's image and deliberately sends it nothing, so the two builds can't share one.
- `make lint` now also lints `scripts/`, so `smoke.py` is held to the backend's ruff rules. It needed one fix: the URL scheme is checked before any request is made.
