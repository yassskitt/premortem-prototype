# Spec: the console runs Before we start

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** In Before we start (02) the console shows the join code, the story and a generic "Advance to 03 The headline" button. The prototype gives the facilitator what they need to run the phase: the words to read aloud, a clock against the phase's 3-minute budget, the room's arrivals and sealed answers as compact counts, a Hold that names who will miss the first confidence answer if the facilitator moves on, and one accent next step, "Show the headline". The shared screen and the phones show the same clock as time left. No rule changes; what people can do stays the same.

**Goal.** A facilitator can run Before we start from the console alone: read the script, watch the time, see who hasn't rated, and move on knowing who that leaves out.

## Assumptions

- **Time left, not elapsed, on the shared screen and phones.** The prototype shows elapsed ("2:12"), but the design system's PhaseTimer is "time left against the phase budget", and it outranks the prototype (design-reference README, "Which wins"). The console shows both.
- **Over budget only on the console.** Over budget is advice to the facilitator (L3); the screen and phones stop at 0:00 so the room isn't hurried and the phone's one accent stays the seal button.
- **Script, made general:** "Take two minutes to read the story on your phone. Then rate, privately, how confident you are this plan will succeed. Nobody sees your number, not me, not the owner. The room only sees the total, at the end." ("Dana" becomes "the owner".)
- **The Hold is advice.** "Show the headline" stays enabled, as Advance from 02 is today.

## Acceptance criteria

The number in brackets is the line in `docs/design/design-reference/gap-list.md`.

