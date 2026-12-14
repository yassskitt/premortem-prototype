# Spec: split the two largest backend test files (refactor step 2 of 8)

Issue: none · Depends on: complexity-budget · Builder: agent · Status: built

**Summary.** The size budget covers test files too, and two backend test files are over it. `test_api.py` (1,845 lines) has collected the tests for creating press days, joining, rejoin codes, editions, confidence and writing notes. `test_correction.py` (1,186 lines) holds both The correction (08) and the corrected edition (10). This step splits them by subject, so each fits the budget and a test is found where its feature is. No test changes.

**Goal.** Every backend test file is under 1,111 lines, and a test for a feature lives in a file named for it.

## Acceptance criteria

- [x] **`test_api.py` becomes files named by subject**, each under 1,111 lines:
  - `test_press_days.py`: creating, listing and opening press days, facilitator access, advance, the screen, and the CSRF tests for every write;
  - `test_join.py`: joining, late joiners, removal and emails;
  - `test_rejoin.py`: rejoin codes and locking;
  - `test_editions.py`: a phone's past editions;
  - `test_confidence.py`: the opening confidence rating;
  - `test_notes.py`: writing time, notes and moving them.

  A test that fits more than one subject goes where its first assertion's feature lives. `test_api.py` is deleted.
- [x] **`test_correction.py` keeps 08.** The 10 tests (closing answers, the owner's call, printing and totals) move to `test_closing.py`.
- [x] **Tests move, they don't change.** Every test keeps its name, body and assertions. A helper or fixture used by more than one new file moves to `pressday/conftest.py`. One used by a single file moves with its tests.
- [x] **Same tests run.** The number of collected tests is the same before and after (`pytest --collect-only -q`).
- [x] **The two backend exceptions leave the budget's list.**
- [x] **`make check` passes.**

## Edge cases

- **Tests that patch a module.** A `monkeypatch` aimed at a name in `views` keeps its target; only the file it sits in changes.
- **Two files defining the same test name.** Not possible after the move: names are kept, and the old file is deleted.

## Out of scope

- **Frontend test files.** `Console.test.tsx` and `Phone.test.tsx` shrink as their tests move into the phase folders (steps 3–5).
- **Fixing deferred test findings.** Each is fixed in the step that moves its phase.

## Test plan

- Backend: the suite passes with the same test count. Review checks the move with `git diff --color-moved`.

## Deviations

- **Shared helpers have more importers than the new files.** `test_round.py`, `test_board.py`, `test_vote.py`, `test_session.py` and `test_migrations.py` imported `post`, `join`, `add`, `seal` and others from `test_api.py`. Those helpers moved to `pressday/conftest.py` too, and the five files now import them from there. Only their import lines changed.
- **The privacy test and its allow-lists.** The spec names no file for the Privacy section. `test_no_state_endpoint_shows_another_persons_confidence_or_unshared_notes` went to `test_confidence.py`, where its title's subject is. `keys` and `STATE_FIELDS` went to `conftest.py`, because `test_closing.py` uses them too. `ROUND_FIELDS` went with the test.
- **Which CSRF tests.** "The CSRF tests for every write" was read as all three CSRF tests in `test_api.py`. That includes `test_phone_writes_need_a_csrf_token` and `test_a_move_needs_a_csrf_token`, so all three are in `test_press_days.py`, and the note fixtures they use (`writing`, `three_notes`) are in `conftest.py`.
- **Tests filed by their first assertion.** `test_joining_a_printed_press_day_is_not_found` and `test_only_the_console_carries_contributors_emails` went to `test_join.py`, and `test_a_browser_cut_off_by_a_rejoin_cannot_write` to `test_rejoin.py`.
- **The 08/10 line.** Everything in `test_correction.py` from "Closing answers" on moved to `test_closing.py`: "Private values", "Who may" and "The record at print" are 10's or straddle print. That includes six tests that use the 08 `correcting` fixture, such as the ones about the phase log and printing an accepted risk.
- **The correction rooms stay in `test_correction.py`.** Both files use the `Correcting` and `Closing` classes. `conftest.py` can't import them at the top, because their modules (`test_vote.py`, `test_round.py`) import `conftest.py`. So the classes stay in `test_correction.py`. The shared fixtures (`empty`, `correcting`, `closing`) moved to `conftest.py` and import their class inside the fixture body. Those three fixture bodies are the only moved code that changed. `test_closing.py` imports `Closing` for a type hint. Ruff flags a fixture imported into a test module (F811), so the fixtures couldn't stay put and be imported.
- **Ruff on `conftest.py`.** `pyproject.toml` gives `**/conftest.py` the same `S101`/`S105`/`S106` ignores as test files, since the moved helpers assert and hold the test password.
- **Docs.** The single-test example in `README.md` and the privacy-test locations in `docs/architecture.md` now name the new files. `CLAUDE.md` still shows `pressday/test_api.py -k <name>` as its single-test example. It is human-owned, so a person needs to update it, for example to `pressday/test_press_days.py`.
