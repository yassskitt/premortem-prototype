# Spec: the owner, the facilitator and the listed room on press day (press day step 3 of 3)

Issue: none · Depends on: press-day-owner · Builder: agent · Status: built

**Summary.** Three P2 gaps from the Press day review were left open because the app didn't know who the owner and facilitator were, or who was expected. A press day made from a pre-mortem now knows all three. The shared screen's join card and the phone's story brief name the owner and the facilitator (designs `ShareJoin`, `PhoneBrief`), and the brief shows whether the owner agreed to the pledge. The console's arrivals flag anyone who joined with the code but isn't on the owner's room list, with "Admit" beside "Remove" (design `Lobby`).

**Goal.** In 02 the room sees who owns the plan and who runs the session, and the facilitator spots anyone who wasn't invited.

## Assumptions

- **An exception to the no-names rule (a rule change).** Slice 1 keeps every contributor's name off the shared screen in 02–04. On press day the owner is a contributor (`press-day-owner`), so naming the owner on the screen breaks that rule for one person. This spec makes that exception, as the design does and as `owner-pledge` promised ("On every phone, before the headline"). The name shown is the plan's owner from the pre-mortem, whether or not they have joined, so it says nothing about who is here. The facilitator isn't a contributor. Every other name, and the arrivals, stay off the screen.
- The owner's name on the screen and the brief is the pre-mortem's owner's account name (`first_name`), not the name the owner types when joining. It shows from 02, whether or not the owner has joined yet.
- A joiner counts as listed when their name, or its first word, matches a room-list name or its first word, case-insensitively, as `contributors-roles`' R2 matches. The owner never counts as unlisted.
- "Admit" only clears the flag. Unlisted joiners are in the room meanwhile, as everyone is today, and "Remove" works as it does now.

## Acceptance criteria

- [x] **States.** For a press day with a `pre_mortem`, the screen and phone states in 02–04 gain `plan_owner_name` (the owner's account name) and `facilitator_name` (from `press-day-proofs`). The phone state also gains `owner_pledged` (bool), and the console state gains `unlisted` (bool) on each contributor. Press days without a pre-mortem carry `null`s and `false`. The key allow-lists (`test_api.py`'s per-surface lists, or their split successors) add these keys to those surfaces. The name is `plan_owner_name`, not `owner_name`, so it doesn't collide with `gaps-10`'s `closing.owner_name`. The value test `test_screen_shows_the_room_without_names` (or its successor) is extended: in 02–04 the screen carries no contributor's name except a `plan_owner_name` equal to the account name.
- [x] **Admit.** `POST /api/press-days/<id>/contributors/<cid>/admit/` sets a new `Seat.admitted` (bool, default false; one new migration) and returns the console state. `unlisted` is false once admitted. It answers `404` for another press day's contributor, and `409` after print. CSRF is required, through the existing facilitator check.
- [x] **Shared screen, 02.** The join card shows "Owner" and the owner's name, and "Facilitated by {facilitator name}", as `ShareJoin.md`'s copy places them. With `null`s, the block is not shown.
- [x] **Phone brief, 02.** Under "Success looks like", the row "Owner {owner name}" · "Facilitator {facilitator name}" (`PhoneBrief.md`). Below it, "Has agreed to go last and not to rebut." when `owner_pledged` (the pledge preview's line from `owner-pledge`). With `null`s, nothing.
- [x] **Console arrivals.** An `unlisted` contributor shows "{name} joined with the code but isn't a listed contributor." with "Admit" and "Remove" (`Lobby.md`). Admitting removes the line.
- [x] **The gap list.** The three rows (Lobby "Admit", ShareJoin owner/facilitator block, PhoneBrief owner/facilitator row) are ticked with a note of what was built.
- [ ] **Both themes and 360 px.**

## Edge cases

- **A listed person joins under a nickname.** They are flagged, and the facilitator admits them.
- **Two listed people share a first name.** A joiner with that first name counts as listed.
- **Looking back at 02 after print.** Seats are deleted at print, so `unlisted` is false and no unlisted lines show.

## Out of scope

- **"5/6 here" and "N of 6 here" with avatars:** P3 rows; they stay on the gap list.
- **The join form's session subtitle:** P3, and it needs a lookup by code before joining.
- **Holding unlisted joiners out until admitted:** the design doesn't block on it, and late joiners already have a let-in step.

## Test plan

- **Backend (pytest):** the new state fields with and without a pre-mortem; the screen still refuses contributor names in 02–04; matching (full name, first word, case); the owner never unlisted; admit, its `404`, `409` and CSRF.
- **Frontend (Vitest):** the screen block, the brief row and the pledge line, and their absence with `null`s; the console's unlisted line and Admit.
- **Outside `make check`:** on staging, a press day from a pre-mortem with one listed and one unlisted joiner, against `ShareJoin`, `PhoneBrief` and `Lobby` screenshots.

## Deviations

- **Matching.** The Assumptions cite `contributors-roles`' R2, but R2 matches whole names only. The rule built is the one the Assumptions spell out: the joiner's name or its first word against each room-list name or its first word, ignoring case (`is_listed` in `pressday/views/joining.py`).
- **"The owner never counts as unlisted."** The owner is whoever is marked as the owner, or anyone who joined with the pre-mortem owner's account email, so an owner who joins late isn't flagged while waiting to be let in.
- **States.** `plan_owner_name` and `facilitator_name` carry their values in every phase, not only 02–04; only 02 shows them. A press day from a pre-mortem always has a facilitator name, as the invite requires one, so the empty string never needs to become `null`.
- **The allow-lists** are `STATE_FIELDS` in `backend/pressday/conftest.py`, not lists in `test_api.py`. The screen's value test for a press day from a pre-mortem is a new test beside the hand-made one, `test_the_screen_names_only_the_plans_owner_whoever_is_here` in `backend/premortems/test_press_day_names.py`, as `test_screen_shows_the_room_without_names` runs on a press day made by hand, which now carries `null`s.
- **CSRF** is Django's middleware, checked for the new route by the existing sweep, `test_every_api_write_needs_a_csrf_token`, which reaches every route.
- **Demo.** The demo makes its press day by hand on the console, with no pre-mortem, so it can't show these names or the flag, as for `press-day-owner`.
- **Both themes and 360 px** stays unticked: the new styles take every colour from the tokens (checked by `styles.test.ts`); the layout needs a look on staging against `ShareJoin`, `PhoneBrief` and `Lobby`, with the test plan's check outside `make check`.
