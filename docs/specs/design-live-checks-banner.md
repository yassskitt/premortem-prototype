# Spec: live checks as a banner

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** The console lists every open live check at once in its sidebar, each as a short label, most with no way to act on it. The design puts them in a banner under the phase track instead, one at a time, most urgent first, each saying what to do and offering the action. This pass moves the checks into that banner and gives the owner-reply (L2), over-time (L3) and not-ready-to-print (L4) checks their wording and actions. The late-join check (L1) moves into the banner unchanged; its "Let in / Not now" actions come in `design-late-join-catch-up`. No rule changes: every action does something the console can already do.

**Goal.** During a press day the facilitator sees the one check that matters most right under the phase track, reads what to do, and does it from there.

## Assumptions

- "Accept risk" (line 201) is left out: it adds a rule (a top item can print with an accepted risk instead of a fix) that line 160's Mitigate work owns. The L4 explainer says the rule the app keeps.
- The prototype's L2 note ("Logged as a count only, never who or what was said.") isn't true: the app logs the time and whose turn it was, and keeps no count at print. The banner says what it does log.
- The prototype's L3 time sentences ("The correction has 18 of the 23 minutes left…", "Extending takes time from the correction first.") assume a fixed session length and an extend control; the app has neither, so they're left out.
- L3's action is the live phase's own move-on, "Move on", shown only when Advance would be enabled. "Close round" isn't used: the app can't leave 05 while the round runs, so the button could never close one.
- "Go to N" moves focus on the console only (no write), since today every top item's fields show: N is the item's place among the top items, the lead being 1.
- "Mark the owner" (Needed) and "Wrong rejoin codes" (Hold) are live checks too and move into the banner.

## Acceptance criteria

