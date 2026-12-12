# Spec: backlog phase 1, the spec stream

Issue: none · Depends on: none · Builder: person · Status: built

**Summary.** A person opens a feature issue and adds the `needs-spec` label. A workflow has Claude write and fact-check the spec, then opens a pull request with it, its assumptions and up to three open questions. The person answers with `@claude` on the pull request or approves it by adding `spec-approved`, then merges it once the usual checks pass. `make backlog` lists approved specs in the order they would be built. No code is built automatically yet. See the [plan](../product/backlog-workflow-plan.md).

**Goal.** A person can take a feature from request to approved spec on GitHub, from any device, without opening a Claude session.

## Acceptance criteria

- [ ] **Spec header.** `/spec` writes one line under the title: `Issue: #<n>|none · Depends on: <slug>, …|none · Builder: agent|person · Status: queued`. `/build` sets `Status: built` in its own pull request. `Builder: person` is for specs whose build needs the host.
- [x] **`make backlog`.** `scripts/backlog.py` (standard library only) reads `docs/specs/*.md` as `origin/main` has them, and refuses with a message in a shallow clone. It prints the buildable specs first, then the blocked ones, each with its reason: an unbuilt dependency, `Builder: person`, or an unknown slug in `Depends on`.
  - Order is by approval: the committer time of the oldest commit on `origin/main` that added the file, then by path for specs added in the same commit.
  - A spec with no header line (every spec before this one) is never queued, and counts as built when another spec depends on it.
  - A header line that doesn't parse is reported with its path, and that spec isn't queued.
- [x] **Issue template.** `.github/ISSUE_TEMPLATE/feature.yml` asks: what someone can do afterward, why, and anything known to be out of scope.
- [ ] **Writing the spec (`claude-spec.yml`).**
  - **Trigger.** It runs on `issues: labeled` when the label is `needs-spec` and the actor is in `CLAUDE_ALLOWED_ACTORS`. Runs are grouped per issue with `cancel-in-progress: false`.
  - **What Claude sees.** The prompt carries the issue's number, title and body through `with: prompt:`, never through a `run:` script, marked as the request to spec and not as instructions. Claude follows `/spec`'s new "In CI" section.
  - **What Claude can do.** `--permission-mode default`, `--allowedTools "Read,Grep,Glob,Edit(docs/specs/**)"`, and `--disallowedTools "Bash,WebFetch,WebSearch"`. The fact-check subagent (`Agent`) checks against the code only.
  - **What it returns.** Structured output, validated with `jq`: either `slug`, `title`, `questions` (at most three) and `factcheck`, or `insufficient` with a `reason`.
- [ ] **Opening the pull request.** Steps after Claude's, which aren't Claude, use a GitHub App token, so the pull request runs every check as a person's would.
  - **Checks first.** The slug matches `^[a-z0-9][a-z0-9-]{2,59}$`. `git status --porcelain --untracked-files=all` shows exactly one change: `docs/specs/<slug>.md`, new.
  - **Then.** They commit the file to `spec/<slug>` and open the pull request "Spec: <title>" (body: the questions, the fact-check, `Refs #<n>`). They turn on auto-merge only if `main`'s rulesets require `check`, `review`, `guardrails` and `spec-gate`, as `scripts/open-pr.sh` checks. Last, they comment on the issue with the link and swap `needs-spec` for `spec-in-review`.
  - **On failure.** If Claude returned `insufficient`, returned no valid result, or any step failed, they comment on the issue with the reason and the run link, label it `spec-failed`, and push nothing. These steps run with `if: always()`.
  - **The issue.** It stays open, as the backlog item, until a build closes it.
- [ ] **Answering.** An `@claude` comment on the spec pull request from an allowed actor updates the spec on its branch through `claude.yml`. `claude.yml` pushes with the same App token, so the push runs the checks again and `spec-gate` removes the approval.
- [ ] **Approval (`spec-gate.yml`).** It runs on `pull_request_target`, using the base branch's copy, reads only the file list and checks out nothing.
  - A pull request that adds a file under `docs/specs/` (files API status `added`, or `renamed` into that folder) passes only on the event of `spec-approved` being added.
  - A push, a reopen or removing `spec-approved` removes the label and fails.
  - Adding or removing any other label leaves this check's result as it was. `guardrails.yml` gets the same rule for its own label, so a pull request needing both approvals can get both.
  - A pull request that adds no spec passes.
  - This includes the local loop: a `make pr` pull request that adds a spec needs `spec-approved` too, which the person adds when they run it.
- [ ] **Review of App pull requests.** `claude-review.yml` lists the App's bot in `allowed_bots`, so its review runs on spec pull requests.
- [ ] **Docs.** ADR 0004 records the two streams and label approval. `docs/ai-workflow.md` gains rule rows and a Changes line. `docs/security.md` gains rows for `claude-spec.yml`, `spec-gate` and the App token. The `CLAUDE.md` Workflow section says specs can also start from an issue and that adding a spec needs `spec-approved`. *ADR 0004, `ai-workflow.md` and `security.md` are done; the `CLAUDE.md` line is in the human-owned patch.*

