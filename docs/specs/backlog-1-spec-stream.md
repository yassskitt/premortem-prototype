# Spec: backlog phase 1, the spec stream

Issue: none · Depends on: none · Builder: person · Status: queued

**Summary.** A person opens a feature issue and adds the `needs-spec` label. A workflow has Claude write and fact-check the spec, then opens a pull request with it, its assumptions and up to three open questions. The person answers with `@claude` on the pull request or approves it by adding `spec-approved`, and it merges by itself. `make backlog` lists approved specs in the order they would be built. No code is built automatically yet. See the [plan](../product/backlog-workflow-plan.md).

**Goal.** A person can take a feature from request to approved spec on GitHub, from any device, without opening a Claude session.

## Acceptance criteria

- [ ] **Spec header.** `/spec` writes one line under the title: `Issue: #<n>|none · Depends on: <slug>, …|none · Builder: agent|person · Status: queued`. `/build` sets `Status: built` in its own pull request. `Builder: person` is for specs whose build needs the host.
- [ ] **`make backlog`.** `scripts/backlog.py` reads `docs/specs/*.md` on the checkout and prints the buildable specs first, oldest approval first (the commit that added the file to `main`), then the blocked ones, each with its reason: an unbuilt dependency, `Builder: person`, or an unknown slug in `Depends on`. Files without a header line are listed once as "no header" and never queued. The script uses only the standard library.
- [ ] **Issue template.** `.github/ISSUE_TEMPLATE/feature.yml` asks: what someone can do afterward, why, and anything known to be out of scope.
- [ ] **Writing the spec (`claude-spec.yml`).** It runs on `issues: labeled` with `needs-spec`, only for an actor in `CLAUDE_ALLOWED_ACTORS`, with one run per issue at a time. Claude follows `/spec`'s new "In CI" section. Its tools are Read, Grep, Glob, the subagent tool for the fact-check, and Edit/Write limited to `docs/specs/**`. It has no shell. It returns structured output: `slug`, `title`, up to three `questions`, and `factcheck` (what the check changed or dismissed). It may instead return `insufficient` with a reason, and then nothing is pushed.
- [ ] **Opening the pull request.** Steps after Claude's, which aren't Claude, check that the slug matches `^[a-z0-9][a-z0-9-]{2,59}$` and that exactly one path changed, the new file `docs/specs/<slug>.md`. They then commit it to `spec/<slug>`, open the pull request "Spec: <title>" (body: the questions, the fact-check, `Refs #<n>`), turn on auto-merge, comment on the issue with the link, and swap `needs-spec` for `spec-in-review`. On any failure, or on `insufficient`, they comment on the issue with the reason and the run link, label it `spec-failed`, and push nothing.
- [ ] **Answering.** An `@claude` comment on the spec pull request from an allowed actor updates the spec on its branch through the existing `claude.yml`.
- [ ] **Approval (`spec-gate.yml`).** It runs on `pull_request_target` from the base branch's copy, reads only the file list and checks out nothing. A pull request that adds a file under `docs/specs/` passes only on the event of `spec-approved` being added. Any other event removes the label and fails. A pull request that adds no spec passes.
- [ ] **Required.** `spec-gate` is a required check on `main`, and `scripts/open-pr.sh` adds it to the checks it needs before turning on auto-merge.
- [ ] **Docs.** ADR 0004 records the two streams and label approval. `docs/ai-workflow.md` gains rule rows and a Changes line. `docs/security.md` gains rows for `claude-spec.yml` and `spec-gate`. The `CLAUDE.md` Workflow section says specs can also start from an issue.

## Edge cases

- The label is added by someone not on the allow-list: the job is skipped and nothing is posted.
- A `spec/<slug>` branch or a `docs/specs/<slug>.md` file already exists: fail with that reason and push nothing.
- Claude edits a file outside `docs/specs/`, or adds two files: the check step fails and nothing is pushed.
- A push to an approved spec pull request (from `@claude` or a person) removes `spec-approved`, so the person approves what changed.
- The CI review finds a Fix now in the spec: the pull request stays open until the spec is fixed, as with any pull request.

## Out of scope

- **Any automatic building**: phases 2 and 3 of the plan, after this trial.
- **Locking the acceptance criteria of a merged spec**: only an unattended builder needs it (phase 3).
- **Priority labels or a project board**: approval order plus `Depends on` covers the queue for now.

## How it gets built

`.github/workflows/` and `.claude/` are human-owned, and the edit hook blocks the workflow files. So `/build` writes everything else, puts the full text of the two workflow files and the skill change in the pull request body, and a person commits those on the branch and adds `guardrails-approved`.

## Test plan

- **Backend (pytest, `backend/config/test_backlog.py`, as for `scripts/dev.py`):** ordering by approval, `Depends on` blocking and releasing, `Builder: person`, an unknown slug, files with no header, and a malformed header line. Each runs in a temporary git repository.
- **Frontend:** none.
- **On GitHub, with a throwaway issue:** label from an allowed and an unallowed account; the pull request, its body and the label swap; an `@claude` answer; approve and see it merge; push after approval and see the label go; an `insufficient` request; a slug that already exists.

## Deviations

- (none yet)
