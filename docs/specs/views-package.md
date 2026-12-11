# Spec: split views.py by job (step 1 of 4)

Issue: none · Depends on: none · Builder: agent · Status: queued

**Summary.** `pressday/views.py` becomes a `pressday/views/` package. The code moves into modules named for their job: who is calling, the press day's life, each phase's rules, and what each screen may see. Nothing a user, phone or screen sees changes, and no route or response changes. This step comes first so the next three (live session tables, the record at print, contributors by email) each land in the module for their job. The design is "Proposed organisation" in the application architecture doc.

**Goal.** A developer can find, and a reviewer can check, every privacy decision in one module, and each phase's rules in their own.

## Acceptance criteria

- [ ] **Layers.** The package has these modules, and each imports only from modules listed before it. There are no import cycles and no imports inside functions to dodge one.
  1. `common.py`: constants, `_error`, the input parsers, `_phase`, `_seconds_left`, `_over_time`, `_active`, `_reached`, `_locked`.
  2. `access.py`: `_signed_in`, `_own_press_day`, the browser's contributor (`_this_browsers_contributor`, `MOVED`, `_hold`, the session keys), `_phone_write`.
  3. `phases/round.py`, `phases/board.py`, `phases/vote.py`, `phases/correction.py`, `phases/closing.py`: each phase's rules, meaning its queries, changes and refusals. For example, `_start_round` and `_delete_unshared` go in round; `_build_board`, `_take_version` and `_cut_title` in board; `_standing` and `_ballots` in vote; `_top_items` and `_missing` in correction; `_totals`, `_average` and `MIN_FOR_TOTAL` in closing. They take no request. They may return an `_error` response to refuse, as `_take_version` and `_writing_closed` do today. Later phases may import earlier ones; board already uses round's `_pieces`, and vote uses board's `_board_items`.
  4. `projections.py`: what each surface sees. That is `_round`, `_board`, `_vote`, `_correction`, `_closing`, `_open_question`, `_notes_written`, `_prompt_at_seconds_left`, `_console_state`, `_phone_state`, `_summary`, and the screen's state.
  5. `lifecycle.py`: routes for the press day's life. These are list and create, detail, advance, owner, close, join with `_rejoin` (which returns phone state), the phone and screen GETs, remove, acknowledge, rejoin code with `_contributor_action` and its three changes, and `app_page`.
  6. `actions.py`: routes for what happens inside a phase. These are next speaker, owner replied, acknowledge reply, merge, board item, split, ask, reveal, tie-break, correction item, working, and every phone write.
- [ ] **Placement rule for the rest.** A helper that only parses or answers for one route sits beside that route (`_turn_number`, `_board_number`, `_version`, `_board_reply`, `_confidence`, `_note_text`, `_ballot`, and the `*_ERROR` constants). A helper used across layers goes in the earliest layer that needs it.
- [ ] **Routes unchanged.** `views/__init__.py` re-exports every route `urls.py` names, including `remove`, `acknowledge` and `rejoin_code`, which are assignments rather than defs. So `config/urls.py` still reads `pressday.<name>` and is not edited.
- [ ] **Code moves, it doesn't change.** Every function keeps its name, signature, body and docstring. The only edits are imports, and calls that reach a helper through another module. One exception: the dict the `screen` route builds inline moves, unchanged, into `_screen_state(press_day)` in `projections.py`, and `screen` returns `JsonResponse(_screen_state(press_day))`.
- [ ] **Tests unchanged, bar where they reach into `views`.** No assertion or fixture changes. The only edits are:
  - imports;
  - test bodies that read a private name off `views` (`views._ballot`, `views.REJOIN_CODE_KEY` and the like, in `test_api.py`, `test_board.py`, `test_correction.py` and `test_vote.py`), which now read it from the module that defines it;
  - the eleven patches: ten `monkeypatch.setattr(views, ...)` calls and one `mock.patch.object(views, "_confidence", ...)` in `test_api.py`. Each moves to the module where the patched name is looked up when the code runs;
  - `test_migrations.py`, which imports `CONTRIBUTOR_KEY` from `access`.

  `__init__` re-exports routes only, because a patch through a re-export wouldn't reach the caller.
- [ ] **`make check` passes.**

## Edge cases

- **A patch that no longer takes effect.** If a test patches a helper on one module while the caller looks it up on another, the race it simulates silently stops happening. Each of the eleven patched tests is checked to still fail when its patch is made a no-op.
- **Tunnel allowlist.** `config/tunnel.py` matches paths, not modules, so it is unaffected.

## Out of scope

- **Any behaviour, schema or frontend change.** Those are steps 2–4.
- **Splitting `Console.tsx` and `Phone.tsx`.** The application doc notes the early phases have no frontend home, but nothing in steps 2–4 needs that.
- **Renaming the private helpers** to drop their leading underscore now they cross modules. That would make the diff harder to read as a pure move.

## Test plan

- Backend: the whole existing suite passes with only the edits above. The review checks the diff by moving the old and new code side by side (`git diff --color-moved`).
- Mutation check for the eleven patched tests: with `PYTHONDONTWRITEBYTECODE=1`, make each patch a no-op and confirm the test fails, then restore it.
- Frontend: untouched; `make check` runs it unchanged.
- Outside `make check`: `make demo` plays a press day through, as a smoke test of the routes.

## Deviations

- (none yet)