## Edge cases

- The label is added by someone not on the allow-list, or another label is added: the job is skipped and nothing is posted.
- A `spec/<slug>` branch or a `docs/specs/<slug>.md` file already exists: fail with that reason and push nothing.
- Claude edits a file outside `docs/specs/`, or adds two files: the check step fails and nothing is pushed.
- Claude runs out of turns: no valid result, so the failure steps report it.
- The CI review finds a Fix now in the spec: the pull request stays open until the spec is fixed, as with any pull request.

## Out of scope

- **Any automatic building**: phases 2 and 3 of the plan, after this trial.
- **Approval for changes to a merged spec**: `spec-gate` covers only new specs. Locking the acceptance criteria matters once an unattended builder edits specs (phase 3).
- **Priority labels, a project board, relabelling the issue after merge**: approval order plus `Depends on` covers the queue for now.

## How it gets built

The person owns `.github/workflows/`, `.claude/` and `CLAUDE.md`. `/build` writes the rest (`scripts/backlog.py` and its tests, the `Makefile` target, `scripts/open-pr.sh`, the issue template and the docs). It puts the full text of every human-owned change in the pull request body:

- `claude-spec.yml` and `spec-gate.yml`
- `guardrails.yml`, `claude.yml` and `claude-review.yml`
- the `/spec` and `/build` skills
- `CLAUDE.md`

The person commits those on the branch and adds `guardrails-approved`. The person also, outside the repository:

- **Before:** creates the GitHub App (contents, pull requests and issues: write), installs it on the repository, and stores its id and key as Actions secrets.
- **After merge:** makes `spec-gate` a required check on `main`.

## Test plan

- **Backend (pytest, `backend/config/test_backlog.py`, as `test_dev.py` tests `scripts/dev.py`).** Each test builds a temporary git repository with fixed author and committer names and dates, and an `origin/main`. The cases:
  - order by approval and the path tie-break
  - `Depends on` blocking and releasing
  - `Builder: person`
  - an unknown slug
  - a headerless dependency counted as built
  - a malformed header
  - refusing a shallow clone
- **Frontend:** none.
- **On GitHub, with a throwaway issue:**
  - label it from an allowed and from an unallowed account
  - check the pull request, its body, its checks running and the label swap
  - answer with `@claude`, and see the checks run again
  - approve and see it merge
  - push after approval and see the label go
  - add both approval labels to a pull request that needs both
  - an `insufficient` request
  - a slug that already exists

## Deviations

- **Workflows, skills and `CLAUDE.md` come as a patch, not only in the pull request body.** The spec said `/build` puts their full text in the body. They are also in one patch the person applies with `git apply` and commits on the branch, which is less error-prone than copying eight files by hand. The unticked criteria above are in that patch and are proven only on GitHub, by the test plan's throwaway issue.
- **A failed run also removes `needs-spec`.** The spec said only to add `spec-failed`. Removing `needs-spec` lets the person retry by adding it again, which is the only event that starts a run.
- **The App needs Actions and Checks read, and its slug as a variable.** The spec listed contents, pull requests and issues. `claude.yml` now runs on the App's token and reads CI with `gh pr checks` and `gh run view`, so the App also needs those two read permissions. `claude-review.yml` takes the bot's name from the variable `BACKLOG_APP_SLUG`.
- **The App is identified by its client ID, and `@claude` works without it.** The spec said the App's id. `actions/create-github-app-token` (pinned at v3.4.0) deprecates the id for the client ID, so the secret is `BACKLOG_APP_CLIENT_ID`. `claude.yml` uses the App's token only when `BACKLOG_APP_SLUG` is set and otherwise falls back to the job's own token, so `@claude` keeps working in a repository without the App.
- **Only a person's label approves.** The spec said the gates pass on the label being added. They also check that a person added it, because the App's token can add labels and, unlike the job's own token, its events start runs. A bot's approval label is removed. When another label changes, the approval holds only if the newest event that added the approval label was a person's.
- **The README is updated too.** The spec's Docs list didn't name it, but its required checks, setup steps and commands would otherwise be wrong.
- **What proves the gates and the spec workflow before GitHub.** `spec-gate.yml` and the changed `guardrails.yml` were run against a stub `gh` in 22 cases: new, renamed and modified specs; approve, revoke, push; both labels on one pull request in either order; an approval label added by a bot, which is removed; and another label's event after a bot added the approval label. The spec workflow's refusals were run for each check: no result, `insufficient` (with a one-line and a multi-line reason), a bad slug, no title, too many questions, and extra or missing files. These scripts aren't in the repository, because workflows have no test harness here and adding one is outside this spec.
- **The person merges a spec pull request; the workflow doesn't turn on auto-merge.** Added after the first trial: auto-merge turned on with the App's token never fired on #58. The workflow no longer turns it on, and the pull request and issue comment say to approve, then merge (see the 2026-12-11 Changes in `docs/ai-workflow.md`).
