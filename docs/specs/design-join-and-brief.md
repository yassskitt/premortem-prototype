# Spec: joining and the story brief, as designed

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** The design review (`docs/design/design-reference/gap-list.md`) lists what the first minutes of a press day are missing: the shared screen's join card, the phone's join form, the phone's story brief, and an owner's own welcome. This pass adds what the app can say truthfully today: a "Success looks like" line the facilitator may write with the story, the join form's labels and reassurances, the brief's kicker and private framing, and, for the owner, a first screen that says they go last. Names, the facilitator's name and an expected head count aren't added: the app has none, or keeps them off the screen before 05.

**Goal.** Before the headline, everyone can read what the plan is, what success would look like, how joining works and what stays private; the owner reads that they go last.

## Assumptions

- A press day has no success criterion today; it gains an optional one, written with the story at create, because two P2 rows need it. Optional, so existing press days and API callers keep working.
- No facilitator display name exists (an account has only a username), so "Facilitated by …" is cut, not filled with the username.
- No expected head count exists (contributors aren't listed before they join), so "N of M here" stays "N here".
- The screen carries no names in 02–04 (slice 1's rule and test), so the owner's name isn't shown on the screen or the phone brief before 05.
- Joining needs a name and an email (`contributors-by-email`), so "No account. Just your name." reads "No account. Just your name and email."
- Notes are kept on the server, so "Notes stay on your phone." reads "Only you can see your notes.", the screen's existing 04 wording.
- The phone brief's kicker names the decision where the prototype names the reader: the reader's name is already in "You're in, …".

## Acceptance criteria

- [x] **Schema.** `PressDay` gains `success`, a `CharField(max_length=500, blank=True, default="")`, in a new, additive migration: the next free number (0011 today, which `design-confidence-rating` and `design-notes-order` also claim, so whichever lands later takes the next number after them).
- [x] **Create.** `POST /api/press-days/` takes an optional `success`: absent or `null` stores `""`; a string is trimmed and stored if at most 500 characters; anything else is `400 {"error": "success must be text of at most 500 characters"}`, checked in the view before anything is created.
- [x] **Allow-lists.** `success` is added by name to the console, screen and phone states (`_console_state`, `_screen_state`, `_phone_state`); no other field is added.
- [x] **Console.** The create form has an optional multiline field "Success looks like", at most 500 characters. The console shows it directly under the story when it isn't empty (above the read-aloud card of `design-before-we-start`).
- [x] **Demo.** The demo scenario creates its press day with a success line, so `make demo` shows it; `test_demo.py` asserts the press day it creates has it.
- [x] **Screen, 02 (lines 22, 24, 28).** The masthead's line reads "Press day · Before we start · " and the edition date. Under the story, when `success` isn't empty: a dim kicker "Success looks like" and the text; when empty, neither. The join column's label reads "Join on your phone" (not "Join with code"), and under the address: "No account. Just your name and email." No other phase's masthead line or join corner changes here (03's and 04's lines are `design-headline-phase`'s and `design-writing-prompt`'s).
- [x] **Join form (lines 29–31).** The code field's label is "Code". When the code came from the link (`?code=`) and hasn't been edited, its hint reads "✓ Filled from your link"; once edited, no hint. The name field's hint reads "Shown next to what you share on the record." Under Join, three rows in the `hint` style: "No account. Nothing to install." · "Off the record first. Only you can see your notes." · "Totals only. Your ratings are never shown on their own."
- [x] **Phone brief, 02 (lines 33–35).** The kicker reads "02 · The story · " and the decision name, above the existing "You're in, …" title. Under the story, when `success` isn't empty: a dim kicker "Success looks like" and the text. Directly above the confidence question: a kicker "Off the record" and a hint "Only you see this". The confidence control itself is unchanged (it belongs to `design-confidence-rating`), and the 10 closing question gets neither label.
- [x] **Owner's welcome, 02 (line 194).** When the phone's `owner` is true in 02, it first shows: kicker "You're in · owner"; title "Hi {name}. Today you go last."; "Same screens as everyone else. In every round, your turn comes after all contributors."; kicker "Your pledge", "I'll go last. I won't rebut until the round ends."; a paper box "Your ratings are private too." / "Even on your own plan, they count only in room totals."; and one primary button "Read the story", which shows the brief. A contributor who isn't the owner never sees it.
- [x] New strings are exported constants beside the component that renders them; none is accent-coloured except kickers, which the design system sets in accent, and each screen keeps one accent-filled action.
- [x] In `gap-list.md`, lines 22, 24, 28, 29, 30, 31, 34, 35 and 194 are ticked `[x]`, 28 noting the short URL is left and 194 the order list and pledge lines; line 33 stays open with a note that the owner/facilitator row is left; lines 25, 27 and 32 stay open with the reason from Out of scope.

## Edge cases

- **`success` of spaces only:** stored as `""`; nothing shows. 501 characters, a number or a list: `400`, no press day created.
- **Owner marked while the phone is on the brief:** the welcome appears at the next poll; "Read the story" returns to the brief, sealed answer intact. Dismissal is local state: a reload shows the welcome again.
- **Owner unmarked or changed in 02:** the welcome disappears from the old owner's phone at the next poll; the new owner's phone shows it.
- **Owner marked in 03 or 04:** no welcome (02 only); the 05 owner lines from `say-the-rules` still apply.
- **Join link with a code, then edited back to the same code:** no "Filled" hint (it shows only while untouched).
- **Screen on the laptop's address:** no QR, as today; the "No account…" line still shows.
- **360 px, both themes:** every new line wraps; nothing truncates.

## Out of scope

- **Owner block on the screen (line 25) and the phone's owner/facilitator row (part of line 33):** the owner's name before 05 breaks the screen's no-names rule, and there is no facilitator display name. Open question 1 and 2.
- **"N of M here" with avatars (line 27):** no expected count, and avatars are names before 05. Open question 3.
- **Session subtitle and story title on the join form (line 32):** before joining the phone knows only a code; showing the decision needs a new unauthenticated lookup by code, and the facilitator's name doesn't exist.
- **Short join URL `/j/<code>`:** no such route; the screen keeps the existing `/join` address and the code.
- **Owner's "Order on the record" list, "Contributors see you've agreed." and "Replies stay locked while others are on the record."** (line 194): the order is fixed only on entering 05, the app records no pledge, and nothing locks a reply (the owner's replies are spoken; the console only logs them, L2), so all three would be untrue in 02.
- **Timers (lines 23, 40)** belong to `design-before-we-start`; **confidence control and sealed copy (lines 36–39)** to `design-confidence-rating`.
- **Success in the printed edition:** not asked for; the record is unchanged.

## Test plan

- **Backend (pytest):** create with `success` absent, `null`, trimmed, 500 and 501 characters, and a non-string; each state carries `success`, added to `_ANY_STATE` in `test_api.py`'s allow-list and to `test_screen_shows_the_room_without_names`; the screen's 02–04 state still carries no names; migration applies to an existing press day, leaving `success` empty (`test_migrations.py`, whose `LATEST` moves to it); the demo's press day has its success line.
- **Frontend (Vitest):** in `SharedScreen.test.tsx`, `Phone.test.tsx` and `Console.test.tsx`, the exact strings above, each with its absence case (empty success; not the owner; code typed, not linked; 10 confidence without the labels); "Read the story" leaves the welcome.
- **Outside `make check`:** a `make demo` walk at 360 px in both themes, marking a cast member owner in 02 to see the welcome.

## Deviations

- **Migration number:** 0011 and 0012 were taken by the time this was built (`0011_confidence_percent`, `0012_correction_accepted`), so the migration is `0013_press_day_success`, as the Schema criterion allows.
- **"Off the record" and "Only you see this":** shown only while the confidence question is on the phone. Once the rating is saved, the question is gone and the saved box keeps its own privacy line, so the two labels go with it.
- **Owner unmarked in 02 (edge case):** the app has no unmark action; an owner stops being one only when another person is marked or they are removed. The welcome follows `owner` either way: it leaves at the next poll, and marked again later, the owner sees it again (dismissal resets whenever `owner` turns false), not only after a reload.
- **Create form:** the "Success looks like" field carries the hint "Optional", so the facilitator knows it can be left empty.
- **"✓ Filled from your link":** also shows on the join forms of a moved or removed phone when the page's link carries a code, since that code did come from the link.
- **Outside `make check`:** the `make demo` walk at 360 px in both themes was not run in this cloud session (no browser walk of the live demo); the layout reuses the existing `story`, `hint` and kicker styles, which already wrap.
