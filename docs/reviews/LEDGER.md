# Review Ledger: agent-ready-starter

Last reviewed: not yet (seed ledger written at repo creation)
Stage: Demo. No real users, no persistent personal data. Deployed only to local Podman environments on 127.0.0.1.
Next milestone: Public release as a reference repo.

## Open: Now
- (none)

## Open: Before public release
- [ ] **Pin workflow actions by SHA**: `.github/workflows/*.yml`. Workflows reference tags; run `scripts/pin-actions.sh` and commit. *(raised at creation)*
- [ ] **Run the workflows once on a throwaway branch**: none has executed on GitHub. Include `claude-review.yml` and `guardrails.yml`, and confirm on a live PR: a Fix now finding blocks auto-merge; a review with no result fails; a PR touching `.claude/` waits for `guardrails-approved` and loses it on a new push; `guardrails` shows up as a check on the PR and can be required, which is unverified for `pull_request_target`; `make pr` turns on auto-merge only when all three checks are required. *(raised at creation; widened 2026-12-03)*

## Deferred: trigger stated
- [ ] **Authentication and per-user data**: trigger: before storing anything that belongs to a person. The API has no accounts. *(raised at creation)*
- [ ] **Move from SQLite to Postgres**: trigger: before any deployment with more than one process or real data. *(raised at creation)*

- [ ] **Host commands run code the agent can edit**: `make pr`, `make deploy-staging`, `make promote` and `make claude` run scripts and a `Makefile` that the agent in the container can change, on the host, with your GitHub credentials and Podman. Read `git diff` of `scripts/` and `Makefile` before running them after an agent session. trigger: before running the agent against a repository you don't trust. *(raised 2026-12-03)*
- [ ] **The guardrails check reads at most 3000 files**: GitHub's pull request files API stops there, so a larger PR could hide a guarded path. trigger: a PR with more than 3000 changed files. *(raised 2026-12-03)*
- [ ] **Fork PRs can't merge without an admin override**: `claude-review.yml` fails fork PRs on purpose, and `review` is required. trigger: the first outside contributor. *(raised 2026-12-03)*
- [ ] **Restrict container network egress**: trigger: before running Claude in the container against a repository you don't trust. The container isolates files only. *(raised 2026-12-02)*
- [ ] **A ruleset bypass can turn auto-merge into an immediate merge** (uncertain): `make pr` checks which checks the rulesets require, not whether you can bypass them. If your account is on a ruleset's bypass list, GitHub may treat the PR as mergeable at once, and `gh pr merge --auto` then merges before the checks finish. Keep the bypass lists on `main`'s rulesets empty. trigger: anyone is added to a bypass list on `main`, or the live `make pr` check shows a PR merging before its checks complete. *(raised 2026-12-03)*

## Accepted risk
- **Rollback doesn't reverse migrations**: accepted 2026-12-03 with the local deploy pipeline. Rolling back after a migration runs old code against the new schema. Rationale: local prototype, no real data. Revisit if: a deploy target holds data someone cares about.
- **Unauthenticated task API**: accepted at creation. Rationale: demo data only, CSRF-protected, not deployed. Revisit if: it is deployed with public write access.

## Closed
- **Build the container image and run the isolation check**: closed 2026-12-03. The image built with Podman, `make container-install` and `make claude` ran, and `make check` passes inside the container. Isolation check from inside the container: home is the container's own volume, `~/.ssh` is absent and only `/workspace` comes from the host. Masking of `.env` wasn't exercised because the project has no `.env`.
- **verify-deploy clones the real repo's tags**: closed 2026-12-03 in review, before merge. The clone uses `--no-tags`, so its scenario tags can't collide with real releases.

## Not applicable: do not re-raise
- Microservices, Kubernetes, event sourcing, a design system: out of proportion for a demo this size.
- Test coverage percentage: tests pin behavior that matters; a number would not add signal.

## Product
- Not applicable. This is a reference repo, not a product.

## Decisions logged
- Creation: one check command, hooks for rules that can't bend, agent proposes and CI verifies (see `docs/adr/`).
