# Spec: let a late joiner in, and catch them up

Issue: none · Depends on: design-live-checks-banner · Builder: agent · Status: built

**Summary.** Today anyone who joins after phase 02 is in at once, and the console only notes it (L1 · Joined late · Acknowledge). The prototype makes L1 a decision: "<name> is waiting to join", with "Let <name> in" and "Not now". Once let in, the phone shows a 30-second catch-up (the story, the headline, the missed opening confidence, what comes next) with one action, "I'm caught up". A contributor who rejoins with their rejoin code gets the same catch-up. This takes gap-list lines 56–59 (the phone) and 198 (the console's L1 actions).

**Goal.** A late joiner waits until the facilitator lets them in, then catches up on their phone before writing; the facilitator decides from the L1 check when they join.

## Assumptions

- Late joiners wait to be let in, in every phase after 02. The prototype marks L1 "Phases 02–05"; the app's 02 joiners are on time, and one rule for every later phase is simpler than letting 06b–08 joiners straight in; "let in" reuses the seat's `late_acknowledged` flag and the existing `…/contributors/<id>/acknowledge/` endpoint, so there is no migration and no new endpoint.
- "Not now" is console-only: it hides that person's L1 check until the live phase changes, then it comes back. Nothing is stored and the phone keeps waiting.
- The catch-up shows only in 03, and in 04 while writing time is left: the prototype draws only that moment, and later phases have their own screens.
- "I'm caught up" is remembered for the page's life only, so a reload or rejoin shows the catch-up again, as "Reconnecting brings you back here" promises.
- Prototype copy made true and general: "Kitt" → "The facilitator"; "her" → "them"; "the next pass" → "the round" (someone let in before 05 is in the order from its start); "Your closing rating and every reason you write still count" drops the closing rating (only those who answered at the start are asked it again); "After 3 minutes" becomes "Halfway through", since the prompt comes at half of `WRITING_SECONDS`.

## Acceptance criteria

- [x] **Backend · waiting.** A contributor who joined after 02 and hasn't been let in is waiting. A joined phone's state gains `joined_late` and `waiting` (both booleans, always present; `waiting` is false once printed; the removed state keeps its one key). Every `_phone_write` endpoint refuses a waiting contributor with `409` `{"error": "Wait for the facilitator to let you in."}`.
- [x] **Backend · not in the room yet.** A waiting contributor is left out of the sharing round's order when 05 starts, out of the votes owed in 07, out of `said_of` at the close, and out of `here` on the console and shared screen. Marking a waiting contributor as the press day's owner (`POST …/owner/`) is refused with `409` `{"error": "Let them in first."}`. Once let in, each counts as today.
- [x] **Phone · waiting:** the phone shows "You're on the list, <name>." and "The facilitator will let you in." and no write controls.
- [x] **Phone · catch-up [line 56]:** once let in, in 03 (or 04 with writing time left), the phone shows the kicker "Late edition · <name>", the title "You're in, <name>." and the standfirst "The facilitator has just read the headline. Here's the 30-second catch-up." (in 04: "Off the record has started. Here's the 30-second catch-up.").
- [x] **Phone · checklist [line 57]:** "The story" with the decision's name and a "Read" button that shows the story; "The headline" with the failure headline in a paper box; "Opening confidence" with "Missed. That's fine. Every reason you write still counts." (a rejoining contributor who sealed it sees "Sealed." instead).
- [x] **Phone · next [line 58]:** in 03, "Next · Off the record" and "When the facilitator starts Off the record, write every reason it failed, alone and without talking. Halfway through you'll get a prompt about what *we* did."; in 04, "Now · Off the record" and the fixed sentence "Alone, in silence, write every reason it failed." Then "I'm caught up", the screen's one accent button, which shows the phase's own screen.
- [x] **Phone · footer [line 59]:** "If you drop" and "Reconnecting brings you back here with your list intact."
- [x] **Phone · rejoin:** a contributor who rejoins with their rejoin code in 03 or 04 (writing time left) sees the same catch-up, without the "Late edition" kicker if they joined on time.
- [x] **Console · L1 [line 198]:** each waiting contributor is an L1 check in the live-checks banner: "<name> is waiting to join", the explainer, as the row's hint, and two buttons, as the prototype draws them: `solid` "Let <name> in" (calls acknowledge; the check is gone) and `secondary` "Not now". A check hidden by "Not now" isn't counted in the banner's "N more after this", and if it was the only one open the banner isn't shown. The explainer in 03, and 04 with writing time left: "Missed the confidence rating before. Joining now adds them to the round on the record."; after that: "Missed the confidence rating and Off the record. Joining now lets them follow from here."
- [x] Lines 56, 57, 58, 59 and 198 are ticked `[x]` in `gap-list.md`.

## Edge cases

- **Acknowledge on someone already let in, or on time:** let in twice is a no-op `200`; on time stays `400` as today.
- **Let in during 05 or later:** no notes and writing closed, so they get no turn; the explainer promises only that they can follow. Let in after 07's reveal, they owe no votes, as today.
- **Removed while waiting:** removal works as today; their phone shows the removed message.
- **Two waiting at once:** one L1 check each; the banner's order decides which shows.
- **Phone polling:** the waiting screen turns into the catch-up on the next poll after "Let in", with no reload.
- **360 px, both themes:** checklist rows and buttons wrap; every button is at least 44 px tall.

## Out of scope

- **The masthead's phase label, initials badge and "You: <name>" line:** masthead changes shared by every phone screen (line 55 is the phase kicker); a later phone pass.
- **Catch-up in 05 and later:** no prototype screen; those phases' own screens already say what to do.
- **A server-side "Not now" or an "Admit" in the roster:** the Lobby's unlisted-joiner "Admit" is line 18's own row.
- **The banner itself, its order and the other checks (L2–L4):** `design-live-checks-banner` and later slices.
- **Renaming `late_acknowledged` or the endpoint:** churn with no behaviour change.

## Test plan

- **Backend (`test_api.py`, `test_round.py`, `test_vote.py`, `test_correction.py`):** waiting joiner's writes refused with the error body; phone state's two new keys; let in, then writes accepted; waiting joiner left out of the round order, votes owed, `said_of` and `here`; owner choice refused; repeat let-in is `200`. `STATE_FIELDS` gains the two keys. Existing tests where someone joins after 02 and then writes or is counted (e.g. `test_a_late_joiner_in_04_writes_until_time_is_up`, `test_the_console_counts_notes_per_contributor`, `test_a_late_joiner_during_07_owes_votes_before_the_reveal`) let the joiner in first.
- **Frontend (`Phone.test.tsx`, `Console.test.tsx`):** waiting screen; catch-up text in 03 and 04 and its absence in 05 and for an on-time contributor who didn't rejoin; "Read" shows the story; "I'm caught up" shows the phase screen; one accent button; L1 text and explainer per phase; "Let in" calls acknowledge; "Not now" hides the check until the phase changes.
- **Outside `make check`:** a walk through `make demo` with a late joiner at 360 px in both themes.

## Deviations

- **Phone · rejoin:** the spec says a rejoin with the rejoin code in 03 or 04 shows the catch-up. Built so: the phone shows it when this browser took the place back with the code while the phase is 03, or 04 with writing time left. Nothing on the server records a rejoin, so an on-time contributor who rejoined and then reloads doesn't see it again. A late joiner sees it again on every reload, as the assumptions say.
- **Catch-up and waiting screens:** both keep the phone's usual footer: the rejoin code, "Join a different press day" and the editions button. The rejoin code is what "Reconnecting brings you back here" depends on. All of these are secondary buttons, so "I'm caught up" is still the screen's one accent button.
- **Outside `make check`:** the 360 px walk through `make demo` in both themes, with a late joiner, is left for the person. CSS rows and the L1 actions wrap, and every button keeps the 44 px minimum height `ae-btn` already sets.
