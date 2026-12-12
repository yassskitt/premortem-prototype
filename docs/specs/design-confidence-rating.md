# Spec: the confidence slider and "Said everything?" rating

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** On the phone, confidence is a 1–5 radio scale and "Said everything?" is Yes / Not quite, each sealed on its own. The design asks for a 0–100% slider with a big readout and endpoint words, at the start (02) and at the close (10), and a 1–5 "Said everything?" rating with anchors, sealed with the closing confidence in one "Seal my answers". This changes what each seat stores and what the edition's room totals say: confidence before and after as a percentage, and "Said everything?" as an average out of 5. The rules stay: answers are private, sealed once, counted only over four or more people, and deleted at print.

**Goal.** A contributor rates confidence on a 0–100% slider at the start and the close, and says how much they said on a 1–5 scale, and the printed edition shows the room's shift and average.

## Assumptions

- **Sealed once, so no "Change rating" or "Change answers".** The design system's ConfidenceRating is "sealed once saved", it outranks the prototype (`design-reference/README.md`, "Which wins"), and the 02 console already says "Values are sealed."
- The slider starts at 50 at both questions, steps by 5, and the server takes any whole number 0–100.
- On the 02 phone the privacy line is line 39's sentence, which keeps the fixed totals words and says when the room sees the total. Totals elsewhere keep `PRIVACY`.
- Totals round confidence to whole percents and "Said everything?" to one decimal, half up, as `_average` does now.
- Printed records are kept and not re-scored: their 1–5 numbers stay, marked as such.

## Acceptance criteria

