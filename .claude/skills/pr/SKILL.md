---
name: pr
description: Prepare the pull request for a built and reviewed branch, for the person to open with `make pr` on the host. Use after /review has no open Fix now findings.
---

# Prepare the pull request

Claude's container has no GitHub credentials and no `gh`, so Claude writes the pull request and the person opens it from the host with `make pr`. That pushes the branch, opens the pull request (or marks the draft that earlier `make pr` runs opened ready) and turns on auto-merge, so it merges by itself once CI, the CI review and the guardrails check pass.

1. Check the branch is ready, and stop with the reason if it isn't: not on `main`, a clean working tree, `make check-once` passing (it doesn't run the suite again on files that already passed), and `.git/pr/<branch>-review.md` saying `settled` the current `HEAD` with `fix-now-open 0`. A missing file means `/review` hasn't run: run it first. An older `settled` commit means the file doesn't yet say what the commits since did: record their fixes in it, as `/review`'s Step 4 and `/build`'s "When the CI review fails" say, or run a re-review if the person asks for one.
2. Write `.git/pr/<branch>.md`, where `<branch>` is the current branch name with `/` replaced by `-`. It lives inside `.git`, so it's never committed. The first line is the title, under 70 characters, in the imperative ("Add …", "Fix …"). Then a blank line and the body, following `.github/pull_request_template.md`:
   - **What and why**: two sentences, with a link to the spec in `docs/specs/`.
   - **Deviations**: copied from the spec, or "None".
   - **Review**: from `.git/pr/<branch>-review.md`, each finding, how it ended (fixed, ledger, dismissed) and who ended it, in a line each.
   - **How it was checked**: what `make check` proves, and anything checked outside it, with the result. Be specific about what wasn't run.
   - **AI involvement**: which parts the agent wrote, and what the person has seen or approved (the spec, at least).
3. Tell the person to run `make pr` on the host, and show them the title. If a draft pull request is open, `make pr` marks it ready, and that starts the CI review of the whole pull request.
