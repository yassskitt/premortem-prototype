# Spec: backlog phase 3, the builder on a schedule

Issue: none · Depends on: backlog-2-builder · Builder: agent · Status: queued

**Summary.** A scheduled task starts a fresh Claude Code cloud session three times each weekday, and each session runs `/next`. The repository's `/next` stays the whole of what a run does.
- **One build at a time.** A run claims its spec at once with a draft pull request labelled `agent-build`, so a later firing refuses while that build is open. The schedule is therefore the daily cap.
- **A time limit.** A firing that finds a build open for more than four hours hands it over.
- **Locked criteria.** `spec-gate` stops any pull request that changes an approved spec's acceptance criteria unless a person approves it.
- **The Backlog issue.** A pinned issue shows what's built, in progress and blocked after every run.

Hand-overs reach the person through GitHub only. See the [plan](../product/backlog-workflow-plan.md), phase 3.

**Goal.** Approved specs get built and merged with no one starting or watching a session, and the person can see the state of the queue, and every hand-over, on GitHub.

## Assumptions

- Building this waits for phase 2's trial (three specs merged by `/next`), as the plan says.
- Pushing: the `ask` rule on `git push` in `.claude/settings.json` stays. The scheduled task's sessions run in Auto mode, which pushed without a prompt in a person-started `/next` session. The first scheduled run proves this; a run that stalls at a push is a failed trial, not a reason to change the rule.
- The schedule fires at three times each weekday, outside 06:00–09:00 Pacific. Nothing else caps the number of builds a day.
- The scheduled task sends no notifications. The person learns of a hand-over from the `needs-person` label, the comments and the Backlog issue.
- The plan's hand-over at "the turn and time limits" becomes a time limit only, because a skill can't count its own turns.
- The next firing enforces the time limit. A session can't interrupt its own turn, and it can't act at all once it has died.
- A note on why a criterion stays unticked moves from the criterion's line to **Deviations**. Otherwise the criteria lock would count the note as a change to the criterion.
- Claiming early costs one extra CI review per build: a draft opened with only the header change starts `review`.

## Acceptance criteria

- [ ] **Locking approved criteria (`spec-gate.yml`).**
  - **When the label is needed:** a pull request needs `spec-approved` when a spec that exists at the merge base changes its acceptance criteria. The merge base is `merge_base_commit` from `GET compare/<base>...<head>`.
  - **The criteria:** the text from the `## Acceptance criteria` line to the next `## ` heading.
  - **Allowed without the label:** ticking a box (`- [ ]` to `- [x]`, either case).
  - **A change:** any other difference, a removed spec, or a spec renamed out of `docs/specs/`. A rename inside the folder compares the old path with the new one.
  - **Reading the files:** the contents API, at the merge base and the head SHA. The job gains `contents: read` and still checks out and runs nothing from the pull request.
  - **Approval:** the same rules as an added spec: a person's label, removed on push.
  - **The step's output:** the deny message names each spec and whether it was added or had its criteria changed.
  - **Behaviour that stays:** an added spec still needs the label. A pull request that only ticks boxes, edits other sections or changes the header line passes with no label.
- [ ] **The Backlog issue (`scripts/backlog_status.py`).** It uses the standard library only, runs on Python 3.9, and imports `backlog.py`'s spec reading. Like `backlog.py`, it reads `origin/main` and needs a full clone.
  - **Finding the issue:** the one open issue (not a pull request) labelled `backlog-status`. With none or several, it exits non-zero and names the problem.
  - **The body it writes**, with `PATCH issues/<n>` through `gh api`:
    - **Built:** the specs whose header says `Status: built`.
    - **In progress:** each open pull request labelled `agent-build`, with its link and age, marked *needs a person* when it is also labelled `needs-person`.
    - **Buildable:** in `backlog.py` order, leaving out any spec that an in-progress pull request changes.
    - **Blocked:** each with its reasons.
    - **Malformed:** the paths.
    - **Updated:** a final line with the UTC time, read through one function that tests can replace.
  - **A failed update:** an API failure exits non-zero, and the body is left as it was.
- [ ] **`/next` (`.claude/skills/next/SKILL.md`).**
  1. **Before anything else** it unshallows and fetches `origin main`, so every exit can update the Backlog issue.
  2. **Refuse, with a time limit.** At step 1, if the open `agent-build` pull request isn't labelled `needs-person` and was opened more than four hours ago, it hands that pull request over (as **Hand-over** does) with the reason "time limit". It then refuses as before.
  3. **Claim before building.** The **Mark** step also commits the spec's `Status: built` header change, pushes, and opens the pull request as a draft labelled `agent-build`. The pull request opened in step 6 becomes that draft's update: a new body, then `ccr/ready_for_review`, then auto-merge.
  4. **The Backlog issue.** It runs `scripts/backlog_status.py` after it claims a spec, and just before it stops for any reason: a refusal, nothing buildable, a merge or a hand-over. If the update fails, it says so in its final message, and the build's outcome doesn't change.
  5. **Who starts it.** The intro says a person or a scheduled task starts the session. A push asks only in a permission mode that keeps `ask` rules; scheduled runs use Auto mode.
  6. **Never asking.** Every place `/build` or `/review` would ask, it hands over. This is the rule it follows today, now stated for runs that no one watches.