- [x] **Validation.** `POST /api/phone/confidence/` takes `confidence`, a whole number 0–100, else `400 {"error": "confidence must be a whole number from 0 to 100"}`.
- [x] **One closing seal.** `POST /api/phone/closing/` takes `{"said_everything": 1–5}`, plus `confidence` (0–100) exactly when the phone's `closing.ask_confidence` is true and its `confidence_sealed` false; a seat whose `said_everything` is already set gets `409 "Your answers are already sealed."` whatever the body, checked before the key set so a repeated request is a `409`, not a `400`; otherwise any other key set or value is `400` with one message naming both. One conditional update seals both or neither, so of two seals at once the second is the same `409`; the print race and outside-10 refusals stay as they are.
- [x] **One new migration**, numbered after whatever has landed (`design-notes-order` and `design-join-and-brief` also add one; `test_migrations.py`'s `LATEST` moves to it; no applied migration edited):
  - `Seat.said_everything` is removed and re-added as a nullable `PositiveSmallIntegerField`: a live yes/no answer has no 1–5 value, so those few people are asked again. The migration says so in a comment (`destructive-migrations-state-their-reason`).
  - Live `Seat.confidence` and `closing_confidence` move to the new scale as `(n − 1) × 25`, so 1 is 0% and 5 is 100%.
  - Each printed `PressDay.totals` keeps its numbers and gains the new keys: a non-null `confidence` gets `"scale": 5`; a non-null `said_everything` gets `"average": null`. A null total stays null.
- [x] **Totals at print** (`_totals`, `MIN_FOR_TOTAL` still 4): `confidence` is `{"before", "after", "scale": 100}` over those who answered both, whole-number text; `said_everything` is `{"average": "3.8", "yes": null, "of": n}`. Either is null under four answers. Old records: `{"average": null, "yes": y, "of": n}`. Every record has the same keys.
- [x] **Phone count.** The phone state gains `confidence_count: {"in", "of"}`, the console's on-time active numbers, in 02 before print; null otherwise. `confidence_count` and `in` are added to the phone's `STATE_FIELDS` in `test_api.py`; `scale` and `average` to `_EDITION` in `test_correction.py`.
- [x] **02 phone** (line 36): a range input 0–100, step 5, labelled "How confident are you that this plan will succeed?", a large "N%" readout with the word for it (≤20 "Very unlikely", ≤40 "Doubtful", ≤60 "Toss-up", ≤80 "Likely", else "Near certain"), `aria-valuetext` "N percent, <word>", and the endpoint labels "Very unlikely", "Toss-up", "Near certain".
- [x] **02 phone** (line 37): the button is "Save my rating". No "Change rating".
- [x] **02 phone, saved** (line 38): "✓ Rating saved, off the record.", the privacy line, "N of M saved" from `confidence_count`, and "Next: the facilitator reads the headline."
- [x] **02 phone** (line 39): "Nobody sees your number. The room sees only the total shift at the end."
- [x] **10 phone** (line 185): kicker "Off the record · <name>", title "Two private questions." ("One private question." when confidence isn't asked or is already sealed), then "Totals only. Never shown or exported on their own." The title "Before the edition prints" goes.
- [x] **10 phone** (line 186): the same slider, labelled "Now, how confident are you this plan will succeed?", with `NOT_ANCHORED` under it.
- [x] **10 phone** (line 188): "Said everything? Did you say everything you wanted to about this plan?" as a radiogroup of five 44px buttons, 1–5, each named "N of 5" (1 adds ", held a lot back", 5 ", said it all"), with "Held a lot back" and "Said it all" under the ends.
- [x] **10 phone** (line 189): "Seal my answers" is the one accent button, disabled until a 1–5 is chosen. Sealed: "✓ Sealed", "Thank you.", "Totals only." and "Your answers count toward the room total. They're never shown or exported on their own." The owner's call form is unchanged.
- [x] **Room totals** (`RoomTotals`): scale 100 reads "71% before, 52% after"; scale 5 keeps "3.4 before, 2.9 after"; a new average reads "3.8 of 5"; an old record keeps "3 of 5 said yes". `api.ts` types match.
- [x] `demo.py` answers on the new scales, sealing each closing in one request, and lines 36–39, 185, 186, 188 and 189 are ticked in `gap-list.md`, 37 noting "Change rating" was decided against.

## Edge cases

- **Bad input:** 101, -5, 3.5, `"70"`, `true`, said 0 or 6, `confidence` sent when not asked or already sealed (said not yet sealed): `400`, nothing sealed.
- **Late joiners** (no 02 answer): one question, "One private question.", `said_everything` only.
- **After the migration**, a seat with its closing confidence sealed but its said answer cleared sees only the said question.
- **Two seals at once:** the conditional update keeps the first; the second gets `409`.
- **Fewer than four answers:** totals null, "Too few answers to show", as now.
- **360 px, both themes:** readout, endpoints and the five buttons fit without wrapping.

## Out of scope

- **"Change rating" / "Change answers"**: sealed once, as decided above.
- **"N of M sealed · watch the shared screen" at the close:** not in line 189; a count on the phone at close is a later pass.
- **The stat deck on the shared screen (line 182):** the totals carry what it needs; the layout is its own slice.
- **Lines 33–35 and 40 (brief row, kicker, off-the-record labels, phone timer):** other passes.
- **Re-scoring printed records:** a 1–5 answer shown as a percentage would say something nobody said.

## Test plan

- **Backend:** `test_correction.py` for the closing seal (both, said only, refusals, race, second seal) and the totals' new and old shapes under `MIN_FOR_TOTAL`; `test_api.py` for 02 validation, `confidence_count` and the allow-list; `test_migrations.py` for the new migration on a live seat and on printed records with and without null totals; `test_demo.py`.
- **Frontend:** `Phone.test.tsx` for each phone criterion, both titles, the disabled seal and the absence of "Change rating"; `Correction.test.tsx` for both totals shapes.
- **Outside `make check`:** `make demo` at 360 px in both themes, dragging the slider by touch and keyboard.

## Deviations

- **Phone allow-list:** the criterion names `confidence_count` and `in` for `STATE_FIELDS`; `of` is added too, because the allow-list test walks nested keys and `of` was named only in the printed edition's list.
- **Rounding:** `_average` takes the precision, `"1"` for confidence and `"0.1"` for "Said everything?", half up as before, rather than a second averaging helper.
- **10 phone, sealed:** the kicker, title and "Totals only. Never shown…" line show while the questions are open; once sealed they give way to "✓ Sealed", "Thank you." and the totals note, as the prototype's two states do.
- **02 phone:** "Waiting for the facilitator." stays under the unsaved rating, as before; once saved, "Next: the facilitator reads the headline." takes its place.
- **Closing refusals:** a closing `confidence` from someone who didn't answer at the start was a `409` and is now the `400` the edge cases list, with the one message naming both fields.
- **360 px, both themes:** checked by hand outside `make check`. A phone joined a live server at 360 px in light and dark. The 02 slider moved by keyboard, and its readout said "70%" and "Likely". In 10 the readout, the endpoints and the five buttons fit on one line each, with no horizontal scroll. Dragging by touch wasn't tried.
