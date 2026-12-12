# Spec: trim the reference docs to pointers (step 5 of the refactor)

Issue: none · Depends on: contributors-by-email · Builder: agent · Status: built

**Summary.** After steps 1–4 land, the docs a newcomer reads to find their way around describe the code as it is, and say no more than they need to. The long API description and the privacy paragraph in `architecture.md` are replaced by pointers to the code that holds them. Copies of what the code, the scripts or other docs already say are removed. The onboarding HTML page and the workflow change log are deleted. Records of past decisions (specs, ADRs, the product brief and plan, the design system handoff, the review ledger) are left as they are.

**Goal.** A newcomer can find where any part of the app, the workflow or the safeguards lives, and nothing they read describes code that has since changed.

## Which docs this covers

- **Reference docs, kept current, and edited here:** `README.md`, `docs/architecture.md`, `docs/security.md`, `docs/container.md`, `docs/ai-workflow.md`. `docs/rubric.md` is reference too, and current; it is only checked.
- **Archival docs, left untouched even where stale:** `docs/specs/`, `docs/adr/`, `docs/product/`, `docs/design/advance-edition/` (its `tokens.json` is read by `frontend/src/tokens.test.ts`, so it isn't moved or renamed either), `docs/reviews/LEDGER.md`.
- **Human-owned, out of reach:** `CLAUDE.md`, `.claude/` and `.github/workflows/`. Anything stale there is listed for the person under the spec's Deviations, not edited.

## Acceptance criteria

- [x] **The two kinds of doc are named.** The README's Layout says which docs are reference (kept current) and which are records (not updated after they're written).
- [x] **`architecture.md` points instead of restating.**
  - The Contract bullet is replaced by pointers: routes in `backend/config/urls.py`, response types in `frontend/src/api.ts`, and the behaviour of each phase in its spec and tests.
  - The Privacy bullet is replaced by two pointers: each surface's state is built in `pressday/views/projections.py`, and the per-surface allow-lists that bound it are in the privacy tests (`test_api.py`, and the after-print walk in `test_correction.py`).
  - It names the `pressday/views/` layers in import order, citing `layers-import-one-way`.
  - It says which tables are the permanent record (`PressDay`, `Contributor`, `EditionItem`) and which are the live session deleted at print (`Session`, `Seat` and everything under them), citing `lifetime-shapes-the-schema`.
  - Deployment no longer says "Not included". It points to the `make deploy-staging`, `make promote` and `make rollback` commands in the README.
  - Request flow drops what `CLAUDE.md` already says (echo the cookie as `X-CSRFToken`, `400` on bad input). It keeps what `CLAUDE.md` doesn't say: the console and phone call `/api/csrf/` on load and the read-only screen doesn't, and the app reads the cookie on every request because signing in rotates it.
  - Configuration points to `backend/config/settings.py` as the full list of environment variables and to `.env.example` for the common ones. It no longer says `.env.example` lists them all, and it says the HTTPS redirect can be turned off with `DJANGO_SSL_REDIRECT=0`.
  - The rest (Shape, Live updates, Public address with the laptop-only rule, Look) stays, cut to what orients a reader.
- [x] **`security.md`.** The Controls table stays. Each row gives the threat and the control in one or two sentences. Under Residual risks, "Partly tested" becomes one line pointing to the ledger's "Open: Before public release".
- [x] **`container.md`.** The configuration table is replaced by three lines saying what the container isolates (only the project folder, secrets masked, read-only root without capabilities) and pointing to `scripts/run-claude.sh` and `Containerfile` for the exact settings. Run, Common tasks and Limits stay.
- [x] **`ai-workflow.md`.**
  - The Changes section is deleted; git history keeps it.
  - Principles become one line each, linking the ADR where there is one.
  - The rule inventory stays. Each row is checked against `.claude/settings.json`, `.claude/hooks/` and the workflows, and corrected where wrong. Known disagreements to fix:
    - the CSRF row names two tests that don't exist; it names `test_every_write_refuses_a_request_without_a_csrf_token` and `test_phone_writes_need_a_csrf_token`, and says each phase has its own;
    - edits to guardrails, workflows and `.env` are blocked by `guard_paths.py` alone (the deny rules only stop reading `./.env`, `./.env.local`, `./.env.production`, `./.dev.vars` and `~/.ssh/**`; the four env patterns match the project root only, so a `.env` file elsewhere is readable), and the hook doesn't cover `.claude/skills/` or `CLAUDE.md`, which only `guardrails.yml` catches;
    - the deny rules cover `curl`, `wget`, `git push --force`/`-f` and `rm -rf`; other forced pushes fall to the `git push` ask rule;
    - the Stop hook skips the check when the working tree is clean or dependencies aren't installed;
    - `gh pr create` is on the allow list.
