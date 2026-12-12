# 0006: Approved specs are built on a schedule

**Status**: accepted

## Context

[0005](0005-builds-in-a-cloud-session.md) put builds in a Claude Code cloud session that a person starts with `/next`. Approved specs still waited for that person to start each build. Phase 3 of the [backlog plan](../product/backlog-workflow-plan.md) lets builds run with no one starting or watching them, which removes the person who answered the `git push` prompt and read the run as it went.

## Decision

- **A schedule starts `/next`.** A scheduled task in the person's Claude account starts a fresh cloud session on this repository three times each weekday, outside 06:00–09:00 Pacific, with the prompt `/next`. The task holds nothing else, so what a run does is the skill in this repository.
- **Auto mode, with the `ask` rule kept.** Scheduled sessions run in Auto mode, which pushes without a prompt. The `ask` rule on `git push` in `.claude/settings.json` stays as it is, for sessions a person watches. Nobody approves a scheduled run's push: its pull request merges only through the four required checks, and a change to a guarded path is handed over to the person.
- **The schedule is the cap.** One build runs at a time, so three firings a weekday is at most three builds. Nothing else counts them.
- **Claim early.** A run claims its spec before building: it commits the spec's `Status: built` header, pushes, and opens a draft pull request labelled `agent-build`. A later firing finds it and refuses. The draft becomes the real pull request when the build is done. Each claim costs one extra CI review, of the header change alone.
- **The next firing is the time limit.** A session can't interrupt its own turn and can't act once it has died. So a firing that finds an `agent-build` pull request open for more than four hours, not yet labelled `needs-person`, hands it over: it makes it a draft, labels it and comments the reason "time limit". The other session's branch is left as it is. Turn limits were dropped: a skill can't count its own turns.
- **Locked criteria.** `spec-gate.yml` fails a pull request that changes an approved spec's acceptance criteria (anything but ticking a box) until a person adds `spec-approved`. An unattended builder can tick boxes and record Deviations, but it can't rewrite what was agreed. `/build` puts the note on an unticked criterion under Deviations, so ticking stays the only change to the criteria.
- **GitHub is the only channel.** The scheduled task sends no notifications. Every run rewrites a pinned issue labelled `backlog-status` with what's built, in progress, buildable, blocked and malformed (`scripts/backlog_status.py`). A hand-over shows there, in the `needs-person` label and in its comments.

## Consequences

- Builds start without a person. The person's checkpoints become the spec's approval, any guarded-path change, a hand-over, and `make promote`.
- Nobody reads a scheduled run's pushes as they happen. The required checks, the CI review, the criteria lock and `make promote` are what stand behind them.
- A session that dies after claiming blocks the queue for up to four hours plus the time to the next firing.
- Two firings at the same moment could both claim. The schedule's firings are hours apart, so only a person starting `/next` at the same minute can cause this. It isn't guarded against.
- Usage comes out of the person's Claude subscription. If scheduled builds start competing with the person's own sessions, the builder moves to a self-hosted runner on a metered key with a spending cap.
