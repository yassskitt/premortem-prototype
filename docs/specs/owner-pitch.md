# Spec: the pitch and How it works, in full

Issue: none · Depends on: none · Builder: agent · Status: built

**Summary.** The app's front door becomes the pitch (design `01-O-pitch--short`): what a pre-mortem is, the three steps, the six things a decision needs, and "Test your decision". A second page, "How it works, in full" (`01-O-how`), tells the whole method on one long page. Both are static: nothing is stored and no account is needed. The facilitator console, which sits at `/` today, moves to `/console/` so the pitch can have `/`. This spec also registers every page route the owner journey uses, so later specs only add screens.

**Goal.** A visitor to the app's address reads the pitch and the full method, and can start testing a decision or go to sign-in.

## Assumptions

- The console moves to `/console/`; `/press-days/<id>/` stays as it is. Signed in or not, `/` shows the pitch.
- Any path the app doesn't know renders the pitch (today it renders the console). Until later specs build them, `/story/`, `/sign-in/`, `/account/`, `/home/` and `/pre-mortems/…` land there, so no link is dead.
- The owner pages, like the console, answer 404 through the tunnel: owners use the deploy's own address in the alpha.

## Acceptance criteria

- [x] **Routes.** `/` renders the pitch, `/how-it-works/` the full page, `/console/` the facilitator console exactly as `/` did (sign-in form when signed out, press-day list when signed in). "All press days" pushes `/console/`. Django serves the app page (as `app_page` does for `join/`) at `/how-it-works/`, `/how-it-works/steps/`, `/console/`, `/story/`, `/sign-in/`, `/account/`, `/home/` and every path under `/pre-mortems/`, so a reload works on staging.
- [x] **Tunnel.** `config/tunnel.py` answers 404 through the tunnel for the exact paths `/console/`, `/how-it-works/`, `/how-it-works/steps/`, `/story/`, `/sign-in/`, `/account/`, `/home/` (keeping `/`), and the prefixes `/pre-mortems/` and `/api/pre-mortems/`. Its docstrings describe the new lists. Its test covers each.
- [x] **Stale references.** `docs/architecture.md`, `scripts/deploy.sh`'s closing message and the comment above `App` name `/console/` for the console. Tests that visit `/` for the console (`App.test.tsx`) visit `/console/`.
- [x] **Pitch.** Every string in `docs/design/design-reference/specs/01-O-pitch--short.md`'s Copy section appears, in order, with the layout of its screenshot: the site bar ("Pre-Mortem · early alpha", "How it works", "Sign in", "Test your decision"), the Masthead with "Dated the day it might fail", the hero ("The plan failed." / "Everyone had a piece of why."), the three numbered steps, the "Off the record stays off." line, the six criteria, the closing "Start with the first three." band and the footer. Item texts (step titles, criteria lines) come from `source/01-O-pitch--short.dc.html`. Both "How it works" links go to `/how-it-works/`, as the design has them, until `owner-how-it-works-steps` changes the hero's.
- [x] **How it works.** Every string in `specs/01-O-how.md`'s Copy section and every list item in `source/01-O-how.dc.html` (sources, the four breaks, the session flow, rules, stats, what you keep, the six criteria with their "when" lines) appears, including the two fixed sentences word for word: "Unshared notes are deleted after the sharing round. Only the count is kept." and "Each of you may hold a piece of why." The "On this page" list links to each section by anchor; "← Front page" goes to `/`; "Privacy" jumps to `#privacy`. The pull quote is unattributed ("From the example session").
- [x] **One accent action.** On each page the only accent-filled controls are "Test your decision" buttons. On the pitch, "How it works" and "How it works, in full" are ink-outline pills; on `/how-it-works/` the site bar's "How it works" is an underlined text link with `aria-current="page"`. "Sign in" is a text link.
- [x] **Components.** Masthead and Headline come from `frontend/src/ui`. The how page's off-the-record, session-flow and privacy blocks are built from tokens to the source's layout, not from `OffRecordCard` or `PhaseStrip`, whose phone and console wording doesn't fit. Colours, spacing and type come from `tokens.css`. Example figures are fixed copy, not data.
- [ ] **Both themes and 360 px.** Both pages follow the device theme and reflow to one column at 360 px with no horizontal scroll; every link and button is at least 44 px tall.

## Edge cases

- A signed-in facilitator opens `/`: sees the pitch, with "Sign in" still in the site bar (no signed-in site bar is designed).
- Old bookmarks to `/` for the console land on the pitch; "Sign in" leads on.
- A deep link to an anchor (`/how-it-works/#privacy`) scrolls to the section.

## Out of scope

- **The interactive chapters (`01-O-how--steps`):** `owner-how-it-works-steps`.
- **Public hosting of the pitch:** the deploy has no public address except the press-day tunnel.
- **Analytics, SEO tags:** not in the design.

## Test plan

- **Frontend (Vitest):** `/` renders the pitch with each Copy string; `/how-it-works/` with each, including both fixed sentences; `/console/` passes today's console tests; "All press days" pushes `/console/`; an unknown path renders the pitch; accent-filled controls are only "Test your decision".
- **Backend (pytest):** each new path returns the app page when `WHITENOISE_ROOT` is set, and 404 through the tunnel.
- **Outside `make check`:** both pages on staging in both themes and at 360 px, compared with the screenshots; `scripts/smoke.py` still passes.

## Deviations

- **Both themes and 360 px** stays unticked: layout and the device theme can't be measured in jsdom. Tests prove every link is a `.site-link` (min-height `--touch-min`) or an `ae-btn`; the reflow and both themes are checked on staging against the screenshots.
- **Pitch** is ticked for its copy, order and links; that the layout matches the screenshot is checked on staging with the item above.
- The Masthead keeps its own type size (the component's sizes stay in `ui.css`); the page only centres it and sets the tagline in capitals, so the name is 24 px rather than the design's 36–60 px. On the how page its tagline is the one string "Printed in advance · Dated the day it might fail".
- The example headline on the how page is `Headline` at `size="sm"`, so it is accent and 40 px as contributors see it, not the source's ink at 34–48 px.
- The source's fixed `width: 1119px; height: 148px` on the method's sources row is dropped: it would scroll sideways at 360 px. The CSV sample keeps its unwrapped lines and scrolls inside its own box.
- Text links ("Sign in", "Privacy", "← Front page", the contents list, the brand link) get a 44 px minimum height the source doesn't give them, as the 360 px criterion asks.
- Until `owner-sign-in` builds `/sign-in/`, "Sign in" on both pages leads to the pitch, as the Assumptions say; the edge case's "leads on" holds once that spec lands. Meanwhile the console is reached at `/console/`, which `make deploy-staging`'s and `make tunnel`'s closing messages now name.
- Display sizes and the source's off-scale gaps (14, 20, 40 px and similar) are kept as raw values, as `ui.css` does for display type; `tokens.css` has no display sizes. Colours, and spacing wherever a token has the value, come from `tokens.css`.
