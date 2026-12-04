# Spec: slice 4, on the record

**Summary.** The facilitator marks one contributor as the owner before sharing opens. In phase 05 contributors take turns in a fixed order with the owner last in every pass: on their turn, a phone picks one of its notes to share or passes, and the piece appears by name on the console and the shared screen. While waiting, a contributor can mark one of their notes "already said" against a piece someone shared; that note is kept on the record with the piece (decided Dec 4). Passes repeat until a whole pass shares nothing, and only then can the round end. When it does, every note neither shared nor marked is deleted and only its count is kept. The console gains two live checks: L2, which the facilitator records when the owner replies (this departs from the brief, since the tool can't hear the room), and L3, a phase over its time budget.

**Goal.** Everyone goes on the record in turn, the owner last, and what wasn't shared is gone.

A note is **available** while it is neither shared nor marked already said. Bad input is checked first (`400`), then unknown or someone else's things (`404`), then phase and turn (`409`).

## Acceptance criteria

- [x] **Owner.** `POST /api/press-days/<id>/owner/` with `{"contributor": id}` marks an active contributor as the owner, replacing any earlier choice, in phases 02–04; from 05 it returns `409`. Until an owner is marked, the console shows a Needed, "Mark the owner", and advancing from 04 returns `409`, so a press day needs at least one contributor to go on. Removing the owner un-marks them, and the Needed comes back if that happens before 05.
- [x] **Turn order.** Entering 05 fixes the order: contributors active then, in join order, the owner moved last. Each pass follows it. A contributor with no available notes is skipped. Someone who joins during 05 isn't in the order. Every state endpoint carries the order, the current speaker (or none), the pass number and a turn number, a counter that goes up on every share, pass, Next or skip.
- [x] **A turn.** Only the current speaker's phone shows "Your turn: pick one note to share", their available notes and "Pass". `POST /api/phone/turn/` with `{"turn": n, "note": id}` shares it, with `{"turn": n, "pass": true}` passes: both or neither of `note` and `pass`, or wrong types, `400`; an unknown or someone else's note `404`; a stale turn, someone else's turn, or a note that isn't available `409`. Console: the piece with the speaker's name and "Next speaker" as the accent action. `POST /api/press-days/<id>/turn/next/` with `{"turn": n}` moves on; before the speaker chose it counts as a pass; a stale turn returns `409`.
- [x] **End of the round.** After a pass in which nobody shared, there is no current speaker and the console says "Everyone has passed". Advancing from 05 returns `409` until then.
- [x] **Already said.** Outside their own turn, in 05, a contributor marks an available note against a shared piece with `POST /api/phone/notes/<id>/already-said/` and `{"piece": p}`, and undoes it with `DELETE` on the same path. An unknown or someone else's note, or an unknown piece, `404`; their own turn, outside 05, a note that isn't available (to mark) or isn't marked (to undo), or a piece that is their own, `409`. A marked note is on the record: the console shows it under the piece with its author's name, and the screen shows the piece with "Also said by n". The phone's "already said" list shows the contributor's marked notes with their pieces and Undo.
- [x] **Unshared notes deleted.** Advancing out of 05 deletes every available note, in the same transaction as the advance, and stores each contributor's count of deleted notes. The phone says "Unshared notes are deleted after the sharing round. Only the count is kept." throughout 05.
- [x] **Replies locked.** No phone in 05 has a write control other than share, pass and already said. The owner's phone outside their turn shows the order, "You go last" and the already-said list, as anyone's does.
- [x] **L2, owner replying.** In 05 the console has "Owner replied" (`POST /api/press-days/<id>/owner-replied/`; `409` outside 05). It logs a Note in live checks, "Owner replied during \<speaker\>'s turn", or "Owner replied between turns" when there's no current speaker, with the time; the facilitator can acknowledge it.
- [x] **L3, over time.** Every phase stores when it started. When a phase passes its budget (02 3 min, 03 1, 04 5, 05 15, 06b 7, 07 3, 08 15, 10 5; slices 8 and 9 add 06a and 09), the console shows a Note, "Over time: \<phase\> +n min", n in whole minutes rounded down, from 1. It goes at the advance, or at close in 10. (Close in 10 comes with slice 7; until then the Note in 10 stays. See Deviations.)
- [x] **Surfaces.** Screen: the current speaker and their piece, the order with the owner shown last and marked "Owner", and the pieces so far. Contributor names appear on the screen from 05, as speakers on the record: slice 1's no-names test covers 02–04. Slice 3's privacy test now covers available notes only.

## Edge cases

- A contributor removed during 05 leaves the order; if it was their turn, the turn moves on. Their available notes are deleted at the end of the round; their shared pieces and marked notes stay.
- Nobody has any notes: the first pass shares nothing and the round can end at once.
- A note marked already said against a piece whose speaker is later removed stays, with the piece.
- Two tabs of the same contributor choosing at once: the turn number makes the second `409`.

## Out of scope

- **Turn timers per speaker**: the brief times only the phase; L3 covers overrun.
- **Choosing the order**: join order with the owner last is the proposal; the brief only fixes the owner's place.
- **Hearing the owner speak**: the tool can't; L2 is the facilitator's button.

## Ledger and docs

"Retention policy" stays deferred: deleting unshared notes is the brief's rule, not a retention policy. `docs/architecture.md` adds the owner, turn, already-said and L2 endpoints and acknowledging a check. For the brief's author: L2 as the facilitator's button (a departure the plan lists), join order with the owner last, and ending the round only after a pass in which nobody shared are proposed here.

## Test plan

- **Backend (pytest):** owner mark, replace, `409` from 05, removed owner, advance refused without one; order with the owner last, empty-handed contributors skipped and late joiners left out; the turn number; turn: share, pass, each `400`/`404`/`409`, Next as a pass, stale Next, two at once; advance refused until a pass shares nothing; already said and undo with each refusal; deletion on advance, the counts, and marked and shared notes kept (rows checked, not only the API); L2 log, with and without a speaker; L3 with `timezone.now` patched, rounding, cleared at advance and at close.
- **Frontend (Vitest):** only the speaker's phone has share controls; no other write controls in 05; the owner's phone shows "You go last"; the screen shows the owner last; the console's Next, Everyone has passed and Owner replied; the already-said picker, list and Undo.
- **By hand:** a round on real phones through the tunnel, with one Chrome window for the console, the owner speaking last in two passes; 360 px with 44 px targets.

## Deviations

- **L3 at close in 10.** The spec says the over-time Note goes at the advance, or at close in 10. Nothing closes a press day yet: slice 7 adds the close. The Note goes at every advance, and in 10 it stays until slice 7's close clears it. `test_over_time_goes_at_the_advance` covers the advance; the close needs its own test in slice 7.
- **L3 under a minute.** The Note shows once a phase is at least one whole minute past its budget, so n starts at 1 as the spec says; under a minute over shows nothing.
- **A chosen turn waits for Next.** The spec doesn't say what follows a share or a pass. Both keep the speaker current, with their piece on the console and the screen, until the facilitator presses "Next speaker", so the facilitator sets the pace. "Next speaker" is the console's one accent action during the round; Advance is disabled until the round is over.
- **The phone's own id.** The phone's state gains `id`, so a phone can tell whether it is the current speaker and which pieces are its own.
- **"Join a different press day" stays.** The phone in 05 keeps the footer's "Join a different press day", as in every phase. It writes nothing to this press day, so the only write controls are share, pass, already said and Undo.
