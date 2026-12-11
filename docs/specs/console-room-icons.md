# Spec: icons for the console's "In the room" buttons

Issue: #57 · Depends on: none · Builder: agent · Status: built

**Summary.** In the console sidebar's "In the room" list, each person has up to three text buttons: Mark owner, New rejoin code and Remove. They become small icon buttons, so each row is shorter and easier to skim. What each button does doesn't change. Each keeps its spoken name (for screen readers) and gains a hover tooltip. No other button in the app changes.

**Goal.** A facilitator can scan the "In the room" list and use its per-person actions by icon rather than by reading text.

## Assumptions

- Icons are inline SVGs drawn in the repo; no icon library is added. The app has none today (only `QrCode.tsx` draws SVG), and three glyphs don't justify a dependency.
- Icons: a star for Mark owner, a key for New rejoin code, an "x" for Remove.
- The tooltip is the native `title` attribute, with the same wording as the existing `aria-label`.
- Remove stays a single click with no confirm, as today. Adding one is a behavior change the request doesn't ask for.
- Icon-only buttons keep the secondary look (ink outline, pill radius, so a round button) via a new modifier class that zeroes the horizontal padding and sets the width to the existing `--touch-min` (44px), the same height the text buttons have today.
- The row layout gets scoped CSS so a long name wraps (`min-width: 0`, `overflow-wrap: anywhere`) and the icons never shrink (`flex-shrink: 0` on `.actions`). It is scoped to this list, because `.rows li` also serves Live checks and the phone.

## Acceptance criteria

- [x] In "In the room", the Mark owner, New rejoin code and Remove buttons render an SVG icon and no visible text.
- [x] Each keeps its current accessible name: "Mark <name> as the owner", "New rejoin code for <name>", "Remove <name>". Each also has a `title` equal to that name.
- [x] The SVGs are `aria-hidden` and not focusable, so the name is read once.
- [x] Each button still does what it did: the same API call, the same visibility rules (Mark owner only in the owner phase and for a non-owner; the other two always).
- [x] The buttons stay keyboard operable, with a visible focus state, and each is at least 44px wide and tall (`--touch-min`). They stay native `<button>`s with the `.ae-btn` focus ring; the size is checked in the stylesheet (`ui.test.ts`), since jsdom computes no layout.
- [x] The "· Owner" hint beside the owner's name, the "Acknowledge" buttons in Live checks, and every button outside the "In the room" list are unchanged.
- [x] Existing tests that find these buttons by accessible name pass without edits.

## Edge cases

- **Owner row.** No Mark owner icon on the owner, as today; the other two icons stay in place.
- **Not the owner phase.** Only the two icons show; the row doesn't leave a gap where Mark owner would be.
- **Narrow width.** Three icons plus a long name must not overflow the sidebar; the name wraps or truncates, the icons don't.
- **Rejoin code feedback.** The "New rejoin code for <name>: <code>" status line in the sidebar is unchanged.
- **Look back.** The sidebar follows the live phase, so these icons behave the same while looking back.

## Out of scope

- **Other buttons** (Acknowledge, Advance, Next speaker, board and correction controls): the request rules out other button changes.
- **Phone and screen views**: the request names the console section only.
- **A confirm step on Remove**: a behavior change, not a visual one.
- **An icon library or shared icon component for the whole app**: nothing else uses icons yet. A small local component is fine for these three.

## Test plan

- Backend: none; no API change.
- Frontend (`Console.test.tsx`): in "In the room", each of the three buttons is found by its accessible name, has a `title`, contains an `svg` and has no text content; clicking each still makes its call. Mark owner is present, with its icon, for a non-owner in the owner phase (new test; the existing click test is in `Round.test.tsx`), and absent for the owner and outside the owner phase. Existing tests that look these buttons up by accessible name (`Console.test.tsx`, `Round.test.tsx`) stay as they are.
- Outside `make check`: how the icons look and fit at narrow widths is judged by eye on `make dev`.

## Deviations

- The spec's assumption said scoped CSS was needed because `.rows li` serves "Live checks and the phone"; it serves more lists than that (notes, correction, vote). The rule is scoped with a `room` class on the "In the room" list, so none of them change.
- The 44px size is proven by a stylesheet test rather than a rendered measurement, because jsdom applies no CSS layout.
- The Mark owner click test is new in `Console.test.tsx` (it needs an `/owner/` route in that file's stub server); the existing one in `Round.test.tsx` is unchanged.
