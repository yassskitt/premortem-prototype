# Spec: backlog phase 2, the builder you start

Issue: none · Depends on: backlog-1-spec-stream · Builder: person · Status: queued

**Summary.** In a Claude Code cloud session, a person types `/next`. Claude takes the first buildable spec from `make backlog`, or one the person names. It checks the spec still holds, builds and reviews it as `/build` and `/review` do today, and opens the pull request with auto-merge on. It then stays with the pull request through up to two rounds of CI review fixes. Where it can't finish, it labels the work `needs-person` and says why. Each feature issue's label now follows its request from spec to merge. See the [plan](../product/backlog-workflow-plan.md), phase 2.

**Goal.** A person can turn the next approved spec into a merged pull request by starting one session and watching it, with no host commands.

## Acceptance criteria

- [ ] **The queue, for a program.** `scripts/backlog.py --json` prints one JSON object with three lists:
  - `buildable`: `slug`, `path`, `issue` (a number or null) and `approved_at`;
  - `blocked`: `slug` and `reasons`;
  - `malformed`: `path`.

  The order and rules are those of the text output, which stays the default.
- [ ] **Reading the CI review with REST only (`scripts/ci_review.py`).** It replaces `scripts/fetch-ci-review.sh`: `make ci-review` runs it on the host, and `/next` runs it in a cloud session.
  - It calls only `gh api` REST endpoints:
    - the open pull request for the current branch: `pulls?head=<owner>:<branch>&state=open`;
    - its head commit, compared with `HEAD`;
    - the newest `review` check run on that commit: `commits/<sha>/check-runs?check_name=review`;
    - the newest comment by `github-actions[bot]` created between that run's start and end: `issues/<n>/comments`.
  - It writes `.git/pr/<branch>-ci-review.md` in today's format.
  - It refuses with today's messages: no pull request, the head differs from `HEAD`, no review yet, the review still running, a review with no verdict, and no comment during the run.
  - It uses the standard library only.
- [ ] **`/next` (`.claude/skills/next/SKILL.md`).**
  1. **Refuse.** With an open pull request labelled `agent-build`, it names that pull request and stops: one build at a time.
  2. **Pick.** The first entry in `backlog.py --json`'s `buildable` list, or the slug the person names if that spec is buildable. Otherwise it stops with the reason.
  3. **Mark.** If the spec's header names an issue, it labels the issue `building` and removes `queued`.
  4. **Check the spec still holds.** It runs `/spec`'s step-4 fact-check against today's code.
     - Drift that leaves every acceptance criterion buildable is adapted to and recorded under Deviations.
     - Otherwise it stops and hands over (see **Hand-over**).
  5. **Build and review.** `/build` and `/review` as written, on the branch the session works on. Commits carry the session's `Co-Authored-By` trailer.
  6. **Open.** It opens the pull request with `gh api` REST only.
     - **Body:** the body `/pr` writes, with the `agent-build` label. It says `Closes #<n>` when the spec names an issue and every acceptance criterion is ticked, and `Refs #<n>` otherwise.
     - **Auto-merge:** it turns this on only when `main`'s rulesets require all four checks, as `scripts/open-pr.sh` checks.
     - **Watching:** it subscribes the session to the pull request's activity.
  7. **CI review.** When `review` fails, it reads the review with `scripts/ci_review.py` and follows `/build`'s "When the CI review fails", then updates the pull request. It does this for at most two rounds.
  8. **Finish.** When the pull request merges, it says so. If any criterion was left unticked, it labels the issue `needs-hand-check` with a comment listing them.
- [ ] **Hand-over.** In each of these cases `/next` stops, labels the pull request (if open) and the issue (if any) `needs-person`, and comments with the reason and where the work is:
  - a stale spec;
  - a cut or a change to an acceptance criterion;
  - a change to a human-owned path;
  - Fix now findings still open after `/review`'s one round;
  - a third failed CI review.
- [ ] **Issue labels after a spec merges (`spec-queued.yml`).** On `pull_request_target` `closed`, for a merged pull request that adds a file under `docs/specs/`:
  - it reads that file's header line at the merge commit through the contents API;
  - if the header names an issue, it moves that issue from `spec-in-review` to `queued`.

  It checks out nothing and uses the job's own token, with `issues: write` and `contents: read`.
- [ ] **Docs.**
  - ADR 0005: builds run in a person-started cloud session that acts as the person on GitHub, credited by commit trailers, and not in Actions.
  - `CLAUDE.md`: the "happen on the host" line notes the cloud-session exception for `/next`.
  - README: `/next`, and the labels `queued`, `building` and `agent-build`.
  - `docs/ai-workflow.md`: rule rows and a Changes line.
  - `docs/security.md`: rows for the builder and `spec-queued.yml`.

## Edge cases

- **Nothing buildable:** `/next` prints `make backlog`'s blocked reasons and stops.
- **A named spec that is blocked, built or unknown:** it stops with the reason.
- **A spec with `Issue: none`:** no issue labels change. The pull request body links the spec only.
- **The session ends mid-build:** the `agent-build` pull request (if opened) or the pushed branch stays. The next `/next` refuses until a person closes or finishes it.
- **A spec pull request that adds several specs:** each one's issue is moved.

## Out of scope

- **Header lines for the older unbuilt specs:** after this trial, as agreed.
- **Scheduled runs, a daily limit, the Backlog status issue, locking an approved spec's criteria:** phase 3.
- **`make pr` on the REST API:** the host has full `gh`. Only reading the CI review needs to work in both places.

## How it gets built

`.claude/skills/next/`, `spec-queued.yml` and `CLAUDE.md` come as a patch for the person to commit, with `guardrails-approved`, as in phase 1. The person also creates the labels `queued`, `building` and `agent-build`.

## Test plan

- **Backend (pytest, `backend/config/`):**
  - `test_backlog.py` gains `--json`: its shape and order, the blocked reasons, `issue` as a number or null.
  - `test_ci_review.py` runs `ci_review.py` with `gh` replaced by a fake that answers each endpoint. It covers each refusal; the newest run and the newest comment inside its window; and a comment from another author or outside the window ignored.
- **Frontend:** none.
- **Outside `make check`:**
  - `spec-queued.yml` against a stub `gh`, as phase 1's gates were.
  - The trial: `/next` builds `console-room-icons`, `surface-tab-titles` and then `console-tab-title-timer`, and each issue's labels follow.

## Deviations

- (none yet)