- [x] **API: the phase clock.** Console, screen and phone states each carry `phase_clock: {"budget_seconds": int, "elapsed_seconds": int}` for the live phase: the budget is `BUDGET_MINUTES[phase] * 60`, elapsed is whole seconds since `Session.phase_started_at`, read through `timezone.now()`. It is `null` once printed. The key is named in each of `_console_state`, `_screen_state` and `_phone_state`; a removed or moved phone still gets only its one key. The helper sits in `views/common.py` and `_over_time` reads it, so the L3 note and the clock can't disagree. `seconds_left` (04) is unchanged. [13, 23, 40]
- [x] **API: who has rated.** Each console contributor carries `confidence_sealed`: `true`/`false` for a live contributor who joined in 02, `null` for one who joined later and for every printed contributor. Never the value. [16]
- [x] **02 · console, read-aloud card:** in the main column under the story (and under its success line, where `design-join-and-brief` adds one), a `paper read-aloud` block headed "Say" with "Read aloud · stay neutral" and the script above, in quotes. [12]
- [x] **02 · console, phase clock:** a PhaseTimer showing `budget − elapsed` as time left, with "budget 3:00" and "2:12 elapsed" (from the state) beside it. Past the budget the figure shows "+m:ss" in accent. [13]
- [x] **PhaseTimer** gains an optional `budget` prop (seconds) that draws the 4px bar, and accepts a negative `secondsLeft` as over budget ("+m:ss", accent). Without `budget` it renders as today, and only 02 passes `budget`, so 04 is unchanged. 04's two-part bar is `design-writing-prompt`'s: whichever builds second draws its bar through the other's PhaseTimer rather than adding a second bar.
- [x] **02 · console, next action:** the Advance button reads "Show the headline" with an `aria-hidden` "→", primary (the screen's one accent-filled button). No other phase's label changes here (03's and 04's are `design-headline-phase`'s and `design-writing-prompt`'s). [15]
- [x] **02 · console, Hold:** while any contributor has `confidence_sealed: false`, a Hold chip and "Moving on now marks A and B as missing the first confidence answer. They can still write, share and help choose the lead." sits above "Show the headline", naming each (one name: "marks A as"; three or more: "A, B and C"). With none unsealed it isn't there. [16]
- [x] **02 · console sidebar, meter copy:** "Confidence sealed: 4 of 6" becomes "4/6 confidence sealed". [21, partly]
- [x] **Arrivals heading:** the live roster's heading reads "Contributors · arrivals" (word list); printed keeps "Who took part". [19]
- [x] **02 · shared screen:** a `size="lg"` PhaseTimer with the budget bar, showing time left, stopping at 0:00. [23]
- [x] **02 · phone:** a PhaseTimer with the budget bar above the story, showing time left, stopping at 0:00. [40]
- [x] Looking back at 02 from a later phase shows none of the script, clock, Hold or button.
- [x] Lines 12, 13, 15, 16, 19, 23 and 40 are ticked `[x]` in `gap-list.md`; line 16 with a note that the Nudge button is left; line 21 stays open with a note of what's left (the "here" denominator).

## Edge cases

- **Nobody has joined:** "0/0 confidence sealed", no Hold.
- **Everyone has rated:** no Hold. **A contributor removed while unsealed:** drops out of the Hold (removed contributors aren't in `on_time`).
- **Late joiners in 02** don't exist (joining in 02 is on time); later phases don't show the Hold.
- **Clock past the budget:** console "+0:40" in accent and, from one full minute, the existing L3 note; screen and phones show "0:00". A failed poll freezes the clock at its last value, as the 04 timer does.
- **360 px, both themes:** the script wraps; the clock figure and its captions stack.

## Out of scope

- **"Pause" and "+1 min" (line 14):** in 02 the budget is advice only, so they would change a display and nothing else; in 04 the same clock gates Advance and closes the phones' writing, and putting that under the facilitator's control is a rule change `staging-writing-time` kept out. Open question below.
- **"Nudge the N still reading" (part of line 16):** the phones have no designed nudge state (PhoneBrief shows none), so it needs new phone copy and a new write. The Hold, which is true today, ships without it.
- **"Admit" for unlisted joiners (line 18) and "Resend join link" (line 20):** the app has no list of expected contributors and sends no email; anyone with the code joins. Both need that list first.
- **"5/6 here" (rest of line 21):** no expected count exists, so the denominator would be invented; "N here" stays.
- **Clock in other phases:** the field is there, but each screen's display belongs to its own gap rows (e.g. line 61).
- **Footer shortcuts, shared-screen view switch, the rest of ShareJoin and PhoneBrief:** other lines; ShareJoin/PhoneJoin/PhoneBrief copy is `design-join-and-brief`.

## Test plan

- **Backend (`pressday/test_api.py`, with the held clock from `conftest.py`):** `phase_clock` in console, screen and phone states in 02 (budget 180, elapsed after advancing the clock), its reset on Advance, `null` once printed; a removed phone has no such key; `over_time` still appears at one full minute over. `STATE_FIELDS` (the allow-list test) gains `phase_clock`, `budget_seconds` and `elapsed_seconds`, and `test_screen_shows_the_room_without_names` its `phase_clock`. Console contributors' `confidence_sealed` true/false/null for sealed, unsealed, a late joiner and printed.
- **Frontend (Vitest):** `Console.test.tsx`: script text, clock and captions, "+m:ss" over budget, the button's name and primary class (the five places that name "Advance to 03 The headline" switch to "Show the headline"), Hold with one, two and three names and absent at zero, meter copy, heading, nothing from 02 when looking back. `SharedScreen.test.tsx` and `Phone.test.tsx`: timer in 02, 0:00 past budget. A PhaseTimer test: the bar with `budget`, "+m:ss" when negative, unchanged without `budget`. `api.ts` types and `testApi.ts` fixtures gain `phase_clock` and `confidence_sealed`.
- **Outside `make check`:** `make demo` at 360 px and in both themes: the cast seals over time, so the Hold shrinks and goes; check wrapping and one accent-filled button. No demo change is needed: the phase's behaviour doesn't change.

## Deviations

- **Where the state is built.** `_console_state`, `_screen_state` and `_phone_state` live in `views/projections.py`, not `views/common.py`; the clock's helper, `_phase_clock`, is in `views/common.py` beside `_over_time`, which now reads it, as the criterion asks.
- **The live roster's heading** was "In the room" (the spec names only the printed "Who took part"); it is now "Contributors · arrivals".
- **Over budget, the timer's accessible name** is "Over budget" rather than "Time left", since "+0:40" is not time left. The spec didn't say.
- **The PhaseTimer tests** sit in `ui/PhaseStrip.test.tsx`, where the existing PhaseTimer test was; there is no `PhaseTimer.test.tsx`.
- **More fixtures than `api.ts` and `testApi.ts`** gained `phase_clock` and `confidence_sealed`: every full phone, screen and console-contributor literal in the frontend tests, and the exact-match backend tests for the join, the screen and the printed record.
- **Not done in this build: the 360 px and two-theme check in `make demo`** from the test plan, which needs a person watching the running app. No criterion depends on it.
