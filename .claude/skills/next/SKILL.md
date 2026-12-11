---
name: next
description: Build the next approved spec from the backlog in a Claude Code cloud session, open its pull request and stay with it through CI. Use when the person types /next, optionally with a spec's slug.
---

# Build the next spec

A person starts a cloud session and types `/next`, or `/next <slug>`. This skill takes one spec from the backlog to a merged pull request, or to a draft pull request labelled `needs-person` that says why it stopped. It runs `/build`, `/review` and `/pr` as written, except where a step below says otherwise. One spec per session: after a squash merge the session's branch is behind `main`, and resetting it would need a force push.

The session reaches GitHub through `gh api` REST only; `gh pr`, `gh issue` and GraphQL are refused. `{owner}/{repo}` in a `gh api` path is filled in from the remote. Each `git push` asks the person watching, in a permission mode that keeps `ask` rules.

## 1. Refuse

Stop and say why if either holds:

- An open pull request is labelled `agent-build`: `gh api "repos/{owner}/{repo}/issues?labels=agent-build&state=open"`, keeping entries that have `pull_request`. Name it. One build at a time.
- After `git fetch origin main`, `git log origin/main..HEAD` is not empty: this session's branch already holds other work.

## 2. Pick

If `git rev-parse --is-shallow-repository` says `true`, run `git fetch --unshallow origin`. Then `git fetch origin main` and `python3 scripts/backlog.py --json`.

- With no slug, take the first entry of `buildable`. If there is none, print `make backlog`'s blocked reasons and stop.
- With a slug, take it if it is in `buildable`. Otherwise stop: it is blocked (give its reasons), built, or unknown.

## 3. Mark

If the spec's `issue` is a number, label the issue `building` and remove `queued` or `spec-in-review`, whichever it has. Read its labels first, `GET issues/<n>/labels`, and delete only one that is there: `DELETE issues/<n>/labels/<name>` answers 404 for a label that isn't.

## 4. Check the spec still holds

Run `/spec`'s step 4 on the spec: a fresh subagent given only its path checks every concrete claim against today's code.

- Drift that still leaves every acceptance criterion buildable as written (a renamed function, a moved file): adapt to it and record it under the spec's **Deviations** when you build.
- Anything else: **hand over** with what no longer holds.

## 5. Build and review

Run `/build` on the spec, then `/review`, with these differences:

- Work on the session's branch, not a branch named after the slug.
- Where `/build` says to ask the person about a cut or a spec that can't work as written: **hand over** instead.
- A change under `.claude/`, `.github/workflows/` or to `CLAUDE.md` that the spec needs: **hand over**; those are the person's to commit.
- A **Fix now** still open after `/review`'s one round of answers: **hand over**.

## 6. Open

Run `/pr` steps 1 and 2. In the body's **What and why**, add `Closes #<n>` when the spec names an issue and every acceptance criterion is ticked, or `Refs #<n>` when one is left unticked. Then, in place of `make pr`:

1. `git push -u origin HEAD`.
2. Open it: `gh api -X POST "repos/{owner}/{repo}/pulls" -f base=main -f head=<branch> -f title=<line 1> -F body=@<file>`, where `<file>` holds the body from line 3 of `.git/pr/<branch>.md` on.
3. Label it: `gh api -X POST "repos/{owner}/{repo}/issues/<pr>/labels" -f "labels[]=agent-build"`.
4. If an acceptance criterion is unticked, label the issue `needs-hand-check` and comment on it with the unticked criteria and what proves each instead.
5. Auto-merge, only if `main` requires all of `check`, `review`, `guardrails` and `spec-gate`, read from classic protection and rulesets as `scripts/open-pr.sh` does: `gh api -X PUT "repos/{owner}/{repo}/pulls/<pr>/ccr/auto_merge" -f merge_method=squash`. If any is not required, leave it off and say so.
6. Subscribe this session to the pull request's activity (`subscribe_pr_activity`), and end the turn: its events wake you.

## 7. CI

When `review` fails with a verdict, and at most twice:

1. Run `python3 scripts/ci_review.py`; it saves the review to `.git/pr/<branch>-ci-review.md`.
2. Fix it as `/build`'s "When the CI review fails" says, up to and including `/pr`'s step 2.
3. Push, then update the pull request: `gh api -X PATCH "repos/{owner}/{repo}/pulls/<pr>" -f title=<line 1> -F body=@<file>`.

**Hand over** on a third failed review, or when a required check fails with no review verdict to act on: a red `check`, `guardrails` or `spec-gate`, or a `review` that `ci_review.py` refuses as ended without a verdict or with no comment.

## 8. Finish

When the pull request merges, say so. Nothing else is left: `backlog-labels.yml` takes the issue's labels off at merge, so they don't depend on this session still running.

## Hand-over

Stop and leave the work where a person can pick it up:

1. If the branch has no commits beyond `origin/main`, add the reason under the spec's **Deviations** and commit that.
2. Push. If no pull request is open for the branch, open one as in step 6 with `-F draft=true`. If one is open, make it a draft, which also turns auto-merge off: `gh api -X POST "repos/{owner}/{repo}/pulls/<pr>/ccr/convert_to_draft"`.
3. Label the pull request `agent-build` and `needs-person`, and the issue (if any) `needs-person`.
4. Comment the reason on the pull request, and on the issue with a link to the pull request.
5. Tell the person the same.

The open `agent-build` pull request makes the next `/next` refuse until a person closes or finishes it.
