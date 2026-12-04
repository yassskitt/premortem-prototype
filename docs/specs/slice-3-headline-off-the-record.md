# Spec: slice 3, the headline and off the record

**Summary.** In phase 02 each contributor answers one private question, how confident they are that the decision will succeed, and the console sees only how many have answered. Phase 03 puts the headline on every surface, under the masthead and edition date on the shared screen: "\<decision name\> fails", with the fixed line "It's \<Month\>. It failed. Each of you may hold a piece of why.", the month taken from the edition date. Phase 04 is off the record: five minutes in which each phone writes private notes, one reason per note, with a prompt half-way about what "we" did. Sharing can't open until the time is up. Nobody but the author sees an unshared note's text, and a phone that reloads keeps its notes.

**Goal.** The room answers privately, hears the headline, and writes every reason it failed, alone, before anything is shared.

Phone endpoints act on the press day this browser joined (slice 1's session) and sit under `/api/phone/`, beside slice 1's phone state. A browser with no active contributor gets `404` on every `/api/phone/` endpoint. Bad input is checked first (`400`), then phase and timing (`409`).

## Acceptance criteria

- [x] **Confidence (02).** The phone asks "How confident are you that \<decision name\> will succeed?" on a 1–5 scale (1 "Not at all", 5 "Very"), with "Nobody sees your number. The room sees only the total." `POST /api/phone/confidence/` with `{"confidence": n}` seals it: `201`. Anything but a JSON integer 1–5 returns `400` (`true`, `3.0`, `"3"`, `0`, `6` and a missing field included). A second answer, or one outside 02, returns `409`; late joiners (L1) join after 02, so the phone doesn't ask them. The answer is stored on the contributor, not the browser.
- [x] **Sealed count.** The console shows "Confidence sealed: n of m" (m is active contributors who joined in 02). No state endpoint carries an individual's confidence except that person's own phone, which shows only "Sealed".
- [x] **Headline (03).** Screen: the masthead, the edition date and the headline "\<decision name\> fails" in the failure-headline style (Fraunces 800–900, accent). Phone: the headline, then "Listen to the facilitator". Console: a read-aloud script in a paper box: the fixed line, then the headline. The month is the English name of the month in the edition date's `YYYY-MM-DD` text, read without a time zone, so the 1st of a month never shows the month before.
- [x] **Writing time (04).** Advancing into 04 stores when it started. Writing is open while `now < started_at + 300 s`. Every state endpoint carries `seconds_left`: in 04 the remaining time rounded up to a whole second, 0 once closed; in every other phase `null`. Screen: a countdown and "Alone, in silence". Console: the countdown, notes written per contributor (counts only) and, from half-way, the cue "Read the prompt aloud".
- [x] **Notes.** The phone shows "Alone, in silence, write every reason it failed." and numbered notes, newest last. `POST /api/phone/notes/` with `{"text": "…"}` adds one: 1–280 characters, counted as Python counts them (code points) after `str.strip()`, else `400`. `PATCH` and `DELETE /api/phone/notes/<id>/` change or remove the contributor's own; another's or an unknown note returns `404`. Outside 04, or once writing has closed, every note write returns `409`. At 0 the phone disables adding and editing and shows "Writing time is over". The phone's off-the-record card, in a paper box at the bottom, says "Unshared notes are deleted after the sharing round. Only the count is kept."
- [x] **Mid-way prompt.** From 2½ minutes left, the phone shows "Now: what did we do, or not do, that let it fail?" above the notes.
- [x] **Off the record first.** Advancing from 04 returns `409` while writing is open, and the console's Advance is disabled with "Writing time isn't over". There is no way to end it early.
- [x] **Rejoin.** A phone that reloads in 04 shows its notes and the time left.
- [x] **Privacy.** No state endpoint but the author's phone carries the text of an unshared note, and none but a contributor's own phone carries that contributor's confidence. A test asserts this over every endpoint in 02–04; slice 4 extends it as notes are shared.

## Edge cases

- A contributor who joins during 04 can write until time is up; one who joins at 05 or later has no notes.
- A contributor removed in 04 keeps their notes in the database until the sharing round ends (slice 4 deletes unshared notes); nobody sees them.
- Two tabs on one phone writing at once each add their own note; both appear.
- A note write sent just before 0 and arriving after writing closed gets `409`; the phone keeps the text in its field and says "Writing time is over".

## Out of scope

- **Showing confidence totals**: slice 7, at the corrected edition.
- **L3, a phase over its time budget**: slice 4. Writing time can't run over, but phase 04 can, if the facilitator doesn't advance.
- **Facilitator-set timings**: the plan keeps the brief's fixed defaults.
- **A read-aloud script for 02**: the brief has no text for it yet.

## Ledger and docs

The ledger's stage line adds private notes and confidence answers to the personal data held; "Retention policy" already covers them. `docs/architecture.md` adds the room endpoints and the privacy rule. For the brief's author: the confidence question and its 1–5 scale, the read-aloud script for 03, the wording of the mid-way prompt, and "It's \<Month\>" taken from the edition date where the brief says "It's April" are proposed here.

## Test plan

- **Backend (pytest):** confidence: seal, each `400` case, second answer and outside 02, a browser with no contributor; the sealed count; notes: add, edit, delete, another's `404`, each `409`, length limits after trimming; `seconds_left` (rounded up, 0 when closed, `null` elsewhere) with `django.utils.timezone.now` patched through `unittest.mock`, so no new dependency; advance from 04 refused until writing closes; the privacy test over every state endpoint.
- **Frontend (Vitest, fake timers):** the confidence answer and Sealed; the headline's month from the date, including the 1st of a month in a time zone west of UTC; the countdown, the prompt at half-way, writing closed at 0 with its message; notes still there after a remount; Advance disabled in 04 until time is up.
- **By hand:** a full 02 → 04 on real phones through the tunnel, at 360 px with 44 px targets.

## Deviations

- **A removed phone still reads its state.** The spec says a browser with no active contributor gets `404` on every `/api/phone/` endpoint. The new write endpoints (`confidence/`, `notes/`, `notes/<id>/`) do; `GET /api/phone/` keeps slice 1's `{"removed": true}` for a removed contributor, because slice 1's Remove criterion needs the phone to learn it was removed. A browser that never joined still gets `404` there.
- **The phone never receives its own number.** The spec allows a contributor's own phone to carry their confidence; it carries only `confidence_sealed` (true or false), since the phone shows only "Sealed". The privacy test therefore asserts no state endpoint carries a `confidence` field at all.
- **Delete closes with editing.** At 0 the phone hides each note's Edit and Delete as well as disabling adding, since the server refuses every note write once writing has closed.
- **The console's cue carries the prompt.** From half-way the console shows "Read the prompt aloud" with the prompt's text under it, in a paper box, so the facilitator has the words to read.
- **03 and 04 keep the phone's footer.** As in every other phase after 02 (slice 1's deviation), the phone shows "Joined as \<name\>" and "Join a different press day" under the headline and under the notes.
- **A press day already in 04.** The migration gives any press day sitting in 04 when it runs a start time five minutes in the past, so its writing counts as over and the facilitator can advance; without one there is no time to count from.
- **Confidence is chosen, then sealed.** The phone shows the 1–5 scale as five choices and a "Seal my answer" button, so a mis-tap can be changed before it is final.

By hand on real phones through the tunnel (02 → 04 at 360 px with 44 px targets) is still to do, on the host once slice 2's tunnel exists; until then, in Chrome profiles at a 360 px window as for slice 1.
