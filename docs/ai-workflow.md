# How the AI workflow works

Every rule in an agent setup is one of two kinds:

- **Advisory**: written in a prompt, `CLAUDE.md` or a skill. The model reads it and decides. It usually complies, with no guarantee.
- **Enforced**: configured in the harness (hooks, deny rules) or outside it (CI, branch protection). It happens whatever the model decides.

This repo uses advisory rules for judgment and enforced rules for anything that can't have exceptions.

## Rule inventory

| Rule | Kind | Mechanism |
| --- | --- | --- |
| Run the checks before saying done | Enforced | Stop hook runs `make check` and blocks on failure. It skips the check when the working tree is clean or dependencies aren't installed, and skips the suite when the exact files (untracked included) already passed; `make check-once` does the same for `/build` and `/pr` |
| The same checks gate merging | Enforced | `ci.yml` runs `make check`, on drafts too, so work in progress shows its tests. It passes without running when a pull request touches only docs that no test reads (`docs/design/` is read by one), and on a push to `main` whose tree is exactly the merged pull request's head that passed |
| Don't edit guardrails, workflows or `.env` | Enforced for Edit/Write tools; a shell command gets past the hook | `PreToolUse` hook (`guard_paths.py`) alone, covering `.claude/settings.json`, `.claude/hooks/`, `.github/workflows/` and `.env` files. It doesn't cover `.claude/skills/` or `CLAUDE.md`, which only `guardrails.yml` catches |
| Guardrail changes need a person | Enforced | `guardrails.yml` (required check, runs `main`'s copy) fails until a person adds `guardrails-approved`; a new push removes it, and other labels leave it as it was |
| Don't edit applied migrations | Enforced | Same hook; new migration files are allowed |
| Don't read secrets | Enforced for the Read tool | Deny rules stop reading `./.env`, `./.env.local`, `./.env.production`, `./.dev.vars` and `~/.ssh/**`. The env patterns match the project root only, so a `.env` file elsewhere is readable |
| No network tools, force pushes or destructive git and `gh` commands | Enforced for the patterns listed | Deny rules in `.claude/settings.json` for `curl`, `wget`, `git push --force`/`-f`, `git push origin main`, `git reset --hard`, `git clean`, `rm -rf`, `gh pr merge`, `gh issue delete` and `gh repo delete`. A forced push those patterns miss, such as `--force-with-lease`, is allowed by the `git push` allow rule |
| Pushes go ahead without asking | Advisory | `git push` is on the allow list, with no `ask` rule. The container has no GitHub credentials, so pushes from it fail; a cloud session running `/next` pushes with the person's GitHub access, and its pull request still merges only through the required checks ([ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| Commits go ahead without asking; the person checks after review | Advisory | `git commit` and `gh pr create` are on the allow list. Before `/pr` has written the pull request, `make pr` pushes to a draft, opening one if none is open. After, it marks the draft ready, which starts the CI review, and turns on auto-merge without a prompt, so read `git log -p main..HEAD` before that run |
| Merge only when the checks and the CI review pass | Enforced | Required status checks `check`, `review`, `guardrails` and `spec-gate`; `make pr` turns on auto-merge only when `main` requires all four; a person merges spec PRs after approving them |
| A Fix now finding blocks the merge | Enforced in CI, advisory locally | `claude-review.yml` fails on a draft, and when the review reports a Fix now, or returns nothing. A draft records no verdict, so the first review after it is marked ready is whole. Each verdict is recorded as a `review-verdict` status; the next run skips a commit that already passed and otherwise reviews only the change since the last trusted verdict (`scripts/review_scope.py`). The first review of a pull request is always whole. A pull request that touches only `docs/specs/` or `docs/design/` gets no CI review: `spec-gate.yml` holds new specs and changed acceptance criteria for a person, so other spec edits merge with neither, and the design reference is mostly reference material. Other docs are reviewed against the docs bar in `bar-matches-stage` |
| Review in a context that didn't write the code | Enforced in CI, advisory locally | CI starts fresh; locally `/review` runs once per branch as a subagent. The builder's fixes to its findings, and to a failed CI review's, go to the next CI review, which closes a fix only when the diff shows it |
| Write a spec for non-trivial features, fact-checked before approval | Advisory | `/spec` skill |
| A new spec merges only once a person approves it | Enforced | `spec-gate.yml` (required check, runs `main`'s copy) fails a PR that adds a spec until a person adds `spec-approved`; a new push removes it ([ADR 0004](adr/0004-spec-and-build-streams.md)) |
| An approved spec's acceptance criteria are locked | Enforced | `spec-gate.yml` also fails a PR that changes an approved spec's acceptance criteria, compared from the merge base, until a person adds `spec-approved`. Ticking a box needs no label; removing a spec or moving it out of `docs/specs/` counts as a change ([ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| The spec writer on GitHub writes one new spec and nothing else | Enforced | `claude-spec.yml`: no shell or web tools, edits only under `docs/specs/`; the steps that push check that exactly one new spec changed |
| Build to the spec, record departures | Advisory | `/build` skill, `docs/rubric.md`, the spec's Deviations |
| One agent build at a time, and what it can't settle goes to a person | Advisory | `/next` refuses while a pull request labelled `agent-build` is open, builds one spec per session, and ends anything it can't settle in a draft pull request labelled `needs-person` ([ADR 0005](adr/0005-builds-in-a-cloud-session.md)). A scheduled task starts it three times each weekday, which caps the builds a day. Each run claims its spec at once with a draft `agent-build` pull request, so a later firing refuses; a firing that finds one open for more than four hours without `needs-person` hands it over. Each run updates the pinned Backlog issue ([ADR 0006](adr/0006-builds-on-a-schedule.md)) |
| A feature issue's labels follow its spec | Enforced | `backlog-labels.yml` reads each merged spec's header line: a new queued spec moves its issue to `queued`, a built one takes `building` and `needs-person` off |
| Review the diff, don't re-raise closed findings | Advisory | `/review` skill, the ledger, and in CI the pull request's Review section (only what a reviewer or the person ended counts as closed) |
| Retrospective figures come from one script, and every claim is fact-checked | Advisory | `/retro` skill: numbers only from `scripts/retro_metrics.py`, which scores complexity the way `make check`'s budget does, and a fresh subagent checks the page against the repository ([docs/retro/README.md](retro/README.md)) |
| Keep validation in views, no `csrf_exempt` | Advisory, backed by a test | `CLAUDE.md`; `test_every_write_refuses_a_request_without_a_csrf_token` and `test_phone_writes_need_a_csrf_token` fail if CSRF is disabled, and each phase's tests have their own |
| Promote to production and tag a release | Human only | `make promote` waits for a typed `y`; the container has no Podman or GitHub credentials, so the agent can't run it. A cloud session has the person's GitHub access but no Podman, and `CLAUDE.md` forbids it to create release tags |

If you keep adding emphasis to an advisory line and the agent still misses it, promote it to an enforced rule. If an enforced rule is only a preference, demote it.

## Principles

1. **Tell the agent what it can't see.** `CLAUDE.md` is short and holds only what the code doesn't say.
2. **Give it a check that returns pass or fail.** One command, `make check` ([ADR 0001](adr/0001-one-check-command.md)).
3. **Enforce what can't bend.** Hooks and CI, not prose ([ADR 0002](adr/0002-hooks-over-prose.md)).
4. **Keep the human's judgment where it matters.** The agent proposes, CI verifies, a person approves ([ADR 0003](adr/0003-agent-proposes-ci-verifies.md)).
5. **Review with memory.** The ledger keeps settled findings settled.
6. **Be honest about AI involvement.** The PR template asks what the agent wrote and what the author verified.

## Deliberately not here

- No orchestration or parallel sessions. A scheduled task does start `/next`, but one build runs at a time ([ADR 0006](adr/0006-builds-on-a-schedule.md)). Three subagents run, each for one reason: the spec fact-check, the review and the retrospective's fact-check must not share the author's context.
- No test-coverage target. The tests exist to pin behavior that matters, including a CSRF guardrail.
- No custom framework or abstraction layers for the agent's benefit.
