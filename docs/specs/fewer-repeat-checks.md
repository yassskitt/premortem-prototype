# Spec: stop re-running checks on code that hasn't changed

Issue: none · Depends on: none · Builder: person · Status: built

**Summary.** Several checks run again on code they have already passed. The CI review re-reads the whole pull request on every push, and again when a draft is marked ready with no new commits. A pull request that only changes docs installs and tests the whole app. `make check` runs several times locally on the same files. CI runs again on `main` after a merge that changed nothing. After this change each of these runs only on what changed since it last passed. Nothing that gates a merge today is weakened: the first CI review of a pull request, the label removal on a new push, and `check` on every code pull request all stay.

**Goal.** A person waits for, and pays for, a check only when the code it covers has changed since that check last passed.

## Acceptance criteria

- [x] **Where the CI review stands (`scripts/review_scope.py`).** Standard library only, Python 3.9, `gh api` REST only, like `scripts/ci_review.py`. Given a repository, a pull request number, its head SHA and the base SHA, it prints `mode=<full|incremental|skip>`, `base=<sha or empty>` and `docs_only=<true|false>` as `GITHUB_OUTPUT` lines.
  - **Reads:**
    - the pull request's commits, `pulls/<n>/commits?per_page=100` across every page;
    - for each commit, newest first, `commits/<sha>/statuses`, keeping only statuses with context `review-verdict`;
    - the pull request's files, `pulls/<n>/files?per_page=100` across every page.
  - **A verdict is trusted** only when all of these hold. Anyone who can push a workflow can write a status, so a status alone proves nothing.
    - Its `target_url` names a run in this repository: `actions/runs/<id>`.
    - That run's `path` is `.github/workflows/claude-review.yml`.
    - The run's `head_sha` is the commit the status is on.
    - Its `conclusion` matches the status: `success` with `success`, `failure` with `failure`.
    - The blob of `.github/workflows/claude-review.yml` at that commit (`contents/…?ref=<sha>`) equals the blob at the base SHA.
  - **Modes:**
    - `skip`: the head commit has a trusted `success`.
    - `full`, when any of these hold:
      - the head has a trusted `failure`;
      - no earlier commit has a trusted verdict;
      - the pull request has 250 commits or more (the endpoint's limit);
      - any call fails.
    - `incremental`, with `base` set to the newest earlier commit in the list that has a trusted verdict, in every other case.
  - **`docs_only`** is `true` only when both hold:
    - every file, and every `previous_filename` of a renamed file, is under `docs/` but not under `docs/design/` (`frontend/src/tokens.test.ts` imports from there);
    - the files list ran to fewer than 3000 entries (the endpoint's limit).
- [ ] **CI review only on what changed (`claude-review.yml`).** *Unticked: a workflow runs only on GitHub. It passes actionlint, and its two shell steps passed against a stub `gh`: incremental with a diff, incremental whose diff fails (→ full), skip, full, the script missing (→ full) and the script crashing (→ full). The live trial proves the rest.* A step before Claude's runs `review_scope.py` from the base-branch checkout.
  - When the script is missing from the base branch (the pull request that delivers it), the step outputs `mode=full` and `docs_only=false`.
  - `skip`: the job passes with no Claude run and no new comment. This covers `ready_for_review` and `reopened` on a commit already cleared.
  - `incremental`: the workflow saves `compare/<base>...<head>` as a diff (`Accept: application/vnd.github.diff`) to `.review/incremental.diff` in the workspace. If fetching it fails, the run is `full`. Otherwise the prompt names the file and `base`, and asks for a re-review of that diff and of the Fix now findings the newest earlier review comment left open.
  - `full`: as today.
  - `docs_only=true`: `--max-turns 15` instead of 30, and the prompt says to judge by the docs bar in `bar-matches-stage`.
  - **Recording the verdict.** A separate job, `verdict`, runs after `review` whenever the gate read a number, which `review` passes on as an output. It writes a commit status on the head SHA:
    - context `review-verdict`;
    - state `success` for 0 Fix now and `failure` otherwise;
    - description `fix_now=<n>`;
    - `target_url` the run.

    Only `verdict` holds `statuses: write`, so the token the Claude action gets never does. No status is written when the review returned no result.
- [ ] **The reviewer's instructions (`.claude/skills/review/SKILL.md`, "In CI").** *Unticked: the CI reviewer reads it only on GitHub; the live trial proves it.* A CI re-review follows the local re-review rules in Step 1, scoped to `.review/incremental.diff`. It still reads the ledger and the pull request's Review section from the full `gh pr diff` and the body. Findings that earlier CI review comments ended stay ended. A Fix now left open by the newest earlier comment is closed only if the code now shows the fix.
- [x] **A passing CI review with nothing to fix (`scripts/ci_review.py`).** When the newest `review` run concluded `success` and posted no comment during the run (a `skip`), it prints `the review of <sha> passed with nothing to fix` and exits 0. It writes no file. Every other refusal stays as it is.
- [ ] **No app tests for a docs-only pull request (`ci.yml`).** *Unticked: a workflow runs only on GitHub. It passes actionlint, and the step passed six cases against a stub `gh`: docs only, docs and code, `docs/design/`, a rename out of code, no files, and a failed call.*
  - For a `pull_request` event, the first step lists the files with `gh api --paginate repos/<repo>/pulls/<n>/files`, including renamed files' old names.
  - When all of them are under `docs/` and none is under `docs/design/`, and there are fewer than 3000, it says so in the log. The install, `make check` and frontend build steps are then skipped.
  - The `check` job still reports success under the same name, so branch protection is unchanged. The job gains `pull-requests: read`.
  - The logic stays inline in the workflow, which `guardrails.yml` protects, because the workflow runs the pull request's own copy of `scripts/`.
- [ ] **No second CI run after a merge that changed nothing (`ci.yml`, push to `main`).** *Unticked: as above. The step passed six cases against a stub `gh`: the same tree that passed, a different tree, a failed `check`, no pull request, a pull request merged as another commit, and a failed call.* It skips the same steps when all of these hold:
  - `commits/<sha>/pulls` returns a merged pull request whose `merge_commit_sha` is the pushed commit;
  - that pull request's head commit has the same tree as the pushed commit (`git/commits/<sha>` `.tree.sha`);
  - the head's newest `check` run (`commits/<head>/check-runs?check_name=check`) concluded `success`.

  Any failed call, or any rule that doesn't hold, means the full run. The job gains `checks: read`.
- [x] **`make check` once per set of files (Stop hook).**
  - **Skip.** `.claude/hooks/stop_check.sh` works out the tree of the working copy before running anything: untracked files included, ignored files excluded, using a temporary index (`GIT_INDEX_FILE`, `read-tree HEAD`, `add -A`, `write-tree`). If that tree matches the stamp at `git rev-parse --git-path check-pass` (which also works in a worktree), it exits 0 without running `make check`.
  - **Stamp.** After a passing run it writes that tree to the stamp. A failure leaves the stamp as it was.
  - **Unchanged.** The clean-tree skip and the missing-dependencies message stay as they are.
- [x] **`make check-once`.** A new Makefile target runs `.claude/hooks/check_once.sh`. That script holds the stamp logic, which the Stop hook also uses, so that it sits where the PreToolUse hook protects it. `/build` step 6 and `/pr` step 1 use `make check-once` instead of `make check`. `make check` itself is unchanged. `.claude/settings.json` allows `Bash(make check-once)`.
- [x] **Docs.**
  - `docs/ai-workflow.md`: the rule rows for the CI review, `check` and the Stop hook say when each now skips, and a Changes line gives the reason (this spec).
  - `docs/security.md`: rows for the `review-verdict` status, the checks that make one trusted, and the `verdict` job's `statuses: write`.
  - `docs/ai-workflow.html`: matches wherever it describes the same rules.

## Edge cases

- **Force-push.** The earlier commits that had verdicts are no longer in the pull request's commit list, so the review falls back to `full`.
- **`main` merged into the branch.** The compare diff includes `main`'s changes. They get reviewed again, which is safe, only slower.
- **A forged verdict.** A pull request can add a workflow that writes a `review-verdict` status, or change `claude-review.yml` itself. The status is trusted only when its run came from `claude-review.yml` on the same commit, finished the same way, and used the base branch's copy of the workflow. A forged status fails at least one of these, so the review falls back to measuring from the last genuine verdict, or to `full`.
- **A cancelled or failed review run** (concurrency, timeout, no result): no status is written. The next run measures from the last trusted verdict.
- **A draft marked ready after a hand-over, with no new commits.** The head has a `failure`, so the review runs `full`, as today.
- **Stamp file written by hand.** A shell command can write the stamp, just as it can get past `guard_paths.py`. The `check` job in CI still gates the merge.
- **Dependencies changed outside tracked files** (a different `node_modules`): the stamp doesn't see this. CI is the backstop.
- **A docs-only pull request that adds a spec** still gets the CI review (narrowed) and `spec-gate`. Only the app install and tests are skipped.

## Out of scope

- **`/next` skipping its re-fact-check when no code changed.**
  - No commit marks when a spec was last fact-checked: a squash merge hides the spec branch's base, so code merged between the fact-check and the spec's merge would never be checked.
  - Skipping on "nothing outside `docs/` changed since merge" also misses docs the spec names.
  - It saves one subagent per build, and the risk is building to a stale spec.
- **Skipping the first CI review because the local review passed.** That review is the independent one, run with `main`'s skills and settings.
- **Keeping `spec-approved` or `guardrails-approved` after a push.** The approval has to cover the code as it is now.
- **Skipping `guardrails.yml` and `spec-gate.yml` on unrelated label events.** Each run is a few API calls, and they deliberately have no concurrency group.
- **Caching across Python or Node versions in the stamp.** The extra complexity buys little, since CI checks the real versions.

## How it gets built

`ci.yml`, `claude-review.yml`, `.claude/settings.json`, `.claude/hooks/` and `.claude/skills/` are human-owned. Claude writes `scripts/review_scope.py`, the `ci_review.py` change, their tests, the Makefile target and the docs on a branch, and delivers the rest as a patch for the person to apply. The pull request needs `guardrails-approved`. On that pull request the review runs `full`, because the script isn't on `main` yet. The skill changes take effect after merge, because the review runs `main`'s skills.

## Test plan

- **Backend (pytest, `backend/config/`):**
  - `test_review_scope.py` runs `review_scope.py` against a fake `gh`, as `test_ci_review.py` does.
    - Modes:
      - no verdicts → `full`;
      - a trusted `success` on the head → `skip`;
      - a trusted `failure` on the head → `full`;
      - a trusted verdict two commits back → `incremental` with that base;
      - 250 commits → `full`;
      - a failed call → `full`.
    - Untrusted statuses, each ignored:
      - a run from another workflow path;
      - a run whose `head_sha` differs;
      - a conclusion that disagrees with the status;
      - a workflow blob that differs from the base's;
      - a `target_url` that isn't a run.
    - `docs_only`: true, false, under `docs/design/`, a rename out of `docs/`, and a second page of files.
  - `test_ci_review.py` adds a `success` run with no comment → the "nothing to fix" message, exit 0, no file.
  - `test_stop_check.py` runs `.claude/hooks/stop_check.sh` in a temporary repository with a fake `make` on `PATH` that records its calls. Cases:
    - a second run on the same tree skips `make`;
    - an edited, new or deleted file re-runs it;
    - a failing run writes no stamp;
    - a clean tree skips as before;
    - a worktree uses its own stamp path.
- **Frontend:** none.
- **Outside `make check`:**
  - The `ci.yml` steps against a stub `gh`: docs-only true and false, `docs/design/`, and a merged push with the same tree and a different tree.
  - A live trial on the first pull requests after merge:
    - a push of one fix shows an incremental review comment;
    - marking a cleared draft ready shows a skip;
    - a docs-only pull request's `check` finishes in seconds.

## Deviations

- **Branch.** Built on the session's branch, `claude/busy-planck-u96kj6`, not one named after the slug: a cloud session can push only to its own branch.
- **What the patch carries.** The spec puts the Makefile target and the hook tests with Claude's commits. They are in the patch instead, with the hooks they run: without `check_once.sh`, `make check-once` would fail and `test_stop_check.py` would fail `make check`. `scripts/review_scope.py`, the `ci_review.py` change, their tests and the docs are committed on the branch.
- **A head that moved.** When the pull request's newest commit isn't the head the event named (a push landed in between), `review_scope.py` returns `full`. The spec didn't cover that case.
- **No files is not docs-only.** A pull request with no changed files gets `docs_only=false` in `review_scope.py` and `ci.yml`, so nothing is skipped on an empty list.
- **A verdict is tied to its pull request.** Beyond the spec's trust checks, `review_scope.py` trusts a verdict only when its run's `event` is `pull_request` and its `pull_requests` name this pull request, every one of them into this base (`--base-ref`). `claude-review.yml` also runs only for pull requests into `main` (`branches: [main]`). Without these, a genuine review of a second pull request on the same head commit, into a branch that already holds other code, would let the pull request into `main` skip its review.
- **Read permissions on the review job.** `review` gains `actions: read` and `statuses: read`, which `review_scope.py` needs to read the runs and statuses it checks. The spec named only the `verdict` job's `statuses: write`. The job already had `pull-requests: write`, so it doesn't gain `pull-requests: read`.
- **Only specs get the shorter review.** `review_scope.py` sets `docs_only=true` only when every file, and every `previous_filename`, is under `docs/specs/`, not under all of `docs/` except `docs/design/`. The review gate on merge puts a human pass on every spec, and nothing runs against one. ADRs, the product docs and the rest of `docs/` get the full review. In `review_scope.py` the field is `specs_only`; the output key stays `docs_only` because `claude-review.yml` reads it. `ci.yml` is unchanged and still skips the app tests for any docs that no test reads, so the two decisions differ on purpose: skipping tests is safe for those docs, a shorter review is not.