- [x] `ui/CheckRow.tsx` ports the design system's CheckRow (`level`, `title`, `hint`, `action`, `checkId`) with new `ae-check` classes in `ui/ui.css` from tokens (the design system ships no CheckRow CSS). Open rows (Needed, Hold) sit in a paper box; a `banner` prop puts every level in one, and Needed adds a 3px accent top rule, as the design's banner does. It's exported from `ui/index.ts`.
- [x] The console shows a region named "Live checks" directly under the phase track, above the columns, holding one banner CheckRow: the most urgent open check. With none open, the region isn't rendered. The sidebar's "Live checks" kicker, list and "None." are gone. [lines 196, 197]
- [x] Order, first shown first: Mark the owner (Needed), L4 (Needed), wrong rejoin codes (Hold, roster order), L1 not yet acknowledged (Hold, roster order), L2 not yet acknowledged, only while the live phase is 05 (Note, oldest first), L3 (Note). Acknowledged checks never show. With more than one open, a line under the row reads "1 more after this" / "N more after this" (the row's own hint slot holds the check's hint). [197]
- [x] **L1:** "{name} joined late" with the existing Acknowledge button, `checkId` "L1". The row takes any action node, so `design-late-join-catch-up` can swap the buttons in. [198, for that spec]
- [x] **L2:** title "{owner} is responding to {speaker}'s reason", or "{owner} replied between turns" with no speaker; hint "Cue: “{owner}, hold that until the round ends.”", plus " Next up, {name}." when the round's order has someone after the current speaker who isn't the owner. A `solid` button "Cue {owner}" acknowledges the reply (same call as today's Acknowledge). Under the row: "Logs the time and whose turn it was, never what was said." [199]
- [x] **L3:** title "{phase name} is N minute(s) over" (singular at 1). When Advance would be enabled, a `solid` button "Move on" posts the same advance as the Advance button. When Advance is blocked, the row shows the existing reason hint ("The sharing round isn't over", …) and no button. In 10, no button. [200]
- [x] **L4:** title "Not ready to print: {N} · {item title} needs {parts}" for the first incomplete top item; hint "Every top item needs a fix, an owner and a sign to watch."; a `fix` button "Go to {N}" that ends any look-back and focuses that item's first missing field (fix, owner, sign in that order) and scrolls it into view. [201]
- [x] No banner button is `primary`.
- [x] Once printed, no banner.
- [x] In `gap-list.md`, lines 196, 197 and 199 are ticked `[x]`; 200, 201 and 202 stay open with a note of the part left (closing a round early; Accept risk; the lede). Line 198 is untouched.

## Edge cases

- **Looking back:** the banner follows the live phase and its actions work, as the sidebar's do (`console-look-back`).
- **Owner removed or not marked when a reply is logged:** "The owner" stands in for the name; the button reads "Cue the owner".
- **`design-correction-workflow` landed first:** only the working item's editor shows, so "Go to N" first makes N the working item through the existing `PUT …/correction/working/`, and L4's hint takes that spec's wording ("…a fix or an accepted risk, an owner and a sign to watch."), as it says.
- **Several items incomplete:** only the first shows; the "N more" hint doesn't count items (one check).
- **Action refused** (e.g. the phase moved on elsewhere): the existing error alert shows it; the next poll refreshes the banner.
- **360 px, both themes:** title, hint and buttons wrap; buttons keep 44 px.

## Out of scope

- **Line 198, L1 "Let … in / Not now":** `design-late-join-catch-up`.
- **"Accept risk" (line 201):** a new print rule; with line 160.
- **The section lede (line 202):** "Only four things can still go wrong in the room." heads the design board, not the console, and isn't true here: the console also raises "Mark the owner" and wrong rejoin codes.
- **L2 "Dismiss", L3 "+2 min", the phase turning accent on the track:** not in the slice's lines; extend has no backend.
- **Closing the sharing round early (line 200's "Close round"):** the app refuses to leave 05 mid-round; changing that touches owner-last, so it's the person's call.
- **L2 after 05:** a reply left unacknowledged drops out of the banner once 05 ends; the cue no longer applies.

## Test plan

- **Frontend (Vitest):** `ui/CheckRow.test.tsx` for levels, paper box and action slot. `Console.test.tsx`: banner sits after the phase track and outside the sidebar; absent with nothing open and once printed; ordering with several checks open and the "more" hint; L3 "Move on" hidden when Advance is blocked (04 writing open, 05 round on), click posts advance; L2 gone after 05. `Round.test.tsx`: L2 titles, cue with and without "Next up", "Cue {owner}" acknowledges. `Correction.test.tsx`: L4 title and hint, "Go to N" focuses the missing field. Existing tests matching "L1 · … · Joined late", "L2 · Owner replied…", "L3 · Over time…", "L4 · Not ready…" change with the text.
- **Backend:** none; no API change.
- **Outside `make check`:** `make demo` to 08 (L4 shows with nothing filled) and a 05 owner reply, at 360 px in both themes.

## Deviations

- **`design-correction-workflow` had landed**, so the edge case's path is the built one: "Go to N" makes N the working item through `PUT …/correction/working/` (skipped when it already is), then focuses the field; the L4 hint reads "Every top item needs a fix or an accepted risk, an owner and a sign to watch." The Assumption that every item's fields show no longer holds.
- **L3 in 03:** 03 has no Advance button (the headline sequence's "Go off the record" moves on), so L3 there shows no button and no hint.
- **L3 when Advance has two reasons** (in 04, "Writing time isn't over" and "Mark the owner first"): the hint is the first of Advance's hints, in the order they read under Advance.
- **L2 with no owner:** the cue line also says "The owner" ("Cue: “The owner, hold that until the round ends.”"), alongside the title and "Cue the owner" the spec names.
- **Mark the owner and wrong rejoin codes** keep the titles they had ("Mark the owner", "Wrong rejoin codes for {name}") with no hint or button: the spec gives them none, and their actions stay in the contributors list.
- **Tests:** jsdom has no `scrollIntoView`, so `setupTests.ts` stubs it.
- **Not run:** the test plan's `make demo` pass at 360 px in both themes needs a browser on the host; the CSS wraps the row and keeps buttons at the touch minimum.
