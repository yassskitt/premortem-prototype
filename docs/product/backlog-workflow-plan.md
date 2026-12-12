# Backlog workflow plan: a spec stream and a build stream

Dec 11, 2026

Today one person runs one loop in one session: `/spec`, approve, `/build`, `/review`, `/pr`, `make pr`. Writing and approving specs waits on building, and building waits on the person being at the keyboard. This plan splits the loop into two streams that meet at `main`:

- **Spec stream** (person + agent, on GitHub): a feature request becomes a fact-checked spec in a pull request; a person approves it there; merging it puts it in the backlog.
- **Build stream** (agent, later unattended): takes the next approved spec from `main`, builds, reviews and opens a pull request that merges itself when the checks pass.

The person's judgment stays where it is today: approving specs, approving guardrail changes, and `make promote`. The difference is that approving specs no longer has to happen in the session that builds them.

## Decisions

Agreed Dec 11, 2026.

| Question | Decision |
| --- | --- |
| What gets built first? | Both streams are designed here; the spec stream is built first (phase 1). Builds stay manual until the queue holds approved specs. |
| Where does a request start? | A GitHub issue from a feature template. Breaking a large brief into slices stays a person-plus-`/spec` job, as with Feature 1; each slice then gets its own issue. |
| What is approval? | A person adds the `spec-approved` label to the spec's pull request, then merges it. (It was meant to merge by itself, but auto-merge enabled with the App's token never fired; see the Changes in `docs/ai-workflow.md`.) A required check, `spec-gate`, fails any pull request that adds a spec until that label is added, and a later push removes it, the same pattern as `guardrails-approved`. A spec on `main` is an approved spec. |
| Who approves? | Anyone who can label pull requests. Today that is the repository's collaborators. The local loop is included: a `make pr` pull request that adds a spec needs the label too. |
| Whose token opens spec pull requests? | A GitHub App's. A pull request opened with a workflow's own `GITHUB_TOKEN` starts no checks, so it would never merge. The App's bot goes in `claude-review.yml`'s `allowed_bots`, and `claude.yml` pushes with the same token. |
| Two approval labels on one pull request? | Each gate ignores labels other than its own. Today `guardrails.yml` revokes its approval when any label is added, which would deadlock a pull request that needs both. |
| How does the agent ask its questions? | It doesn't wait. It writes a full draft with an **Assumptions** section and lists at most three open questions in the pull request. The person answers with `@claude` on the pull request (the existing `claude.yml`), or approves the assumptions as written. |
| How is build order set? | Each spec has a header with `Depends on:`. Buildable means every dependency is built. Among those, the oldest approval goes first. A person can name a spec to build out of order. |
| What if a spec has gone stale? | The builder runs the fact-check again before writing code. If something small has drifted (a renamed function, a moved file), it adapts and records the change under Deviations. If an acceptance criterion can't hold as written, it hands over: a draft pull request labelled `needs-person` with the reason. (A revision pull request in the spec stream was the first plan; phase 2's spec hands over instead, so a person decides how the spec changes.) |
| Specs with "by hand" checks? | Built like any other spec. The unticked items go in the pull request, and the issue stays open with `needs-hand-check` until a person closes it. A spec whose build needs the host (Podman, deploy scripts) says `Builder: person` and is never picked up by the agent. |
| Where do unattended builds run? | In a Claude Code cloud session started by a scheduled task. No GitHub or Claude token is inside its sandbox, its egress follows the environment's allowlist, and the repository's hooks apply. Two options were rejected. GitHub Actions with a shell would undo ADR 0003 and put the long-lived Claude token and a write token in reach of a hijacked run. A self-hosted container needs the deferred egress work and someone to run it. Usage comes out of the person's Claude subscription. If unattended builds start competing with the person's own sessions, that triggers a move to a self-hosted builder on a metered key with a spending cap. |
| Who authors the builder's pull requests? | The person whose account the cloud session uses: GitHub records them as the pusher and the pull request's author. Claude is credited by the `Co-Authored-By` trailer on every commit and the footer in the pull request body, and that is enough. A bot identity (an App-opened pull request, or a self-hosted builder with its own token) was considered and not adopted. |
| How many builds at once? | One. A build in progress is an open pull request labelled `agent-build`; every hand-over leaves one, as a draft if need be. The builder starts nothing while one exists. |
| When does the builder stop and hand over? | When a CI review still has open Fix now findings after two rounds of fixes; when the fix would change an acceptance criterion or need a guarded path; when the spec has gone stale; or at the time limit, when the next scheduled run finds a build open for more than four hours. (Turn limits were dropped: a skill can't count its own turns.) It labels the issue `needs-person`, comments why, and leaves the branch. |
| Where does autonomy end? | At the merge to `main`. `make deploy-staging` and `make promote` stay host commands that a person runs. |

## Phases

Each phase ends with a short trial; the next phase starts once that trial has passed.

| # | Phase | Delivers | Exit trial |
| --- | --- | --- | --- |
| 0 | Prerequisites (person) | Labels: `needs-spec`, `spec-in-review`, `spec-approved`, `spec-failed`, `needs-person`, `needs-hand-check`. A GitHub App for the spec workflow, with its id and key as Actions secrets. The ledger's open item "Verify what's left of the loop on a live PR" closed, at least: auto-merge stays off when a required check is missing, and `claude.yml` responds to a mention. Both phases rely on these. | The ledger item is closed. |
| 1 | Spec stream | [Spec](../specs/backlog-1-spec-stream.md). Issue template, `claude-spec.yml`, `spec-gate.yml`, spec header lines, `make backlog`, ADR 0004. | Three real requests become approved specs on `main` without a local session, and `make backlog` lists them in order. |
| 2 | Builder, started by a person | A `/next` skill: pick the next buildable spec (or a named one), fact-check it again, `/build`, `/review`, open the pull request with auto-merge, read the CI review with `gh api` and answer it (`make ci-review` now reads it the same way), close or label the issue. A person starts it by typing `/next` in a cloud session and watches. `CLAUDE.md`'s "the container has no GitHub credentials" line gains the cloud session as an exception. | Three specs built and merged by `/next`, with no fix by the person beyond what a Fix now hand-over asks for. |
| 3 | Builder, unattended | A scheduled task fires a fresh cloud session that runs `/next` a few times a day, up to a daily limit. `spec-gate` also fails a pull request that changes an approved spec's acceptance criteria, so an unattended builder can tick boxes and add Deviations but can't rewrite what was agreed. A pinned "Backlog" issue is updated each run: built, in progress, blocked and why. `docs/ai-workflow.md` drops "No orchestration, scheduled agents" from "Deliberately not here". | Two weeks with the schedule on; every hand-over was for a real reason. |
| 4 | Later, not planned | Deploying to staging after merge; more than one build at once; a project board. Each needs its own decision. | |

### Settled for phase 2

Agreed Dec 11, 2026, before phase 2's spec.

- **Order.** Phase 2 waits for phase 1's trial: three real requests become approved specs through issues first.
- **How far a run goes.** A `/next` run doesn't end when its pull request opens. It subscribes to the pull request and answers CI review findings for up to two rounds. If a Fix now is still open after that, it labels the issue `needs-person` and hands over.
- **The first queue.** The trial builds the three specs that came through phase 1's trial: `console-room-icons`, `surface-tab-titles` and then `console-tab-title-timer`, which depends on it. Adding header lines to the older specs that aren't built yet waits until after the trial. (Agreed earlier the same day as part of phase 2; moved out on the person's call once the trial's specs existed.)

## Risks this plan accepts

- **An unattended builder writes code nobody reads before it merges.** That is already true for `make pr`, where auto-merge follows the checks; what changes is that nobody starts the run. The controls are the same: an approved spec, `make check`, a CI review in a fresh context, guardrail paths gated by label, and `make promote` before production.
- **Text in an issue can steer the spec writer.** `claude-spec.yml` can only read the repository and write one new file under `docs/specs/`; the steps that push, open the pull request and label the issue are not the agent's. The worst case is a bad spec, and a person reads every spec before it merges.
- **The scheduled builder is configured outside the repository.** The scheduled task's prompt is one line (`/next`), so what it does is the skill in the repository, which `guardrails.yml` protects.
