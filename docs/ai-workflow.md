# How the AI workflow works

Every rule in an agent setup is one of two kinds:

- **Advisory**: written in a prompt, `CLAUDE.md` or a skill. The model reads it and decides. It usually complies, with no guarantee.
- **Enforced**: configured in the harness (hooks, deny rules) or outside it (CI, branch protection). It happens whatever the model decides.

This repo uses advisory rules for judgment and enforced rules for anything that can't have exceptions.

## Rule inventory

| Rule | Kind | Mechanism |
| --- | --- | --- |
| Run the checks before saying done | Enforced | Stop hook runs `make check` and blocks on failure. It skips the suite when the exact files (untracked included) already passed, recorded in a stamp in the git directory; `make check-once` does the same for `/build` and `/pr` |
| The same checks gate merging | Enforced | `ci.yml` runs `make check`. It passes without running when a pull request touches only docs that no test reads (`docs/design/` is read by one), and on a push to `main` whose tree is exactly the merged pull request's head that passed |
| Don't edit guardrails, workflows or `.env` | Enforced for Edit/Write tools; a shell command gets past the hook | `PreToolUse` hook (`guard_paths.py`), deny rules |
| Guardrail changes need a person | Enforced | `guardrails.yml` (required check, runs `main`'s copy) fails until a person adds `guardrails-approved`; a new push removes it, and other labels leave it as it was |
| Don't edit applied migrations | Enforced | Same hook; new migration files are allowed |
| No network tools or force pushes | Enforced | Deny rules in `.claude/settings.json` |
| Ask before push | Enforced | `ask` rule on `git push`, and the container has no GitHub credentials. A cloud session running `/next` has the person's GitHub access; there the `ask` rule prompts the watching person on each push only in a permission mode that keeps `ask` rules, so the person picks the mode. A scheduled `/next` run uses Auto mode, which pushes without a prompt; the rule stays, and its pull request still merges only through the required checks ([ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| Commits go ahead without asking; the person checks after review | Advisory | `git commit` is on the allow list. `make pr` pushes and turns on auto-merge without a prompt, so read `git log -p main..HEAD` before running it |
| Merge only when the checks and the CI review pass | Enforced | Required status checks `check`, `review`, `guardrails` and `spec-gate`; `make pr` turns on auto-merge only when `main` requires all four; a person merges spec PRs after approving them |
| A Fix now finding blocks the merge | Enforced in CI, advisory locally | `claude-review.yml` fails when the review reports one, or returns nothing. Each verdict is recorded as a `review-verdict` status; the next run skips a commit that already passed and otherwise reviews only the change since the last trusted verdict (`scripts/review_scope.py`). The first review of a pull request is always whole |
| Review in a context that didn't write the code | Enforced in CI, advisory locally | CI starts fresh; locally `/review` runs as a subagent |
| Write a spec for non-trivial features, fact-checked before approval | Advisory | `/spec` skill |
| A new spec merges only once a person approves it | Enforced | `spec-gate.yml` (required check, runs `main`'s copy) fails a PR that adds a spec until a person adds `spec-approved`; a new push removes it ([ADR 0004](adr/0004-spec-and-build-streams.md)) |
| An approved spec's acceptance criteria are locked | Enforced | `spec-gate.yml` also fails a PR that changes an approved spec's acceptance criteria, compared from the merge base, until a person adds `spec-approved`. Ticking a box needs no label; removing a spec or moving it out of `docs/specs/` counts as a change ([ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| The spec writer on GitHub writes one new spec and nothing else | Enforced | `claude-spec.yml`: no shell or web tools, edits only under `docs/specs/`; the steps that push check that exactly one new spec changed |
| Build to the spec, record departures | Advisory | `/build` skill, `docs/rubric.md`, the spec's Deviations |
| One agent build at a time, and what it can't settle goes to a person | Advisory | `/next` refuses while a pull request labelled `agent-build` is open, builds one spec per session, and ends anything it can't settle in a draft pull request labelled `needs-person` ([ADR 0005](adr/0005-builds-in-a-cloud-session.md)). A scheduled task starts it three times each weekday, which caps the builds a day. Each run claims its spec at once with a draft `agent-build` pull request, so a later firing refuses; a firing that finds one open for more than four hours without `needs-person` hands it over. Each run updates the pinned Backlog issue ([ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| A feature issue's labels follow its spec | Enforced | `backlog-labels.yml` reads each merged spec's header line: a new queued spec moves its issue to `queued`, a built one takes `building` and `needs-person` off |
| Review the diff, don't re-raise closed findings | Advisory | `/review` skill, the ledger, and in CI the pull request's Review section (only what a reviewer or the person ended counts as closed) |
| Keep validation in views, no `csrf_exempt` | Advisory, backed by a test | `CLAUDE.md`; `test_writes_require_a_csrf_token` (POST) and `test_updates_require_a_csrf_token` (PATCH) fail if CSRF is disabled |
| Promote to production and tag a release | Human only | `make promote` waits for a typed `y`; the container has no Podman or GitHub credentials, so the agent can't run it. A cloud session has the person's GitHub access but no Podman, and `CLAUDE.md` forbids it to create release tags |

If you keep adding emphasis to an advisory line and the agent still misses it, promote it to an enforced rule. If an enforced rule is only a preference, demote it.

## Principles

1. **Tell the agent what it can't see.** `CLAUDE.md` holds the verify commands, conventions that aren't obvious from the code, and anything that has had to be corrected twice. It stays short; the agent reads the code for everything else.
2. **Give it a check that returns pass or fail.** One command, `make check`, is the definition of good for the agent, for CI and for humans. See [ADR 0001](adr/0001-one-check-command.md).
3. **Enforce what can't bend.** See [ADR 0002](adr/0002-hooks-over-prose.md).
4. **Keep the human's judgment where it matters.** The agent proposes; CI verifies; a person approves. See [ADR 0003](adr/0003-agent-proposes-ci-verifies.md).
5. **Review with memory.** The ledger records what was found, fixed, accepted and deferred, with the condition that would reopen each. A review that re-raises settled items stops being read.
6. **Be honest about AI involvement.** The PR template asks which parts the agent wrote and what the author verified.

## Deliberately not here

- No orchestration or parallel sessions. A scheduled task does start `/next`, but one build runs at a time ([ADR 0006](adr/0006-builds-on-a-schedule.md)). Two subagents run, each for one reason: the spec fact-check and the review must not share the author's context.
- No test-coverage target. The tests exist to pin behavior that matters, including a CSRF guardrail.
- No custom framework or abstraction layers for the agent's benefit.

## Changes

One line per change to a skill, the rubric or a guardrail, with the failure that caused it. Prompts get better one observed failure at a time.

- 2026-12-11: `/next` runs on a schedule, and `spec-gate.yml` locks an approved spec's acceptance criteria: approved specs waited for a person to start each build, and an unattended builder could have rewritten what was agreed with nobody watching. `/next` claims its spec with a draft pull request before building, hands over a build left open for four hours, and keeps the pinned Backlog issue up to date (`scripts/backlog_status.py`); `/build` puts the note on an unticked criterion under Deviations, off the locked line ([ADR 0006](adr/0006-builds-on-a-schedule.md)).
- 2026-12-11: checks run only on what changed since they last passed: the CI review re-read the whole pull request on every push and again when a cleared draft was marked ready, a docs-only pull request installed and tested the whole app, `make check` ran several times locally on the same files, and CI ran again on `main` after a merge that changed nothing. The CI review trusts an earlier verdict only when its run was `claude-review.yml` on that commit, with `main`'s copy of the workflow, for that same pull request into `main`; a status a pull request writes itself, or a verdict from another pull request on the same commit, doesn't count ([spec](specs/fewer-repeat-checks.md)).
- 2026-12-11: `/next` builds the next approved spec in a cloud session a person starts, and `backlog-labels.yml` keeps each feature issue's labels in step: approved specs collected on `main` faster than builds that needed a person at the host to push, open the pull request and fetch each CI review. `make ci-review` now reads GitHub through `gh api` REST (`scripts/ci_review.py`), which the cloud session allows and `gh pr` is not; and after phase 1's trial, merged spec issues stayed `spec-in-review` with nothing to move them.
- 2026-12-11: `claude-spec.yml` no longer turns on auto-merge, and the person merges a spec PR after approving it: on the first trial (#58), auto-merge turned on with the GitHub App's token never fired after every check passed, while the same flow merged once the person turned auto-merge on themselves (#60). Whether the App's token or the label-triggered `spec-gate` run finishing last was the cause is unconfirmed; merging by hand works with either.
- 2026-12-11: specs can be written and approved on GitHub (`claude-spec.yml`, `spec-gate.yml`, `make backlog`), apart from building: approving a spec waited on a building session, so the backlog of approved specs never grew ahead of the builds. `guardrails.yml` now ignores labels other than its own, which would otherwise deadlock a PR that needs both approvals.
- 2026-12-04: `/build` and `/review` no longer ask before each commit: the person was asked to OK commits before review had run, and wants their check to come after commit and review. Commits now go ahead without asking, and the person reads the reviewed branch before running `make pr`, which itself has no prompt.
- 2026-12-04: the person spent much of each slice waiting on re-reviews and repeated `make check` runs. Tests now use a fast password hasher (`make check` went from 30s to 5s, almost all of it in user setup). A local review after the first on a branch reviews only the change since the last reviewed commit, and findings already ended stay ended; a Fix now answer is judged once, not twice, before it goes to the person. `/build` runs single tests while iterating.
- 2026-12-04: `bar-matches-stage` in the rubric, and `/review` takes its Fix now bar from it: PR #28 (docs only: specs) failed one CI review after another, each run finding a new blocker, while the person's bar for a demo is "is it functional". At Demo, Fix now is what stops it working, loses data, commits a secret, harms the person's machine or accounts, gets past sign-in, authorization or CSRF, or breaks `CLAUDE.md`; for docs, a spec that can't be built to its own criteria or the conditions above, rules that contradict, or a misstated control. Anything else is Ledger only if it breaks a named rubric rule, and Dismiss otherwise.
- 2026-12-04: the CI review kept raising findings the local review hadn't, and the person had to relay each round to Claude by hand. `make ci-review` now saves a failed CI review where Claude in the container can read it, and `/build` sends its findings through the local reviewer. The CI review also reads what the branch settled (its ledger and the pull request's Review section), so a finding the local reviewer or the person already ended isn't raised again; a decline by the builder alone still counts as open. Whether re-raised findings were part of the problem is unconfirmed on a live PR.
- 2026-12-03: `/review` reports every finding and sorts each into Fix now, Ledger or Dismiss, instead of capping at five: a capped reviewer finds a bug and then leaves it out. It runs in a fresh context, because the deploy pipeline's self-review missed what a fresh reviewer caught (wrong-image rollbacks passing, an empty `DJANGO_SSL_REDIRECT` disabling HTTPS).
- 2026-12-03: `/spec` gets a fact-check by a fresh subagent: the deploy spec's first draft had six claims that couldn't work as written (hard-coded SQLite path, whitenoise not serving `/`, Secure cookies over HTTP).
- 2026-12-03: `/build` and `/pr` added; `/release` removed, because `make promote` now tags releases.
