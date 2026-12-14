# Spec: the owner, the facilitator and the listed room on press day (press day step 3 of 3)

Issue: none · Depends on: press-day-owner · Builder: agent · Status: queued

**Summary.** Three P2 gaps from the Press day review were left open because the app didn't know who the owner and facilitator were, or who was expected. A press day made from a pre-mortem now knows all three. The shared screen's join card and the phone's story brief name the owner and the facilitator (designs `ShareJoin`, `PhoneBrief`), and the brief shows whether the owner agreed to the pledge. The console's arrivals flag anyone who joined with the code but isn't on the owner's room list, with "Admit" beside "Remove" (design `Lobby`).

**Goal.** In 02 the room sees who owns the plan and who runs the session, and the facilitator spots anyone who wasn't invited.

## Assumptions

- **An exception to the no-names rule (a rule change).** Slice 1 keeps every contributor's name off the shared screen in 02–04. On press day the owner is a contributor (`press-day-owner`), so naming the owner on the screen breaks that rule for one person. This spec makes that exception, as the design does and as `owner-pledge` promised ("On every phone, before the headline"). The name shown is the plan's owner from the pre-mortem, whether or not they have joined, so it says nothing about who is here. The facilitator isn't a contributor. Every other name, and the arrivals, stay off the screen.
- The owner's name on the screen and the brief is the pre-mortem's owner's account name (`first_name`), not the name the owner types when joining. It shows from 02, whether or not the owner has joined yet.
- A joiner counts as listed when their name, or its first word, matches a room-list name or its first word, case-insensitively, as `contributors-roles`' R2 matches. The owner never counts as unlisted.
- "Admit" only clears the flag. Unlisted joiners are in the room meanwhile, as everyone is today, and "Remove" works as it does now.

## Acceptance criteria

- [ ] **States.** For a press day with a `pre_mortem`, the screen and phone states in 02–04 gain `plan_owner_name` (the owner's account name) and `facilitator_name` (from `press-day-proofs`). The phone state also gains `owner_pledged` (bool), and the console state gains `unlisted` (bool) on each contributor. Press days without a pre-mortem carry `null`s and `false`. The key allow-lists (`test_api.py`'s per-surface lists, or their split successors) add these keys to those surfaces. The name is `plan_owner_name`, not `owner_name`, so it doesn't collide with `gaps-10`'s `closing.owner_name`. The value test `test_screen_shows_the_room_without_names` (or its successor) is extended: in 02–04 the screen carries no contributor's name except a `plan_owner_name` equal to the account name.
- [ ] **Admit.** `POST /api/press-days/<id>/contributors/<cid>/admit/` sets a new `Seat.admitted` (bool, default false; one new migration) and returns the console state. `unlisted` is false once admitted. It answers `404` for another press day's contributor, and `409` after print. CSRF is required, through the existing facilitator check.
- [ ] **Shared screen, 02.** The join card shows "Owner" and the owner's name, and "Facilitated by {facilitator name}", as `ShareJoin.md`'s copy places them. With `null`s, the block is not shown.
- [ ] **Phone brief, 02.** Under "Success looks like", the row "Owner {owner name}" · "Facilitator {facilitator name}" (`PhoneBrief.md`). Below it, "Has agreed to go last and not to rebut." when `owner_pledged` (the pledge preview's line from `owner-pledge`). With `null`s, nothing.
- [ ] **Console arrivals.** An `unlisted` contributor shows "{name} joined with the code but isn't a listed contributor." with "Admit" and "Remove" (`Lobby.md`). Admitting removes the line.
- [ ] **The gap list.** The three rows (Lobby "Admit", ShareJoin owner/facilitator block, PhoneBrief owner/facilitator row) are ticked with a note of what was built.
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

- (none yet)
