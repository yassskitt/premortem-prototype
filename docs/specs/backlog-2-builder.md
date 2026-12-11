# Spec: backlog phase 2, the builder you start

Issue: none · Depends on: backlog-1-spec-stream · Builder: person · Status: built

**Summary.** A person starts a Claude Code cloud session and types `/next`. Claude takes the first buildable spec from `make backlog`, or one the person names. It checks the spec still holds, builds and reviews it as `/build` and `/review` do today, and opens the pull request with auto-merge on. It then stays with the pull request through up to two rounds of CI review fixes. Where it can't finish, it leaves a draft pull request labelled `needs-person` and says why. Each feature issue's label follows its request from spec to merge, and a workflow keeps the labels right even if the session has ended. See the [plan](../product/backlog-workflow-plan.md), phase 2.

**Goal.** A person can turn the next approved spec into a merged pull request by starting one session and watching it, with no host commands.

## Acceptance criteria

- [x] **The queue, for a program.** `scripts/backlog.py --json` prints one JSON object with three lists:
  - `buildable`: `slug`, `path`, `issue` (a number or null) and `approved_at` (epoch seconds);
  - `blocked`: `slug` and `reasons`;
  - `malformed`: `path`.

  Headerless specs are left out, as in the text output. The order and rules are those of the text output, which stays the default.
- [x] **Reading the CI review with REST only (`scripts/ci_review.py`).** It replaces `scripts/fetch-ci-review.sh`: `make ci-review` runs it on the host, and `/next` runs it in a cloud session. It uses the standard library only and runs on Python 3.9, as `backlog.py` does. It calls only `gh api` REST endpoints:
  - the open pull request: `pulls?head=<owner>:<branch>&state=open`, taking the owner from the `origin` URL;
  - its head commit, compared with `HEAD`;
  - the newest `review` check run on that commit: `commits/<sha>/check-runs?check_name=review` (the default `filter=latest`);
  - the newest comment by `github-actions[bot]` created between that run's `started_at` and `completed_at`, read with `issues/<n>/comments?per_page=100` across every page.

  **Status mapping.** A check run's `status` other than `completed` counts as still running. A `conclusion` of `success` or `failure` is the verdict, written as today's `check SUCCESS` or `check FAILURE`. Any other conclusion means the review ended without a verdict.

  It writes `.git/pr/<branch>-ci-review.md` in today's format. It refuses with today's messages when:
  - `gh` is missing;
  - the branch is `main`;
  - there is no pull request;
  - the pull request's head differs from `HEAD`;
  - there is no review yet;
  - the review is still running;
  - the review ended without a verdict;
  - no comment was made during the run.
- [ ] **`/next` (`.claude/skills/next/SKILL.md`).** *Unticked: a skill's steps run only in a cloud session, so the trial proves this.* It handles one spec per session. Where this list says to, it overrides `/build`, `/review` and `/pr` as written; it does not change those skills.
  1. **Refuse.** It stops, naming the reason, in two cases:
     - an open pull request labelled `agent-build` exists (one build at a time);
     - the session's branch has commits that aren't on `origin/main`.
  2. **Pick.** If the clone is shallow, it unshallows it. Then it fetches `origin main` and takes the first entry in `backlog.py --json`'s `buildable` list, or the slug the person names if that spec is buildable. Otherwise it stops with the reason.
  3. **Mark.** If the spec's header names an issue, it labels the issue `building` and removes `queued` or `spec-in-review`, whichever is present.
  4. **Check the spec still holds.** It runs `/spec`'s step-4 fact-check against today's code.
     - Drift that leaves every acceptance criterion buildable is adapted to and recorded under Deviations.
     - Otherwise it hands over (see **Hand-over**).
  5. **Build and review.** `/build` and `/review` as written, except that the work goes on the session's branch, not a branch named after the slug. Commits carry the session's `Co-Authored-By` trailer.
  6. **Open.** It pushes and opens the pull request with `gh api` REST, plus the session's `ccr` routes where REST has no endpoint.
     - **Pull request:** `POST pulls`, with the title from line 1 of `/pr`'s file and the body from line 3. The body says `Closes #<n>` when the spec names an issue and every acceptance criterion is ticked, and `Refs #<n>` otherwise.
     - **Labels:** a separate `POST issues/<n>/labels` adds `agent-build`.
     - **Unticked criteria:** if any criterion is unticked, it labels the issue `needs-hand-check` with a comment listing them.
     - **Auto-merge:** `PUT pulls/<n>/ccr/auto_merge` with squash, only when `main` requires all four checks (rulesets or classic protection), as `scripts/open-pr.sh` checks.
     - **Watching:** it subscribes the session to the pull request's activity.
  7. **CI review.** When `review` fails with a verdict:
     - it reads the review with `scripts/ci_review.py` and fixes it as `/build`'s "When the CI review fails" says;
     - then it pushes and updates the body with `PATCH pulls/<n>`, in place of `make ci-review` and `make pr`.

     It does this for at most two rounds.
  8. **Finish.** When the pull request merges while the session is still running, it says so. The labels don't depend on this step.