- [ ] **`/build` (`.claude/skills/build/SKILL.md`).** In step 3, an unticked criterion's note goes under **Deviations**, naming the criterion, and not on the criterion's line.
- [ ] **`CLAUDE.md`.** The cloud-session exception reads "a Claude Code cloud session that a person or their scheduled task starts".
- [ ] **Docs.**
  - **ADR 0006:** builds run on a schedule. It covers:
    - Auto mode, with the `ask` rule kept;
    - the schedule as the cap;
    - claiming early, and the next firing as the time limit;
    - GitHub as the only channel;
    - the move to a metered self-hosted builder if scheduled builds compete with the person's own sessions.
  - **`docs/ai-workflow.md`:** "Deliberately not here" no longer rules out scheduled agents; parallel sessions stay ruled out. The "Ask before push" and "One agent build at a time" rows describe scheduled runs. A rule row for the criteria lock and a Changes line are added.
  - **`docs/ai-workflow.html`:** the same rows and the Changes timeline. It has no "Deliberately not here" section.
  - **`docs/security.md`:** the builder row covers scheduled runs, and a row for the criteria lock is added.
  - **README:** the `backlog-status` label, and the setup:
    - a scheduled task on this repository that starts a new session each time it fires, with the prompt `/next`;
    - Auto mode, three times each weekday, notifications off;
    - a pinned issue labelled `backlog-status`.
  - **The plan:** phase 3's time limit replaces "turn and time limits".

## Edge cases

- **A firing while a build is open:** `/next` refuses at step 1 and updates the Backlog issue. This holds from the claim on, not only once CI starts.
- **Two firings at the same moment:** both could claim before either sees the other's draft. The schedule's firings are hours apart, so this needs a person starting `/next` at the same time. Out of scope.
- **Nothing buildable:** it stops and updates the Backlog issue. That costs a few calls a run.
- **A session that dies after claiming:** its draft blocks the queue until a firing four hours on hands it over. A person then closes or finishes it.
- **A session that dies before claiming:** nothing is left behind. The issue may keep `building`, and the next firing can pick the same spec, since `/next` doesn't refuse on that label.
- **A run still working when its draft is handed over:** the draft has auto-merge off, so nothing merges. The run's next push lands on a pull request labelled `needs-person`, and a person decides.
- **A pull request that ticks boxes and also rewords a criterion:** the gate fails until a person approves.
- **A spec that already carries a note on a criterion's line** (`backlog-2-builder.md`): ticking that box and removing the note counts as a change and needs the label.
- **`main` changed a spec after the branch was cut:** the comparison is from the merge base, so that change isn't counted against the pull request.
- **The Backlog issue missing, closed or duplicated:** the script fails, and the run says so and carries on.

## Out of scope

- **Turn limits:** a skill can't count its turns. The time limit stands in for them.
- **Notifications:** the person chose GitHub only.
- **Changing the `ask` rule on `git push`:** the person chose Auto mode instead.
- **A lock against two `/next` runs started in the same minute:** only a person can cause that.
- **Several builds at once, deploys after merge, a project board:** phase 4.
- **Creating the scheduled task from the repository:** it lives in the person's account, so the README gives the setup.

## How it gets built

The guarded paths come as a patch for the person to commit, with `guardrails-approved`:
- `.claude/skills/next/` and `.claude/skills/build/`;
- `.github/workflows/spec-gate.yml`;
- `CLAUDE.md`.

The script, its test and the docs are ordinary changes. The person also:
- creates the `backlog-status` label;
- opens and pins the Backlog issue;
- sets up the scheduled task.

## Test plan

- **Backend (pytest, `backend/config/`):** `test_backlog_status.py` replaces the REST calls with an in-process fake, as `test_ci_review.py` does, and fixes the clock. It covers:
  - the body's sections, with `needs-person` marked and `Status: built` specs listed;
  - a spec with an in-progress pull request left out of Buildable;
  - no Backlog issue, two, or only a pull request with the label;
  - an API failure, which leaves the body unchanged.
- **Frontend:** none.
- **Outside `make check`:**
  - **`spec-gate.yml` against a stub `gh`**, as phase 1's gates were:
    - ticks only;
    - a reworded criterion, with and without the label;
    - a criterion added;
    - a spec removed;
    - renames inside and out of the folder;
    - `main` changing the spec after the branch was cut;
    - an added spec, as before;
    - a pull request with no spec.
  - **Two weeks with the schedule on**, the plan's exit trial. It also proves:
    - the skill steps;
    - the claim and the time limit;
    - that Auto mode pushes.

## Deviations

- **Handed over before building.** The pre-build check against the code found the following, which `/next` can't adapt to by itself:
  - **The guarded paths make a hand-over certain.** The header says `Builder: agent`, but "How it gets built" puts `.claude/skills/next/`, `.claude/skills/build/`, `spec-gate.yml` and `CLAUDE.md` in a patch for the person. `/next` hands over on any change it needs to those paths, so an agent build always ends in a hand-over. Either the spec says a hand-over with a patch is the expected end, or the header goes back to `Builder: person`.
  - **Claiming early breaks Hand-over step 1.** That step records the reason under **Deviations** only when the branch has no commits beyond `origin/main`. Once **Mark** commits the `Status: built` header, that is never true, so a hand-over after the claim (for example, at the spec check in step 4) records no reason. The criterion for `/next` needs to say where the reason goes then.
  - **The time-limit hand-over can't follow Hand-over as written.** Hand-over steps 1 and 2 commit, push and convert to draft on the session's own branch. A later firing can't do that on another session's draft. Only the labels and comments (steps 3–5) carry over. The criterion should name the steps that apply.
  - **Harmless drift.** "Turn and time limits" is in the plan's FAQ row "When does the builder stop and hand over?", not in the phase 3 row.
