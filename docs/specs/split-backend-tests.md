# Spec: split the two largest backend test files (refactor step 2 of 8)

Issue: none · Depends on: complexity-budget · Builder: agent · Status: queued

**Summary.** The size budget covers test files too, and two backend test files are over it. `test_api.py` (1,845 lines) has collected the tests for creating press days, joining, rejoin codes, editions, confidence and writing notes. `test_correction.py` (1,186 lines) holds both The correction (08) and the corrected edition (10). This step splits them by subject, so each fits the budget and a test is found where its feature is. No test changes.

**Goal.** Every backend test file is under 1,111 lines, and a test for a feature lives in a file named for it.

## Acceptance criteria

- [ ] **`test_api.py` becomes files named by subject**, each under 1,111 lines:
  - `test_press_days.py`: creating, listing and opening press days, facilitator access, advance, the screen, and the CSRF tests for every write;
  - `test_join.py`: joining, late joiners, removal and emails;
  - `test_rejoin.py`: rejoin codes and locking;
  - `test_editions.py`: a phone's past editions;
  - `test_confidence.py`: the opening confidence rating;
  - `test_notes.py`: writing time, notes and moving them.

  A test that fits more than one subject goes where its first assertion's feature lives. `test_api.py` is deleted.
- [ ] **`test_correction.py` keeps 08.** The 10 tests (closing answers, the owner's call, printing and totals) move to `test_closing.py`.
- [ ] **Tests move, they don't change.** Every test keeps its name, body and assertions. A helper or fixture used by more than one new file moves to `pressday/conftest.py`. One used by a single file moves with its tests.
- [ ] **Same tests run.** The number of collected tests is the same before and after (`pytest --collect-only -q`).
- [ ] **The two backend exceptions leave the budget's list.**
- [ ] **`make check` passes.**

## Edge cases

- **Tests that patch a module.** A `monkeypatch` aimed at a name in `views` keeps its target; only the file it sits in changes.
- **Two files defining the same test name.** Not possible after the move: names are kept, and the old file is deleted.

## Out of scope

- **Frontend test files.** `Console.test.tsx` and `Phone.test.tsx` shrink as their tests move into the phase folders (steps 3–5).
- **Fixing deferred test findings.** Each is fixed in the step that moves its phase.

## Test plan

- Backend: the suite passes with the same test count. Review checks the move with `git diff --color-moved`.

## Deviations

- (none yet)