- [ ] **Hand-over.** *Unticked: proven only when the trial or a later build hands over.* In each of these cases `/next` stops and leaves an open draft pull request labelled `agent-build` and `needs-person`. With no build commits yet, it commits only the reason under the spec's Deviations. It labels the issue (if any) `needs-person` and comments with the reason on both the pull request and the issue. So an unfinished build is always visible, and it blocks the next `/next` until a person closes or finishes it. The cases:
  - a stale spec;
  - a cut or a change to an acceptance criterion;
  - a change to a human-owned path;
  - Fix now findings still open after `/review`'s one round;
  - a third failed CI review;
  - a required check failing with no CI review verdict to act on, including a red `check` or `guardrails`.
- [ ] **Issue labels at merge (`backlog-labels.yml`).** *Unticked: a workflow runs only on GitHub. Its script passed 13 cases against a stub `gh` (added, built, a label already gone, `Issue: none`, headerless, malformed, several specs, a rename, a removed file); the first spec to merge after it lands proves it live.* On `pull_request_target` `closed` with `merged` true, it lists the pull request's files with `pulls/<n>/files`. For each file under `docs/specs/` that was added (the same rule as `spec-gate.yml`) or modified, it reads the header line at `merge_commit_sha` through the contents API, with the header pattern repeated in the workflow. Where the header names an issue:
  - an added spec moves the issue from `spec-in-review` to `queued`;
  - a header with `Status: built` removes `building` and `needs-person`.

  Removing a label that isn't there is not an error. It checks out nothing and uses the job's own token with `issues: write`, `pull-requests: read` and `contents: read`.
- [x] **Docs.**
  - ADR 0005: builds run in a person-started cloud session that acts as the person on GitHub, credited by commit trailers, not in Actions.
  - `CLAUDE.md`: the "happen on the host" line notes the cloud-session exception for `/next`.
  - README: `/next`, and the labels `queued`, `building` and `agent-build`.
  - `docs/ai-workflow.md` and `docs/ai-workflow.html`: rule rows, `make ci-review` on REST, a Changes line, and the note that every `git push` in the session still asks the watching person.
  - `docs/security.md`: rows for the builder and `backlog-labels.yml`.
  - The plan: a stale spec hands over instead of opening a revision pull request.

## Edge cases

- **Nothing buildable:** `/next` prints `make backlog`'s blocked reasons and stops.
- **A named spec that is blocked, built or unknown:** it stops with the reason.
- **A spec with `Issue: none`:** no issue labels change. The pull request body links the spec only.
- **The session ends before it opens a pull request:** the unpushed work is lost and the issue keeps `building`. The person removes the label and runs `/next` again.
- **The session ends after it opens one:** auto-merge and `backlog-labels.yml` finish the job.
- **A spec pull request that adds several specs:** each one's issue is moved.
- **The trial's issues #57, #59 and #62:** they carry `spec-in-review` because their specs merged before `backlog-labels.yml` existed. Step 3 handles that.

## Out of scope

- **Header lines for the older unbuilt specs:** after this trial, as agreed.
- **Scheduled runs, a daily limit, the Backlog status issue, locking an approved spec's criteria:** phase 3.
- **`make pr` on the REST API:** the host has full `gh`. Only reading the CI review needs to work in both places.
- **Several builds in one session:** squash merges would leave the session's branch behind `main`, and resetting it would need a force push, which the settings deny. One session per spec.

## How it gets built

`.claude/skills/next/`, `backlog-labels.yml` and `CLAUDE.md` come as a patch for the person to commit, with `guardrails-approved`, as in phase 1. The person also creates the labels `queued`, `building` and `agent-build`.

## Test plan

- **Backend (pytest, `backend/config/`):**
  - `test_backlog.py` gains `--json`: its shape and order, the blocked reasons, `issue` as a number or null, and headerless specs left out.
  - `test_ci_review.py` runs `ci_review.py` with `gh` replaced by a fake that answers each endpoint. It covers:
    - each refusal and the status mapping;
    - the newest comment inside the window, including one on a second page;
    - comments from another author, or from outside the window, ignored.
- **Frontend:** none.
- **Outside `make check`:**
  - `backlog-labels.yml` against a stub `gh`, as phase 1's gates were: an added spec, a built spec, a missing label, and `Issue: none`.
  - The trial: three sessions run `/next` to build `console-room-icons`, `surface-tab-titles` and then `console-tab-title-timer`, and each issue's labels follow.

## Deviations

- **Branch.** Built on the session's branch, `claude/amazing-volta-i7uxbq`, not one named after the slug: a cloud session can push only to its own branch. This is the same rule `/next` follows.
- **An added spec that is already built.** The spec says an added spec moves its issue to `queued`. A spec built in the same pull request that adds it (the local loop's `/spec` then `/build`) is not queued, so `backlog-labels.yml` moves an added spec to `queued` only when its header says `Status: queued`, and treats `Status: built` as built whether added or modified.
- **`docs/ai-workflow.html`'s "three required checks"** became four, with `spec-gate`, while its "Where things run" list was being changed: phase 1 left it wrong.
- **README setup** lists `needs-person` and `needs-hand-check` with the new labels: they existed on GitHub but not in the setup list, and `/next` uses both.
