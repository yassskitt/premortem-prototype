# Spec: a complexity and size budget in make check (refactor step 7 of 7)

Issue: none · Depends on: refactor-follow-ups · Builder: agent · Status: queued

**Summary.** Steps 1–6 bring every function and file down to size. This step makes sure they stay there. `make check` fails if any app function has a complexity score above 20, or any app file reaches 1,111 lines. A limit that matters is enforced, not written down (ADR 0002). Passing this check is how the refactor proves it worked.

**Goal.** No change can merge that pushes a function past a complexity score of 20 or a file to 1,111 lines or more.

## Acceptance criteria

- [ ] **Python complexity.** `backend/pyproject.toml` selects ruff's `C901` with `max-complexity = 20`, so `make lint` fails on a Python function scoring 21 or more. Migrations stay excluded, as now.
- [ ] **TypeScript complexity.** `frontend/src/budget.test.ts` parses every app file under `frontend/src` with `@babel/parser` (TypeScript and JSX) and fails naming each function, arrow function included, whose score is above 20. The score is 1, plus 1 for each `if`, `?:`, non-default `case`, `for`, `for…in`, `for…of`, `while`, `do`, `catch`, `&&`, `||` and `??`. A nested function is scored on its own, not as part of the function around it. `@babel/parser` is added to `devDependencies`.
- [ ] **File size.** A backend test, `backend/config/test_budget.py`, fails naming each app file of 1,111 lines or more, in both halves.
- [ ] **What counts as app code.** Python under `backend/` and TypeScript, TSX and CSS under `frontend/src/`. Not counted: tests (`test_*.py`, `conftest.py`, `*.test.ts(x)`, `setupTests.ts`, `testApi.ts`) and migrations.
- [ ] **Each check can fail.** Each of the three checks has a test that feeds it a known over-budget sample and expects the failure.
- [ ] **The rubric names the rule.** A row `stays-in-budget` in `docs/rubric.md` states the two limits and why. This rule was asked for by a person, so `rules-trace-to-a-mandate` holds.
- [ ] **`make check` passes on `main` as it stands after step 6.**

## Edge cases

- **A generated or vendored file.** None exists under `frontend/src` today. If one is added, it's excluded by name in the budget test, with a comment saying why.
- **A function that can't be split sensibly.** The budget has no per-function exceptions. A person can raise the limit in the rubric and the checks.

## Out of scope

- **Budgets for test files.** Test files aren't counted. Including them would mean splitting `test_api.py` (1,845 lines) and `test_correction.py` (1,186 lines) first.
- **lizard.** The retrospective used it, but it misreads TSX: it reports `PressDayList` at 673 lines and misses Phone's `Joined`. It isn't used here.

## Test plan

- Backend: `test_budget.py` with its own failing-sample test; `make lint` with `C901` on.
- Frontend: `budget.test.ts` with its failing-sample test.
- Outside `make check`: re-run the retrospective's metrics on `main` after this merges, and confirm the top hotspots (`Console.tsx`, `Phone.tsx`) each changed less per feature during the owner journey than they did before. Record the numbers under Deviations.

## Deviations

- (none yet)
