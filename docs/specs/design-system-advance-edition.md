# Spec: adopt The Advance Edition design system in the app

**Summary.** The Figma export of The Advance Edition (in the git-ignored `.tmp/design/`) becomes the source of truth for how the app looks. The app already uses its colours and fonts, but every screen styles itself through one hand-written `styles.css`, and parts of it drift from the system: kickers are ink2 at 600 12px instead of accent at 700 13px, field underlines are 1px instead of 2px, and the line under the masthead uses `rule` instead of ink. This change brings the system's notes into the repo, completes the tokens, and rebuilds the screens on typed components ported from the system. What a user can do doesn't change, and neither does what the screens say: the ported components take the app's current text. It ships as two pull requests: foundations first, then the press-day components.

**Goal.** Every screen (sign-in, the console with its setup form, phone, shared screen, board, vote and correction) is built from the system's tokens and ported components, and it follows the system's rules in both themes and at 360 px wide.

## Acceptance criteria

**PR 1: foundations**

- [x] `docs/design/advance-edition/` holds these files from the system, copied unchanged: `README.md`, `tokens.json`, `components/index.d.ts` and each `components/<Name>/README.md`. `bundle.js`, `bundle.css` and the previews are not committed.
- [x] `frontend/src/tokens.css` defines these as custom properties:
  - the 9 colours in both themes
  - `--space-1` to `--space-8`
  - `--radius-none`, `--radius-pill`, `--radius-round`
  - `--border-heavy`, `--border-field`, `--border-hair`
  - `--touch-min`, `--touch-primary`
  - `--font-display` and `--font-sans`, each naming the self-hosted `"Fraunces Variable"` or `"Public Sans Variable"` first, then the system's fallbacks
  - `--motion`, moved here from `styles.css`

  `--serif` and `--sans` are renamed to the new font names everywhere. The system's type styles become classes in `ui.css`, not custom properties.
- [x] Themes:
  - The theme follows the device, as it does today.
  - `data-theme="light"` or `data-theme="dark"` on `<html>` forces that theme, and `color-scheme` follows it.
  - No toggle is added to the UI.
- [x] `tokens.test.ts` reads `docs/design/advance-edition/tokens.json` through a `?raw` import. A plain JSON import would fail `tsc` in the deploy image, which copies only `frontend/`.
  - It parses each selector block on its own and compares hex values case-insensitively.
  - It asserts that every colour, space, radius, border and size token appears with the same value in the device theme and in each `data-theme` block. It doesn't compare font families.
  - The existing 4.5:1 contrast checks stay.
- [x] Fraunces loads with its optical-size axis: `@fontsource-variable/fraunces/opsz.css` and `opsz-italic.css` replace the current `fraunces` and `wght-italic.css` imports. The app makes no Google Fonts request.
- [x] `frontend/src/ui/` holds typed ports of **Button, Chip, Kicker, Title, Masthead, Headline and Field**.
  - They use the props in `index.d.ts` and the `ae-` class names, with their styles in `frontend/src/ui/ui.css`.
  - Every colour, space, radius and border in `ui.css` is a `var(--…)`, and transitions use `var(--motion)`. A test fails if `ui.css` contains a hex colour.
  - The ui `Masthead` replaces `src/Masthead.tsx` and keeps `formatEditionDate`.
  - Board's local `Title` is renamed so it doesn't clash.
- [x] Departures from `index.d.ts` that keep today's text and markup:
  - The Ack'd chip keeps its straight apostrophe.
  - `Headline` also accepts `as="p"`, for the console's read-aloud script.
  - With `revised`, the revised line is the heading, and the failure headline is struck in a `<del>` with no hidden "Was:" prefix.
