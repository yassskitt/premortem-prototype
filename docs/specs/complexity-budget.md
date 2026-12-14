# Spec: a complexity and size budget in make check (refactor step 1 of 8)

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** `make check` gets a budget: no function may score above 20 for complexity, and no app or test file may reach 1,111 lines. Today four frontend functions and five files are over it. They go on a list of named exceptions, each capped at its current score. The list can only shrink, and steps 2, 5 and 6 empty it. From this step on, every step can show it made the code simpler, and nothing new can grow past the limits.

**Goal.** No change can merge that adds a function scoring above 20 or a file of 1,111 lines or more, tests included, or that makes a listed exception worse.

## Acceptance criteria

- [x] **Python complexity.** `backend/pyproject.toml` selects ruff's `C901` with `max-complexity = 20`. `make lint` already runs ruff over `backend/` and `scripts/`, tests included, and every function there scores 20 or less today (`join` is highest, at 18).
- [x] **TypeScript complexity.** `frontend/src/budget.test.ts` reads every app `.ts` and `.tsx` file under `frontend/src` through `import.meta.glob` with `?raw`, parses it with `@babel/parser` (TypeScript and JSX), and fails naming each function or arrow function that scores above its limit. The score is 1, plus 1 for each `if`, `?:`, non-default `case`, `for`, `for…in`, `for…of`, `while`, `do`, `catch`, `&&`, `||` and `??`. A nested function is scored on its own. This is how ESLint's `complexity` rule counts. Python's figure is mccabe's, which skips `and`/`or`, so the two halves aren't directly comparable. `@babel/parser` is added to `devDependencies`.
- [x] **File size.** The same test fails naming each file under `frontend/src` (`.ts` and `.tsx` only; stylesheets are not counted), tests included, of 1,111 lines or more. `backend/config/test_budget.py` does the same for Python files under `backend/pressday`, `backend/accounts` and `backend/config`, tests included and migrations excluded.
- [x] **What each limit covers.** The size limit covers app and test files. The TypeScript complexity limit covers app code only, not `*.test.ts(x)`, `setupTests.ts` or `testApi.ts`. Ruff's `C901` covers everything `make lint` reads, tests and scripts included, and all of it passes today. Migrations are never counted.
- [x] **Exceptions, capped and shrinking.** `frontend/src/budget.ts` lists the frontend's exceptions with today's figures: `PressDayConsole` 81, `Joined` 37, `SharedScreen` 31, `liveChecks` 24, and the files `Phone.tsx` (1,228 lines), `Console.test.tsx` (1,486) and `Phone.test.tsx` (1,181). `test_budget.py` lists `test_api.py` (1,845) and `test_correction.py` (1,186). The test fails if a listed item goes over its cap, and also if it comes within budget while still listed, so the list must shrink when the code does. The budget's own figures come from this test, not from lizard, which misreads TSX.
- [x] **Each check can fail.** Each of the three checks has a test that feeds it a known over-budget sample and expects the failure.
- [x] **The rubric names the rule.** A row `stays-in-budget` in `docs/rubric.md` states the two limits and the shrinking-exceptions rule. A person asked for these limits, so `rules-trace-to-a-mandate` holds.
- [x] **`make check` passes.** `make install` (or `make container-install`) picks up the new dev dependency.

## Edge cases

- **Stylesheets are outside the size limit.** `styles.css` (2,609 lines) and `ui/ui.css` (1,201) are over 1,111 lines but `.css` is not counted, so neither is an exception.
- **A function that can't sensibly be split.** No new exceptions can be added. A person can raise the limit in the rubric and the checks.

## Out of scope

- **Bringing the exceptions under budget.** Steps 2, 5 and 6 do that.

## Test plan

- Frontend: `budget.test.ts` and its failing-sample tests.
- Backend: `test_budget.py` and its failing-sample test; `make lint` with `C901` on.
- Outside `make check`: none.

## Deviations

- **Handed over before building: the size budget fails on day one.** The spec says `ui/ui.css` is 1,103 lines and that only `Phone.tsx`, `Console.test.tsx` and `Phone.test.tsx` reach 1,111 lines under `frontend/src`. Today `frontend/src/styles.css` is 2,609 lines and `frontend/src/ui/ui.css` is 1,201, and the size check covers `.css`. Building as written, the file-size criterion fails; listing the two files as exceptions changes the approved exception list, which no planned step empties. **Resolved by yassskitt on this PR: `.css` is left out of the size limit.** The criterion and edge case above are updated to match, and the exception list is unchanged. Also noted by the fact-check: `backend/premortems` is outside `test_budget.py`'s directories, though nothing there is over the limit today. Everything else in the spec checked out, including the four TypeScript scores and the Python `join` score of 18.
- **How exceptions are keyed.** The frontend's function exceptions are keyed `file:name` (for example `Console.tsx:PressDayConsole`), since a name alone needn't be unique across files; files are keyed by their path under `frontend/src`, and Python files by their path under `backend/`. A listed exception whose function or file no longer exists also fails, so the list can't keep a stale entry.
- **Methods are scored too.** Besides function declarations, function expressions and arrow functions, object and class methods are scored, as ESLint's rule does. None exist over the limit today.
- **`backend/premortems` is covered too.** The File size criterion names `pressday`, `accounts` and `config`; `test_budget.py` also reads `premortems`, an installed app, so the Goal's "no file of 1,111 lines or more" holds for every app. Nothing there is over the limit today.
