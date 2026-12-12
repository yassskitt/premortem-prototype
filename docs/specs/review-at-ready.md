# Spec: draft as you go, the full review at Ready

Issue: none · Depends on: none · Builder: person · Status: built

**Summary.** Work goes up to a draft pull request while it is being built, and the full CI review runs when the draft is marked ready. Locally, `/review` runs once. The builder fixes what it finds and commits, without sending the fixes back to the reviewer. The CI review checks them, and later CI fixes go straight back to CI. A draft gets the app's tests (`check`) on every push, instead of a red mark that means nothing. The CI review still refuses drafts. `/next` keeps fact-checking a spec again before building it.

**Goal.** A person sees work in progress on GitHub with its tests, and waits for one full independent review only when the work is ready.

## Acceptance criteria

- [ ] **One local review per branch (`.claude/skills/review/SKILL.md`).**
  - **Step 1.** Locally, `/review` runs once, after the build. A re-review runs only when the person asks for one. The sentence that makes the review after a CI review a re-review goes.
  - **Step 4.** The builder fixes each Fix now and commits. It does not send its answers back to the reviewer. A Fix now it won't fix goes to the person, with the reason.
  - **The review file.**
    - Line 1: `reviewed <commit>`, the commit the reviewer read.
    - Line 2: `fix-now-open <n>`, counting findings that neither the builder fixed nor the person ended.
    - Line 3: `settled <HEAD>`, written by the builder after it commits its fixes.
    - Each fixed finding's line says `fixed (builder)`.
- [ ] **No local re-review after a failed CI review (`.claude/skills/build/SKILL.md`, "When the CI review fails").**
  - The builder fixes each CI Fix now and commits, or gives the finding to the person with the reason.
  - It adds each CI finding's line to the review file and rewrites `settled` to the new `HEAD`.
  - Then it runs `/pr`. The next CI run, which is incremental, judges the fixes.
- [ ] **`/build` puts work on a draft.** After its first commit, `/build` tells the person that `make pr` now opens a draft pull request. Later runs of `make pr` push to it.
- [ ] **`/pr` gate (`.claude/skills/pr/SKILL.md`).**
  - **Step 1** passes when the review file's `settled` line names `HEAD` and `fix-now-open` is 0. "An older commit means `/review` runs again first" becomes: an older `settled` commit means the builder records what the new commits fixed, or the person asks for a re-review.
  - **Step 3** says that `make pr` marks the draft ready, and that marking it ready starts the full CI review.
- [x] **`make pr` with no body file opens a draft (`scripts/open-pr.sh`).** When `.git/pr/<branch>.md` doesn't exist, `make pr` pushes and stops there, without turning on auto-merge. If no pull request is open, it first opens a draft: `gh pr create --draft`, titled with the branch name, with an empty body. If one is open, it only pushes. It finds an open pull request and whether it is a draft with `gh pr list --json number,isDraft`.
- [x] **`make pr` with a body file marks a draft ready.** `make pr` pushes and edits the open pull request's title and body, as today. If the pull request is a draft, it then runs `gh pr ready`, and only after that turns on auto-merge. If no pull request is open, it opens one ready, as today.
- [ ] **`/next` (`.claude/skills/next/SKILL.md`).**
  - Step 4 (the fact-check) is unchanged.
  - Step 5 runs `/review`'s single round as above. It pushes after each commit it makes while building, so the draft shows progress. It hands over on a Fix now the builder won't fix.
  - Step 7 follows `/build`'s new "When the CI review fails", with no local re-review. Its limit of two CI fix rounds is unchanged.
- [ ] **`check` runs on drafts (`.github/workflows/ci.yml`).** The "Refuse draft pull requests" step goes. A draft runs the same scope step and `make check` as a ready pull request. `ready_for_review` stays in the triggers.
- [ ] **The CI review still refuses drafts (`.github/workflows/claude-review.yml`, unchanged).** A refused draft run records no `review-verdict`. A draft that has never been reviewed therefore gets a `full` review when it is marked ready, and an `incremental` one on each later push.
- [x] **Docs.** `docs/ai-workflow.md` gets:
  - matching rule rows for the local review, `make pr` and `check`;
  - a Changes line giving the reason (this spec).

  `docs/ai-workflow.html` matches wherever it describes the same rules. That includes its CI hand-back section, and its "all three checks" for auto-merge, which is four today. `CLAUDE.md`'s workflow line is the person's to change; the pull request says so if it needs changing.

## Edge cases