- [x] Each screen uses these components in place of its own markup:

  | Today's markup | Component |
  | --- | --- |
  | `pill-primary`, `pill-secondary` | `Button` |
  | `chip-*` | `Chip` |
  | `kicker` | `Kicker` |
  | `screen-title` | `Title` |
  | `masthead` | `Masthead` |
  | `failure-headline`, `revised-headline` | `Headline` |
  | text and textarea fields | `Field` |

  The tie-break `<select>` keeps `.field`. The CSS rules that the components replace are deleted.
- [x] Each screen still has exactly one `ae-btn-primary` wherever it has one today. Tests that assert the old classes assert the `ae-` classes instead, for example `chip-ackd` becomes `ae-chip-acked`.

**PR 2: press-day components**

- [x] `frontend/src/ui/` adds ports of these components, each replacing today's markup:

  | Component | Replaces |
  | --- | --- |
  | `PhaseStrip` | the console's `.track`, keeping the skipped 01 |
  | `PhaseTimer` | the `.timer`s, still `m:ss` from `formatCountdown` |
  | `TurnCard` | the current speaker and their piece, keeping "Choosing a note…" |
  | `Piece` and `GroupBoard` | `.piece` and `.board*` |
  | `VoteStepper` | the phone's vote counter, keeping "n votes left" and "Send votes" |
  | `VoteBars` | `Vote.tsx`'s results |
  | `OffRecordCard` | the phone's `.paper off-the-record` |

- [x] `VoteBars`:
  - Before the reveal, it still shows only "Votes in: n of m".
  - After the reveal, it keeps tied items side by side in one row, with the "Lead story" and "Tie: the facilitator decides" chips.
- [x] `OffRecordCard` shows only the fixed sentence: "Unshared notes are deleted after the sharing round. Only the count is kept."
- [x] Some rules have no component in the system and stay in `styles.css`: `.paper`, `.rows`, `.hint`, `.error`, `.order`, `.scale`, `.actions` and the layout rules. Every space, border and radius in them uses a token where one exists.

## Edge cases

- **Dark theme, forced themes and 360 px:** every screen is checked by eye (see the test plan).
- **Reduced motion:** ported transitions read `--motion`, so they switch off with it.
- **A 40-character decision name** wraps in `Headline` at 360 px without overflowing.
- **A tie at the cut line:** results still group tied items as they do today.
- **No API, permission or data change:** there are no concurrent-write cases.

## Out of scope

- **The components' own wording:** for example "n of m locked in", "Lock in my votes", the off-the-record card's extra lines and "Choosing a piece to share…". What the screens say is unchanged, so the components take the current text.
- **Over-budget time on the timer:** the API sends only 04's writing time, clamped at 0, and no phase budget. Over-budget time already shows as a Note chip. Showing it on the timer would take an API change.
- **ConfidenceRating:** the system's rating is 0–100, and the app stores a 1–5 scale. Both moments where the phone asks (the start and the close) are restyled with tokens only.
- **CopyBlock, StepTrack, CheckRow, PersonRow, Stat and SuggestedEdit:** no current screen has a copy button, the owner's track, check ids, person rows, room stats or AI suggestions. Each is ported by the slice that first needs it.
- **A turn-order list component:** the system has none, so `.order` stays.
- **A theme toggle and a component gallery:** nobody asked for them. The `.tmp` previews serve as the reference.

## Test plan

- **Frontend (vitest):** a `ui/*.test.tsx` file per component, testing the rules that can fail:
  - Button: `primary` adds `ae-btn-primary`, and `arrow` appends →.
  - Chip: each level renders its word.
  - Headline: it renders "[name] fails". With `revised`, the revised line is the heading and the failure headline is in a `<del>`.
  - Field: `invalid` sets `aria-invalid`, and `showCount` shows "n / max".
  - VoteBars: hidden and revealed, and tied items share a row.
  - OffRecordCard: it shows the fixed sentence.
  - `ui.css`: it contains no hex colour.

  `tokens.test.ts` changes as described above. All the existing screen tests keep passing; only their class assertions change, including `Phone.test.tsx:364`, `Console.test.tsx:234` and `Board.test.tsx:254`.
