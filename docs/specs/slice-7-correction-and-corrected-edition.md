# Spec: slice 7, the correction and the corrected edition

**Summary.** In phase 08 the facilitator works through the top items from the vote, giving each a fix, an owner and a sign to watch, while phones follow along and the shared screen shows the item being worked on. Until every top item has all three, the console shows "Not ready to print" (L4) and the phase can't advance. Phase 10 ends the press day: each phone answers its closing confidence and "Said everything?" in private, the owner makes their call, and when the facilitator prints, the shared screen shows the corrected edition: the failure headline struck, a revised headline above it, the owner's call and the room totals. Confidence totals cover only people who answered both confidence questions; "Said everything?" covers those who answered it; each appears only when four or more did, and a unanimous total is shown as it is (decided Dec 4).

**Goal.** The room leaves with each top item owned and watched, and with a picture of how its confidence moved that never exposes one person's answer.

Bad input is checked first (`400`), then unknown things (`404`), then phase and state (`409`).

## Acceptance criteria

- [x] **The correction (08).** For each top item the console has three fields. `PATCH /api/press-days/<id>/correction/<item>/` takes exactly one of `{"fix": "…"}` (1–280), `{"sign": "…"}` (1–280), `{"owner_id": id}` (an active contributor) or `{"owner_name": "…"}` (1–40, for someone not in the room); empty, over-long, more than one field, or an id that isn't an active contributor returns `400`; an item that isn't a top item `404`; outside 08 `409`. The console saves a field 300 ms after typing stops. A fix owner removed later keeps their name on the item.
- [x] **Working on.** `PUT /api/press-days/<id>/correction/working/` with `{"item": id}` picks which top item the screen and phones show (`404` for any other item, `409` outside 08); it starts at the lead. Every state endpoint carries it.
- [x] **Not ready to print (L4).** While any top item lacks a fix, an owner or a sign to watch, the console shows a Needed, "Not ready to print", naming what's missing, and advancing from 08 returns `409`. Advancing locks the correction; later writes return `409`.
- [x] **Surfaces in 08.** Screen: the working item's title, its pieces, and its fix, owner and sign to watch, within 1 second of each save. Phone: the same, read-only, under "Follow along".
- [x] **Closing answers (10).** The phone asks "Said everything?" (Yes or "Not quite") and, for contributors who answered the opening question, the closing confidence question (slice 3's question and scale); late joiners aren't asked it, since it would never be counted. `POST /api/phone/closing/` takes one of `{"confidence": 1–5}` or `{"said_everything": true|false}`, each sealed on its own: a bad value `400`; a second answer to the same question, outside 10, or after printing, `409`. "Nobody sees your number. The room sees only the total." is on the phone.
- [x] **The owner's call.** The owner's phone also asks for their call: `POST /api/phone/owners-call/` with `{"call": "go" | "hold" | "rethink"}`, shown as "Go ahead with the corrections", "Hold until the corrections are in" and "Rethink the decision". Anyone but the owner `403`; another value `400`; a second call, outside 10, or after printing `409`. A call made before the owner was removed stands.
- [x] **Print.** The console shows how many have answered each question, never what, and "Print the corrected edition" as the accent action. `POST /api/press-days/<id>/close/` prints it once; again, or outside 10, `409`. Unanswered phones stop asking.
- [x] **Totals.** At print, and not before, the server computes: confidence before and after, as averages rounded half up to one decimal (`Decimal`, `ROUND_HALF_UP`), over contributors who answered both; and "Said everything?" as "x of n said yes" over those who answered it. A total covering fewer than four people is `null` in every state endpoint and shown as "Too few answers to show". A total covering everyone with the same answer is shown as it is. The frontend shows the server's rounded value unchanged.
- [x] **Corrected edition.** After printing, the screen shows the masthead and edition date, "\<decision name\> fails" struck through, above it "Plan revised before launch" in the headline style, the owner's call (or "The owner hasn't made the call" when there's no call), each top item with its fix, owner and sign to watch, and the totals with the fixed sentence. The console and phones show the same totals and items.
- [x] **Private values stay private.** No state endpoint carries an individual's confidence (opening or closing) or "Said everything?" answer, except that person's own phone. A test asserts this over every endpoint, before and after printing, including the `null` for totals under four.

## Edge cases

- No top items (nothing was shared, or no votes): 08 shows "Nothing to correct" and can be advanced at once.
- No owner, because the owner was removed from 05 on (slice 4 un-marks a removed owner): nobody can make the call, and the edition says "The owner hasn't made the call".
- Three people answered: every total is `null` and says "Too few answers to show", though the edition still prints.
- A contributor removed in 10 after answering: their answers stay in the totals, since they were given.
- Typing in two console tabs: each save names one field, so different fields don't clobber each other; the last save of a field wins.

## Out of scope

- **Editing a locked correction, reopening a printed press day**: phases only advance.
- **Exporting the corrected edition**: the research export is Feature 3.
- **A revised headline the room writes**: "Plan revised before launch" is the brief's own hedge; writing one live would take time the 60 minutes don't have.

## Ledger and docs

No ledger triggers. `docs/architecture.md` adds the correction, working item, closing, owner's call and print endpoints, and the totals rule. For the brief's author, proposed here: the revised headline's text; the owner's three calls (the brief names "owner's call" without saying what it is); confidence before and after over the same people; "Yes" and "Not quite" with "x of n said yes"; the top items with their fixes on the edition, which the brief's 10 row doesn't list; and "Print the corrected edition", since the word list keeps "Close" off the screen. After this slice the plan's timed 6-person dry run takes place.

## Test plan

- **Backend (pytest):** correction saves, each `400`/`404`/`409`, a removed fix owner; working item, its default and refusals; L4 and the advance refused until complete; locked after; closing answers one at a time with each refusal, and no closing confidence for late joiners; the owner's call with each refusal and a call that survives removal; print once and outside 10; totals: late joiners left out, `null` under four on each total, unanimous shown, half-up rounding at .25 and .75, computed only at print; the privacy test over every endpoint.
- **Frontend (Vitest, fake timers):** the correction fields saving after 300 ms and the Needed; the screen following the working item; the closing questions with and without the confidence one; the edition's struck headline, revised headline, call and totals; "Too few answers to show".
- **By hand:** the plan's timed dry run with six people from join to corrected edition, under 60 minutes, on phones through the tunnel; the edition read from the back of the room.

## Deviations

- (none yet)
