# Review Ledger: agent-ready-starter

Last reviewed: 2026-12-04 (blocking paths verified on live pull requests; deploy pipeline verified on the host)
Stage: Demo. No real users; the only personal data is facilitator accounts (a username and a password hash) and the names contributors join a press day with. Deployed only to local Podman environments on 127.0.0.1.
Next milestone: Public release as a reference repo.

## Open: Now
- (none)

## Open: Before public release
- [ ] **Verify what's left of the loop on a live PR**: the passing path and the two main blocking paths are verified (see Closed). Still unconfirmed: the current `make pr` leaves auto-merge off when a required check is missing (seen live only with the script before #7, and since then only in the stub tests described in PR #7); a review that returns no result fails the check (the gate's handling of empty, `{}`, invalid and non-numeric results was tested locally, but not live, because producing it means breaking the secret or the workflow); the `@claude` workflow (`claude.yml`) responds to a mention. *(raised at creation; narrowed 2026-12-04)*

## Deferred: trigger stated
- [ ] **Move from SQLite to Postgres**: trigger: before any deployment with more than one process or real data. *(raised at creation)*

- [ ] **Host commands run code the agent can edit**: `make pr`, `make deploy-staging`, `make promote`, `make facilitator` and `make claude` run scripts and a `Makefile` that the agent in the container can change, on the host, with your GitHub credentials and Podman. Read `git diff` of `scripts/` and `Makefile` before running them after an agent session. trigger: before running the agent against a repository you don't trust. *(raised 2026-12-03)*
- [ ] **The guardrails check reads at most 3000 files**: GitHub's pull request files API stops there, so a larger PR could hide a guarded path. trigger: a PR with more than 3000 changed files. *(raised 2026-12-03)*
- [ ] **`guardrails` depends on an Actions policy**: since 2026-12-02 GitHub blocks `pull_request_target` on public repositories unless an Actions policy allows it (Settings → Actions → Policies). If that policy is removed or narrowed, `guardrails` errors and every PR blocks, because the check is required. It fails closed, not open. trigger: `guardrails` fails with "GitHub restricts `pull_request_target`". *(raised 2026-12-03)*
- [ ] **Fork PRs can't merge without changing the ruleset**: `claude-review.yml` fails fork PRs on purpose, and `review` is required. trigger: the first outside contributor. *(raised 2026-12-03)*
- [ ] **A workflow can post a check named like a required one** (uncertain): the required checks are tied to GitHub Actions, not to a workflow file, so a workflow added in a PR could report a passing `guardrails` or `review`. Such a PR also changes `.github/workflows/`, so the real `guardrails` fails it; which result GitHub honours when two runs share a name is unverified. A step using `GITHUB_TOKEN` could do the same without adding a job. trigger: a PR adds or changes a workflow file. *(raised 2026-12-03)*
- [ ] **Dependabot PRs probably fail the required `review` check** (uncertain): on Dependabot-triggered `pull_request` runs, GitHub supplies only Dependabot secrets, so `CLAUDE_CODE_OAUTH_TOKEN` is likely empty and `claude-review.yml` fails closed. Every Dependabot PR would then sit `BLOCKED`. Likely fix, a person's call since workflows are human-owned: add the token as a Dependabot secret and confirm the action accepts the `dependabot[bot]` actor. trigger: the first Dependabot PR opens. *(raised 2026-12-04)*
- [ ] **One breaking minor update holds back its whole Dependabot group**: minor and patch updates are grouped per ecosystem, so a minor release that breaks `make check` (TypeScript minors don't follow semver) blocks every other update in that group. Fix: add `exclude-patterns` for that package to its group. trigger: a grouped Dependabot PR fails `check` because of one package. *(raised 2026-12-04)*
- [ ] **Retention policy**: nothing decides what is kept after a press-day session (shared pieces, names, individual answers) or for how long. Feature 1 is a demo with no real data. trigger: before a session with real data. *(raised 2026-12-04)*
- [ ] **Restrict container network egress**: trigger: before running Claude in the container against a repository you don't trust. The container isolates files only. *(raised 2026-12-02)*

## Accepted risk
- **Rollback doesn't reverse migrations**: accepted 2026-12-03 with the local deploy pipeline. Rolling back after a migration runs old code against the new schema. Rationale: local prototype, no real data. Revisit if: a deploy target holds data someone cares about.

## Closed
- **Per-user data**: closed 2026-12-04 with the press-day skeleton. Each press day belongs to the facilitator who created it: the list shows only your own, and every facilitator endpoint returns `401` signed out and `404` for another facilitator's press day, each tested. Contributors have no accounts; their browser session holds their place.
- **Unauthenticated task API**: closed 2026-12-04. Tasks were removed with the press-day skeleton, endpoints and all.
- **Build the container image and run the isolation check**: closed 2026-12-03. The image built with Podman, `make container-install` and `make claude` ran, and `make check` passes inside the container. Isolation check from inside the container: home is the container's own volume, `~/.ssh` is absent and only `/workspace` comes from the host. Masking of `.env` wasn't exercised because the project has no `.env`.
- **Pin workflow actions by SHA**: closed 2026-12-03. `pin-actions.sh` ran against the live API (after a fix for macOS `sed`), and every `uses:` line in `.github/workflows/` on `main` names a full commit SHA.
- **Verify `guardrails` on a live PR**: closed 2026-12-03, on two draft test PRs, one adding a file under `.claude/` and a control adding one under `docs/`. All six scenarios behaved as designed: the guarded PR failed and named the file; the control passed with no label; adding `guardrails-approved` passed; a new push removed the label and failed; re-adding passed; adding an unrelated label removed the approval and failed. This settled the two open questions: `pull-requests: write` is enough to remove a label, and the `pull_request_target` check attaches to the PR's latest commit and shows as required. It needed one setup step, an Actions policy allowing `pull_request_target` (see Deferred).
- **`make pr` and auto-merge on a live PR**: closed 2026-12-03 with PR #7. With `main` protected only by rulesets, `make pr` first reported none of the three checks as required and left auto-merge off, which is the safe direction. After the fix in #7 it read the rulesets, turned on auto-merge by itself, and the PR merged only after `check`, `review` and `guardrails` had all passed. That also shows a clean CI review lets a PR through.
- **A ruleset bypass can turn auto-merge into an immediate merge**: closed 2026-12-03. Ruleset `28703758` on `main` has `enforcement: active` and `bypass_actors: []`, read from the API, so nobody can bypass `check`, `review` or `guardrails` while that holds. An admin can still edit or disable the ruleset. Reopen if anyone is added to a bypass list on `main`, the ruleset's enforcement changes, or a PR merges before its checks complete.
- **A failing `check` or a Fix now review blocks merging**: closed 2026-12-04, on two test PRs opened without auto-merge and closed unmerged. One added a test that always fails: `check` failed and GitHub reported the PR as `BLOCKED`. The other added `@csrf_exempt` to `PATCH /api/tasks/<id>/`, which every test still passed: `review` failed and the PR was `BLOCKED`, and its review comment named the CSRF exemption as a Fix now finding (confirmed by the person). Not tested live with auto-merge on: inferred that it would not have merged either, because auto-merge waits on the same required checks.
- **The CSRF test didn't cover `PATCH`**: closed 2026-12-04. Found by the blocking test above, where `@csrf_exempt` on `PATCH` passed every test. `test_updates_require_a_csrf_token` now fails if `PATCH` accepts a write without a token.
- **Run the deploy pipeline on a host with Podman**: closed 2026-12-04. The person ran `make verify-deploy` on `main`: 22 passed, 0 failed. That covers deploy, promote and each of its refusals, a failing first deploy, a failed deploy rolling back to the previous image, `make rollback ENV=staging`, a port in use and the lock. A real `make deploy-staging` then passed its smoke test. By hand on staging, adding a task works in Chrome and Firefox and fails in Safari, as the spec expected, most likely because Safari won't send the `Secure` cookie over HTTP (the cause wasn't inspected). What no scenario covers is listed under Host results in `docs/specs/deploy-pipeline.md`.
- **Run `ci.yml` on GitHub**: closed 2026-12-03. The person confirmed `check` passed on pull requests #1–#3. That shows it runs; that a failing `check` blocks a merge was verified separately (see above).
- **verify-deploy clones the real repo's tags**: closed 2026-12-03 in review, before merge. The clone uses `--no-tags`, so its scenario tags can't collide with real releases.

## Not applicable: do not re-raise
- Microservices, Kubernetes, event sourcing, a design system: out of proportion for a demo this size.
- Test coverage percentage: tests pin behavior that matters; a number would not add signal.

## Product
- Not applicable. This is a reference repo, not a product.

## Decisions logged
- Creation: one check command, hooks for rules that can't bend, agent proposes and CI verifies (see `docs/adr/`).
- 2026-12-03: `main` is protected by one ruleset (`28703758`, read from the API). It requires `check`, `review` and `guardrails`, each tied to `integration_id` 15368 (GitHub Actions' app ID, from memory; the output shows only the number). That stops other apps from satisfying them, not other workflows: any Actions workflow can post a check with the same name (see Deferred). It blocks deleting `main` and force-pushing to it, and it requires branches to be up to date before merging. It requires no approving review: a person's judgment goes into the spec, guardrail changes and `make promote` instead of every merge. The response matched the shape `make pr` reads.
