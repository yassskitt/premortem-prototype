# Spec: slice 9, the other ending

**Summary.** An optional phase, 09, after the correction is locked. When the facilitator leaves 08, the console offers two ways on: "The other ending", or straight to the corrected edition. In the other ending the shared screen prints the same edition date with "\<decision name\> works", and each phone has two minutes to write privately what made it work. When the time is up, the reasons appear on every surface together, without names. The budgets add up to 57 minutes without 09 and 60 with it, so 09 is for a room that's ahead of time. Then the press day goes on to the corrected edition as before.

**Goal.** A room with time left can imagine the decision succeeding, after it has planned against the failure.

## Acceptance criteria

- [ ] **Optional.** Advancing from 08 requires `next`, `"09"` or `"10"`; a missing or other `next` returns `400`, checked before L4's `409`. From any other phase `next` is optional and, if sent, must name the one next phase, or `400`. In 08 the console's Advance becomes two buttons, "The other ending" and "Go to the corrected edition", which send `"next": "09"` and `"next": "10"`. The track is 01 (skipped), 02, 03, 04, 05, 06a, 06b, 07, 08, 09, 10, with 09 marked "optional" and shown as skipped when the press day went straight to 10.
- [ ] **Only after the correction is locked.** Advancing from 08 is already refused until every top item is complete (slice 7, L4), and leaving 08 locks the correction, so 09 can only open on a locked correction.
- [ ] **The headline.** Screen: masthead, the same edition date, and "\<decision name\> works" in Fraunces 800–900 in ink, not accent (accent stays for the failure headline), with the line "It's \<Month\>. It worked. Each of you may hold a piece of why." Phone: the same headline, then "Write what made it work". Console: the line and the headline in the read-aloud box.
- [ ] **Writing.** Two minutes from the advance, with `seconds_left` from the server as in 04. `POST /api/phone/other-ending/` adds a reason (1–280 characters, trimmed; else `400`); `PATCH` and `DELETE /api/phone/other-ending/<id>/` change or remove the contributor's own (another's returns `404`); any write after time or outside 09 returns `409`. The console shows the countdown and the room's total count of reasons, not a count per person, and its Advance is disabled with "Writing time isn't over"; the screen shows the countdown and "Alone, in silence".
- [ ] **Shown together, without names.** While time runs, no endpoint but the author's phone carries a reason's text. When time is up, every state endpoint in 09 carries all reasons as text only (no id, author or time), in an order fixed by a random key given to each reason when it's written, so it's the same on every poll and surface; the console, phones and screen show them under "What made it work". Before time is up, a removed contributor's reasons are left out (nobody but the author sees the text then, so nothing shows). Once time is up, the list is shown as it stands and stays as it is: removing a contributor then keeps their reasons, so the facilitator can't learn who wrote which by watching one vanish (as slice 7 keeps a removed contributor's answers in the totals). Advancing from 09 before time is up returns `409`. In 10 the reasons drop out of every state endpoint.
- [ ] **Corrected edition.** Slice 7's edition is unchanged, whether or not 09 ran. L3 gives 09 a 3-minute budget: two to write, one to read.

## Edge cases

- Nobody writes anything: the screen shows "What made it work" with "No reasons written".
- A contributor who joins during 09 can write until time is up.
- A reason that names its author in its own text is shown as written; the app hides authorship, not content.
- Two console tabs choosing different next phases at once: the conditional advance from slice 1 lets the first win; the second gets `409`.

## Out of scope

- **Grouping, voting on or correcting the reasons**: the brief's phase is a single writing step; it feeds nothing later.
- **Keeping the reasons out of the shared record**: they're shown to the room by design; without names, they carry no individual's position.
- **Making 09 required or reorderable**: the brief makes it optional and places it after the correction.

## Ledger and docs

No ledger triggers. `docs/architecture.md` adds 09 and the two-way advance from 08. For the brief's author: two minutes of writing in a 3-minute budget, anonymous reasons shown together, "\<decision name\> works" in headline type (the brief keeps that type for the failure and correction headlines), and the line "It's \<Month\>. It worked. Each of you may hold a piece of why." are proposed here; the brief gives this phase no time or text.

## Test plan

- **Backend (pytest):** both ways out of 08, a missing or bad `next` (`400` before L4's `409`), `next` from other phases; 09 only from 08; reasons add, change, delete, each `409`; no text before time is up, anywhere but the author's phone; shown after as text only, the same order on every poll, a contributor removed before time is up has theirs left out, removing a contributor after time is up leaves the list unchanged, gone in 10; advance refused before time; the corrected edition unchanged with and without 09.
- **Frontend (Vitest, fake timers):** the console's two-way choice; the headline and line; writing closed at 0 and Advance disabled until then; reasons shown without names; the track's optional and skipped marks.
- **By hand:** a press day through 09 and one that skips it, on phones through the tunnel.

## Deviations

- (none yet)