- **Outside `make check`:** each screen is checked by eye on `make dev`, then on staging through the tunnel:
  - in light, in dark, and with each `data-theme` forced
  - at 360 px wide
  - against the `.tmp` previews
  - the shared screen at full screen, for reading from the back of the room
- **Deploy build:** the image builds after PR 1, which proves that the `?raw` import works without `docs/` in the image.

## Deviations

- **PR 1, the copied docs:** the first criterion is ticked by inspection rather than by a test. `tokens.test.ts` reads `tokens.json` from there, so a missing file fails it.
- **`Kicker` renders a `<p>`, not the reference's `<span>`.** Today's kickers are block paragraphs, and screens place them as their own line.
- **`Field`'s wrapper is a `<div>`, not a `<span>`.** It holds a block label and a control.
- **`Masthead` renders a `<header>`.** The banner landmark the old masthead gave stays.
- **The decision's name uses `Field`'s `display` variant.** Its README sets that variant for the decision's name.
- **The inline edit fields also use `Field`:** a note's edit on the phone, a group's title and a question on the board. They are text fields with labels, so they fall under "text and textarea fields".
- **`ui.css` adds a 480 px breakpoint.** It sets titles to 28–34 px and headlines to 32–56 px, so they stay inside 360 px. The reference has no phone sizes.
- **Spacing between components on a page lives in `styles.css`.** That covers margins under the masthead, titles, headlines and fields, and the field's 360 px width. The components keep the reference's zero margins.
- **`ui.css` keeps the reference's off-scale spacings:** 10px chip padding, a 6px field gap and 2px field padding. No token matches them, so the "every space is a `var(--…)`" criterion holds for every space with a token. The test checks colours and transitions only.
- **The console's read-aloud headline is set at 40 px in `styles.css`,** as it was before. At the component's 72 px it would not fit the read-aloud box.
- **PR 2's components keep the app's text and markup where the reference differs:**
  - `TurnCard` labels its section "Speaking: [name]" and uses a "Speaking" kicker, not "On the record · pass n". The console shows "Choosing a note…" or "[name] passed" when there's no piece; the shared screen shows neither, as before.
  - `Piece` puts the author first ("Ben: …"), as the screens do today. The text is in a `<q>`, so the browser adds the quotes without changing the text.
  - `VoteBars` shows each item's count as a bare number and has no rank column, as today's results do.
  - `VoteStepper` keeps the app's button labels ("Take a vote from …") and sits next to the existing hint rather than carrying the reference's own lines.
- **`PhaseTimer` has no `budget` prop.** The API sends no phase budget (see Out of scope), so the track and the over-budget state have nothing to show.
- **`PhaseStrip` takes a `skipped` state for 01**, and requires `num`, because the app's codes (02, 03, … 06b) aren't sequential.
- **`PhaseStrip` marks the phases before the current one done,** with the reference's ✓ before their names. Today's track marked only the skipped 01 and the current phase.
- **The shared screen keeps its larger sizes** for the timer, the board's group names and pieces, and the results' names and bars, through `.page-screen` rules in `styles.css`. The reference sizes are for a laptop, and the screen is read from the back of the room.
- **`GroupBoard` takes its groups as children (`Group`), not as data.** The console's groups carry a select box, a retitle form and per-piece actions, which the reference's data-only API can't hold. There's no "On their own" group, since the app has no loose pieces: a piece on its own is a one-piece item.
- **`OffRecordCard` adds the reference's ✕ before the sentence,** hidden from screen readers.
- **Screen tests that read text the components now split across elements:** they read the list item's text (the phase track) or the section's label ("Speaking: Ben") instead. The text itself is unchanged.
- **`.paper` now has the system's `rule` border** in place of `rule2`, matching the paper box's rules.
- **`styles.css` keeps a few off-scale values** with no token: 20px paper and list padding, and a 6px gap.