- **A wrong local fix.** No reviewer sees it before CI. The CI review closes a builder's fix only when the diff shows it, so the finding stays a Fix now and costs one CI round.
- **A builder's decline.** It goes to the person before `/pr`, as an open Fix now does today. In CI, a decline by the builder alone still counts as open.
- **`ready_for_review` with no new commits.** `check` runs again on a head that already passed on the draft, which costs about a minute.
- **A draft that was reviewed before** (a `/next` hand-over or time-limit draft, converted back from ready). Its commits already carry verdicts. Marked ready again, its review is `incremental` from the last verdict, or `skip` if the head passed, as today.
- **A ready pull request with no body file** (opened earlier by `make pr`): `make pr` pushes and leaves it ready. It does not convert it back to a draft.
- **A hand-over draft** (`needs-person`): `check` now runs on its pushes. The review still refuses it until a person marks it ready.
- **`make ci-review` on a draft:** the refused review has no comment, so `ci_review.py` refuses it as today. Nothing calls it before Ready.
- **The review file lost in a fresh clone** (a new cloud session): the next local `/review` is full, as today.

## Out of scope

- **Running only the tests a change touches in CI.** `check` is a required gate and takes about 70 s, installs included. Choosing tests by the diff risks passing broken code to save part of a minute.
- **Skipping `check` on `ready_for_review` when the head already passed on the draft.** It saves a minute per pull request and would need another trust check like the one after a merge.
- **Dropping the local review altogether.** The local review is the cheap early catch. Without it, every finding costs a CI round, and `/next` hands over after two.
- **Raising `/next`'s limit of two CI fix rounds.** Revisit if builds hand over on the third round more often.
- **Skipping `/next`'s fact-check.** Turned down in `fewer-repeat-checks.md`, and again on this branch.

## How it gets built

`.github/workflows/ci.yml` is human-owned, and a hook blocks Claude from editing it, so its change comes as a patch for the person to apply. Claude writes the skill changes, `scripts/open-pr.sh`, its test and the docs on the branch. The pull request needs `guardrails-approved`. The CI review reads `main`'s skills, so the new rules apply to pull requests after this one merges.

## Test plan

- **Backend (pytest, `backend/config/`):** `test_open_pr.py` follows `test_stop_check.py`. It copies `scripts/open-pr.sh` into `<tmp>/repo/scripts/`, because the script `cd`s to its own repository. The repository is a `Repo` from `test_backlog.py` with a bare remote, so `git push` is real. A fake `gh` on `PATH` records its calls and answers `pr list` (with `isDraft`), `pr create`, `pr edit`, `pr ready`, `pr merge`, and `api` for branch protection and rulesets. Cases:
  - no body file and no pull request → `pr create --draft`, and no `pr merge`;
  - no body file and a draft open → push only;
  - a body file and a draft open → `pr edit`, `pr ready`, then `pr merge --auto`, in that order;
  - a body file and a ready pull request → `pr edit` and `pr merge --auto`, as today, with no `pr ready`;
  - a body file and no pull request → `pr create` without `--draft`, as today.
- **Frontend:** none.
- **Outside `make check`:**
  - **`ci.yml`:** the person runs actionlint on it. It isn't installed in the container.
  - **The skills:** the changes are prose, so the first pull request after merge is the live trial:
    - a draft push shows a green `check` and a refused review;
    - marking the draft ready shows a `full` review comment;
    - a later push shows an `incremental` one.

## Deviations

- **Branch.** Built on the session's branch, `fix/next-no-refactcheck`, which also holds the revert of `/next` skipping its fact-check. It isn't on a branch named after the slug, because a cloud session can push only to its own branch.
- **Unticked: the four skill criteria** (one local review, no local re-review after a failed CI review, `/build` putting work on a draft, the `/pr` gate) **and `/next`.** They are prose that a model follows, so no test in `make check` can prove them. The live trial in the test plan proves them.
- **Unticked: `check` runs on drafts.** `.github/workflows/ci.yml` is delivered as a patch in the pull request, because the edit hook blocks Claude from changing it. Proven by the person applying it, actionlint, and a draft push showing a green `check`.
- **Unticked: the CI review still refuses drafts.** Nothing changes in `claude-review.yml`. The claim rests on its `verdict` job running only when the gate read a number, and `review_mode` returning `full` with no trusted verdict. The live trial proves it.
- **No `ai-workflow.html` and no Changes line.** `main` deleted the HTML page and `ai-workflow.md`'s Changes section while this was built (`reference-docs.md`; git history keeps the change log). The rule rows in `ai-workflow.md` carry this change, and the commit messages carry its reason.
- **`README.md` and the `Makefile` comment** also describe `make pr`, so they say the same as `docs/ai-workflow.md`. The docs criterion named only the two workflow docs.
