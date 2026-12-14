# Spec: docs-aware CI and review

Issue: none · Depends on: fewer-repeat-checks · Builder: person · Status: built

**Summary.** A pull request that only changes Markdown doesn't install or test the app. A pull request that only touches specs or the design reference gets no Claude review. Specs are approved by a person with the `spec-approved` label, and the design reference is large and mostly reference material. Other docs get a full-length Claude review held to the docs bar. Today the review skips specs-only changes after the guard steps have already run on the old mode, so adding an unrelated label can turn a passed check red; this moves the decision to where those steps can see it.

**Goal.** A person never waits for app tests on a Markdown-only change, and every doc that no label gate covers still gets a Claude review.

## Acceptance criteria

- [ ] **CI skips Markdown-only pull requests (`ci.yml`, `pull_request`).** The scope step skips the install, `make check` and frontend build steps when every changed path, including each renamed file's `previous_filename`, ends in `.md`, and there are between 1 and 2999 files. This replaces the rule "under `docs/` but not `docs/design/`". The `check` job still reports success under the same name. A failed call means the full run. The push-to-`main` rule doesn't change.
- [x] **Reference-only pull requests skip the review (`scripts/review_scope.py`).** When every changed path, including old names of renamed files, is under `docs/specs/` or `docs/design/`, and there are between 1 and 2999 files, the script prints `mode=skip` and `base=` (empty), whatever verdicts exist. No label is needed. `spec-gate.yml` holds new specs and changed acceptance criteria for a person.
- [x] **Docs get the docs bar (`scripts/review_scope.py`).** `docs_only=true` when every changed path, including old names of renamed files, is under `docs/` or is `README.md` (the rubric's definition of docs in `bar-matches-stage`), there are between 1 and 2999 files, and the pull request is not reference-only. Otherwise it's `false`. A failed files call gives `docs_only=false`, and the mode is worked out from the verdicts as today.
- [ ] **The guard steps see the skip (`claude-review.yml`).** The 6 lines that #99 added to the `mode` step (the `DOCS_ONLY` env line and the 5-line `if` that sets `MODE=skip`) are removed. On a reference-only pull request, adding an unrelated label or `review-deps` then passes, because `steps.scope.outputs.mode` is already `skip`.
- [ ] **Docs reviews get the full turn budget (`claude-review.yml`).** `--max-turns` is 30 for every review. The `docs_only` line in the prompt changes to "Every file this change touches is documentation: judge it by the docs bar in `bar-matches-stage`."
- [ ] **The skip says why (`claude-review.yml`).** When the scope step's mode is `skip` and the head has no passing verdict, the `mode` step's log line says the change touches only specs or the design reference, not that the commit already passed. The script prints `reason=reference|passed` alongside `mode` for this.
- [ ] **The control is described (`docs/ai-workflow.md`).** The "A Fix now finding blocks the merge" row says that pull requests touching only `docs/specs/` or `docs/design/` get no CI review, and that other docs are reviewed against the docs bar.
- [x] **Tests (`backend/config/test_review_scope.py`).** The cases cover:
  - specs only → `skip`;
  - design only, including `tokens.json` → `skip`;
  - specs and design → `skip`;
  - a spec plus another doc → not `skip`, `docs_only=true`;
  - an ADR only → `docs_only=true`;
  - `README.md` → `docs_only=true`;
  - `CLAUDE.md` or `.claude/skills/x/SKILL.md` → `docs_only=false`;
  - a rename from code into `docs/specs/` → neither;
  - no files → neither;
  - 3000 files → neither;
  - files on a second page;
  - a reference-only pull request whose head has a trusted `failure` → `skip`;
  - a failed files call → `docs_only=false`, with the mode from the verdicts;
  - `reason` printed as `reference` or `passed` when the mode is `skip`.

## Edge cases

- A pull request that is reference-only but includes a non-Markdown file (`docs/design/…/tokens.json`) skips the review, but CI runs in full, so `frontend/src/tokens.test.ts` still checks it.
- A spec edit outside its acceptance criteria merges with neither a review nor a label. This is accepted: specs are read by a person before `/build`, and the build's own review covers what gets built.
- A reference-only pull request records no `review-verdict`. A later commit that adds code gets a full review, which is the safe default.
- `docs/design/` also holds code and assets: `design-reference/tools/copy_check.py`, `advance-edition/components/index.d.ts`, JSON, HTML and PNG files. Changes to these get no Claude review and no label gate. CI still runs in full, because they aren't `.md` files. This is accepted because the person asked for it; nothing in the app imports them except `tokens.json`, which a test checks.
- If the files call fails on an unrelated-label event, the mode comes from the verdicts. A reference-only pull request has none, so the label run fails red until the next run. That failure is safe (closed), and adding `review-deps` re-runs it.
- A Markdown file that a future test reads would be skipped by CI without anyone noticing. A comment by the rule in `ci.yml` says so.

## Out of scope

- **Changing `spec-gate.yml`.** It already gates what this relies on.
- **Reviewing `docs/design/` partially.** The person asked for it to skip review.
- **A separate turn budget for docs.** The person asked for the same 30 as code.

## Test plan

- **Backend:** every `review_scope.py` criterion runs in `test_review_scope.py` against the existing fake GitHub.
- **Outside `make check`:** a workflow runs only on GitHub.
  - Both workflow edits pass `actionlint`.
  - The `ci.yml` scope step runs against a stub `gh` for six cases: `.md` only, `.md` plus code, `tokens.json`, a rename from `.py` to `.md`, no files, and a failed call.
  - The first live pull requests of each kind confirm the rest.
- **Delivery:** `.github/workflows/` is human-owned, so `/build` writes those two edits as a patch for the person to apply, and the pull request needs `guardrails-approved`.

## Deviations

- **The workflow edits aren't delivered as a patch.** The spec has `/build` write them as a patch. A permission rule blocks agents from `.github/workflows/`, including staging copies of the files elsewhere, so the agent wrote full copies of both files outside the repository and a person committed them to this branch. The person's `claude-review.yml` keeps #99's 5-line `if` in the `mode` step. It can't fire, because the `DOCS_ONLY` variable it reads is gone, but it should still come out. This covers the CI criterion, "The guard steps see the skip", "Docs reviews get the full turn budget" and the workflow half of "The skip says why". They stay unticked until they're applied, pass `actionlint`, and the first live pull requests of each kind behave as specified.
- **The docs flag is printed as `docs_bar`, not `docs_only`.** `main`'s `claude-review.yml` skips the review when `docs_only=true`. Under that name, this script's wider meaning would switch off the review for every doc until the workflow edit landed. Under the new name, a workflow that hasn't been edited sees nothing and reviews docs in full. The workflow edit reads `steps.scope.outputs.docs_bar` in the prompt line.
- **`reason` is always printed.** The criterion says `reason=reference|passed` when the mode is `skip`. The script also prints an empty `reason=` otherwise, so the output always has the same keys.
- **"The control is described" stays unticked.** `docs/ai-workflow.md` is updated, but no test reads it. The review checks it.
- **Branch.** The work is on `claude/blissful-bohr-i1ikvr`, the branch this cloud session may push to, rather than a branch named after the slug.