- [x] **`docs/ai-workflow.html` is deleted**, along with the README link to it. The README's "More" points to `ai-workflow.md` for the reasoning behind the rules and to the ledger for what is still unverified, without listing those items.
- [x] **Nothing named is missing.** Every repository path, make target, test name and Python function or setting named in a reference doc exists on the branch. Things that live outside the repository by design are exempt: secret files (`.env` and its variants), host and container paths (`~/.ssh`, `/workspace`, `/tmp`), installed dependencies (`backend/.venv`, `frontend/node_modules`) and Podman volumes.
- [x] **No broken links.** Every relative link in a reference doc resolves.
- [x] **`make check` passes.**

## Edge cases

- **A doc describes behaviour steps 1–4 change.** Today that is all inside the Contract and Privacy bullets (the join body, the privacy test's 02–05 walk), which are deleted, not patched. Any later mention of moved code is caught by the "nothing named is missing" check.
- **A ledger item about something this step fixes** (`ai-workflow.html` duplicates its docs). The ledger is archival here; `/review` closes the item when it sees the deletion.
- **Steps 1–4 aren't built yet.** This step is built last, against their code, so the docs describe the end state.

## Out of scope

- **Archival docs**, as listed above, including the specs' "(step n of 4)" headings, which were accurate when written.
- **`CLAUDE.md`, skills and `.github/workflows/`**: human-owned.
- **`.github/pull_request_template.md`**: current, and a form rather than a reference doc.
- **`.tmp/`**: git-ignored, not part of the repo.
- **New docs.** Nothing is added beyond the pointers above.

## Test plan

- Backend and frontend: untouched; `make check` runs unchanged.
- Outside `make check`, in `/build` and checked again by `/review`:
  - a script that extracts each backticked repository path, `make` target, test name and Python identifier from the reference docs, skips the exempt kinds above, and confirms each exists in the repo (paths on disk, targets in the `Makefile`, names by `grep`);
  - a script that resolves every relative Markdown link in them.
  
  Their output goes in the PR's "How it was checked".
- `/review` compares each changed section against the code it points to.

## Deviations

- **The push rules changed after approval.** The spec expected forced pushes the deny rules miss to "fall to the `git push` ask rule". A later change to `.claude/settings.json` (#77) emptied the `ask` list and put `git push *` on the allow list, and added deny rules for `git push origin main`, `git reset --hard`, `git clean`, `gh pr merge`, `gh issue delete` and `gh repo delete`. The inventory and `security.md` describe the file as it is now: pushes go ahead without asking, and a forced push the deny patterns miss (such as `--force-with-lease`) is allowed. The "Ask before push" row became "Pushes go ahead without asking".
- **One more privacy pointer.** The Privacy pointer also names `test_the_editions_replies_carry_no_more_than_their_allow_list`, the allow-list test for the phone's past editions, which is in `test_api.py` alongside the one the spec names.
- **Stale in human-owned files, for the person to fix:**
  - `CLAUDE.md` says "A hook blocks edits to the first two" (`.claude/` and `.github/workflows/`); `guard_paths.py` blocks only `.claude/settings.json`, `.claude/hooks/` and `.github/workflows/`, not `.claude/skills/`.
  - The `/next` skill (`.claude/skills/next/SKILL.md`) says "A `git push` asks the person watching only in a permission mode that keeps `ask` rules"; there is no `ask` rule now.
  - `.claude/settings.json` lists several allow and deny entries twice.
