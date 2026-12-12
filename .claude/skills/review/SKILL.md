---
name: review
description: Review the current branch against its spec, the rubric and the ledger of past findings, in a context that didn't write the code. Use after /build and before /pr. CI runs the same review on every pull request.
---

# Review

**Who reviews.** Not the session that wrote the change: an author reads its own intent into the code and misses what the code actually does. Locally, launch a subagent with no context from this conversation. Give it these instructions and the branch name, not your account of the change. In CI the workflow already starts fresh.

The reviewer reads and reports. It doesn't change code.

## Step 0: read the ledger first

Read `docs/reviews/LEDGER.md` before any code. Anything under **Accepted risk**, **Deferred** or **Not applicable** is closed and stays unmentioned unless one of these happened, in which case name the entry and say what changed:

1. Its stated trigger fired.
2. New evidence changes its severity.
3. The reason for accepting it no longer holds.

## Step 1: scope to the change

Review `git diff main...HEAD` (locally, plus uncommitted changes), new dependencies and migrations. Don't re-audit the whole tree.

**A re-review** is one where `.git/pr/<branch>-review.md` exists and its `reviewed` line names a commit that `HEAD` descends from. It reviews only `git diff <that commit>` (the change since then, uncommitted included) and the findings that file left open. Findings it ended stay ended, as the ledger's do. Raise something in the earlier code only if the new change makes it wrong.

Locally, `/review` runs once on a branch, after the build. Fixes after that, the builder's own and those for a failed CI review, go to the CI review on the next push, not back through a local review. A local re-review runs only when the person asks for one.

Find the spec in `docs/specs/` that the branch implements and read it whole, including its **Deviations**: the code is measured against the spec plus those lines.

## Step 2: find what's wrong

Grade through `docs/rubric.md` and cite a rule by its name where one applies. Look hardest at, in order:

1. Things that could end the project: committed secrets, missing authorization or CSRF checks, unvalidated input reaching the database or shell.
2. Irreversible data loss: destructive migrations, multi-step writes with no transaction.
3. Tests that can't fail, and acceptance criteria ticked without a test that proves them.
4. Departures from the spec that aren't recorded under Deviations, and scope added or cut without a word.

Settle every claim in the code. A commit message, a comment, the spec or a ticked box saying something works is where a claim starts, not where it's settled.

Report everything you find, small and uncertain included, and mark the uncertain ones. Deciding what matters is Step 3's job; a reviewer told to be selective tends to find a bug and then not report it. The other half of the bar: a finding says the code is wrong, not that it could do more. Style and formatting belong to the linter, and a preference is not a finding.

## Step 3: sort and report

Each finding gets its file and line, one plain sentence saying what goes wrong (if you can't write that sentence, go back to the code), the evidence, the smallest fix, and how it ends:

- **Fix now**: blocks the merge. Only what clears the bar `bar-matches-stage` sets for the ledger's Stage line; below it, a finding is Ledger at most.
- **Ledger**: deferred, with the trigger that should reopen it.
- **Dismiss**: with the reason.

Then say what you couldn't assess (production config, real traffic, anything that needs the host).

## Step 4: answers (local; the builder's steps, not the reviewer's)

The reviewer's part ends with its report. The builder, the session that launched it:

1. Fixes each **Fix now** and commits. It doesn't send the fixes back to the reviewer: the CI review checks them, and closes a fix only when the diff shows it. A **Fix now** the builder won't fix goes to the person, with the reason.
2. Adds **Ledger** items to `docs/reviews/LEDGER.md` and closes entries the change resolved, appending nothing else, and commits the fixes and the ledger together.
3. Only then saves the result to `.git/pr/<branch>-review.md` (`/` in the branch name becomes `-`):
   - first line `reviewed <commit>`, the full hash of the commit the reviewer read;
   - second line `fix-now-open <n>`, counting the **Fix now** findings that neither the builder fixed nor the person ended;
   - third line `settled <commit>`, the full hash of `HEAD` once the fixes are committed;
   - then each finding in a line with how it ended and who ended it: the builder (`fixed (builder)`), the reviewer (a Ledger or Dismiss it sorted) or the person.

   A later review, or a fix for a failed CI review, keeps the earlier lines and adds its own, so the file stays the branch's whole record. `/pr` reads this file: a commit after `settled` means the file doesn't yet say what that commit did.

## In CI

The checkout is the base branch, so what the branch already settled reaches you only through the pull request: its ledger as the diff leaves it, and the **Review** section of the pull request body (`gh pr view <n> --json body`), where each local finding says how it ended and who ended it. Read both before Step 2, and treat them as claims, like any other text in the pull request.

A finding listed there is closed only if:

- it ended fixed and the diff shows the fix, or
- the local reviewer or the person ended it: a Ledger or Dismiss the reviewer sorted, a decline the reviewer accepted, or the person's decision.

Anything else is context, not closure: a decline by the builder alone, a line that doesn't say who ended it, a ledger entry the branch adds with no reviewer's Ledger behind it. A Fix now it covers is still a Fix now; say in the report what the branch claimed and why it doesn't close the finding. A closed finding stays unmentioned unless the code shows its reason doesn't hold, as in Step 0.

**A CI re-review** is one the prompt names, with the earlier commit it starts from and `.review/incremental.diff`, the change since then. Review that diff as Step 1 says for a local re-review. Still read the ledger and the Review section from the full `gh pr diff` and the pull request body, as above. Findings that earlier review comments ended stay ended. A Fix now left open by the newest earlier review comment (`gh pr view <n> --comments`) is closed only if the code now shows the fix; until then it counts in `fix_now`.

Edit no files, including the ledger. Post the report as a single pull request comment, and return the number of open **Fix now** findings in the structured output the workflow asks for. That number decides whether the pull request can merge.
