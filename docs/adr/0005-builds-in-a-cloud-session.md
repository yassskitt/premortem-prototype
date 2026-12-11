# 0005: Approved specs are built in a cloud session a person starts

**Status**: accepted

## Context

[0004](0004-spec-and-build-streams.md) put spec writing and approval on GitHub, so approved specs collect on `main` faster than one person at a keyboard builds them. The [backlog plan](../product/backlog-workflow-plan.md) compared three places for the build stream: a GitHub Actions job with a shell, a Claude Code cloud session, and a self-hosted runner. This decision covers phase 2, where a person still starts each build.

## Decision

- **Where.** A person starts a Claude Code cloud session on this repository and types `/next`. The session builds the first buildable spec from `make backlog`, or the one the person names.
- **The same loop.** `/next` runs `/build`, `/review` and `/pr` as they are. It differs only where the cloud session can do what the host did: it pushes, opens the pull request and turns on auto-merge itself, and reads the CI review with `scripts/ci_review.py`.
- **Who it acts as.** The session acts on GitHub as the person who started it. The pull request is authored by them, and Claude is credited by `Co-Authored-By` trailers on its commits.
- **How far it goes.** It stays subscribed to its pull request and fixes up to two failed CI reviews. Anything it can't settle (a stale spec, a cut, a guardrail change, a third failed review, a red check with no review to act on) ends in a draft pull request labelled `needs-person`, with the reason.
- **One at a time.** An open pull request labelled `agent-build` makes the next `/next` refuse. Each session builds one spec.
- **Issue labels.** `backlog-labels.yml` moves a feature issue's labels when a pull request merges, from the spec's header line, so they stay right after the session ends.

## Consequences

- No new credential: the session uses the person's own GitHub access, and the four required checks still gate the merge.
- A build has no machine of its own to set up or keep. Each `git push` asks the person watching, in a permission mode that keeps `ask` rules.
- Builds are attributed to the person on GitHub, not to a bot. The trailers and the `agent-build` label are what say Claude built it.
- The cloud session reaches GitHub through REST only, so anything that used `gh pr` and runs there had to move to `gh api`.
- A person still starts every build. Running `/next` on a schedule is phase 3.
