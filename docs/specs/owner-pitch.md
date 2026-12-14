# Spec: the pitch and How it works, in full

Issue: none · Depends on: none · Builder: agent · Status: queued

**Summary.** The app's front door becomes the pitch (design `01-O-pitch--short`): what a pre-mortem is, the three steps, the six things a decision needs, and "Test your decision". A second page, "How it works, in full" (`01-O-how`), tells the whole method on one long page. Both are static: nothing is stored and no account is needed. The facilitator console, which sits at `/` today, moves to `/console/` so the pitch can have `/`.

**Goal.** A visitor to the app's address reads the pitch and the full method, and can start testing a decision or go to sign-in.

## Assumptions

- The console moves to `/console/`; `/press-days/<id>/` stays as it is. Signed-in or not, `/` shows the pitch.
- "Test your decision" goes to `/story/` and "Sign in" to `/sign-in/`. Until `owner-story-draft` and `owner-sign-in` are built, those two routes show the facilitator console's sign-in (today's `SignIn` form) so no link is dead.
- The pitch, like the console, answers 404 through the tunnel: owners use the deploy's own address in the alpha.

## Acceptance criteria

- [ ] **Routes.** `/` renders the pitch, `/how-it-works/` the full page, `/console/` the facilitator console exactly as `/` did (sign-in form when signed out, press-day list when signed in). Every in-app link and `pushState` that pointed the facilitator at `/` (the "All press days" button) now points at `/console/`. Django serves the app page for `/how-it-works/`, `/console/`, `/story/` and `/sign-in/` (as `app_page` does for `join/`), so a reload on each works on staging.
- [ ] **Tunnel.** `config/tunnel.py` adds `/console/`, `/how-it-works/`, `/story/` and `/sign-in/` to what answers 404 through the tunnel; `/` stays on that list. Its test covers each new path.
- [ ] **Pitch.** Every string in `docs/design/design-reference/specs/01-O-pitch--short.md`'s Copy section appears, in that order, with the layout of its screenshot: the site bar ("Pre-Mortem · early alpha", "How it works", "Sign in", "Test your decision"), the Masthead with "Dated the day it might fail", the hero ("The plan failed." / "Everyone had a piece of why."), the three numbered steps, the "Off the record stays off." line, the six criteria (1 Not committed yet … 6 You go last), the closing "Start with the first three." band and the footer. Strings shown only in the screenshot (step titles, criteria lines) are taken from `source/01-O-pitch--short.dc.html`.
- [ ] **How it works.** Every string in `specs/01-O-how.md`'s Copy section appears, including its two fixed sentences word for word: "Unshared notes are deleted after the sharing round. Only the count is kept." and "Each of you may hold a piece of why." The "On this page" list links to each section by anchor; "← Front page" goes to `/`; "Privacy" in the site bar jumps to the "On and off the record" section.
- [ ] **One accent action.** On each page, the only accent-filled controls are "Test your decision" buttons; "How it works" and "How it works, in full" are ink-outline; "Sign in" is a text link.
- [ ] **Components.** Masthead, Headline, OffRecordCard, PhaseStrip and GroupBoard come from `frontend/src/ui`; colours, spacing and type come from `tokens.css`. The example figures (stats, CSV rows, the Ade quote) are fixed copy, not data.
- [ ] **Both themes and 360 px.** Both pages follow the device theme and reflow to one column at 360 px with no horizontal scroll; every link and button is at least 44 px tall.

## Edge cases

- Signed-in facilitator opens `/`: sees the pitch; the site bar still says "Sign in" (signed-in state on the pitch comes with `owner-sign-in`).
- Old bookmarks to `/` for the console: land on the pitch; "Sign in" leads on.
- A deep link to an anchor (`/how-it-works/#privacy`) scrolls to the section.

## Out of scope

- **The interactive chapters (`01-O-how--steps`)**: their own spec, `owner-how-it-works-steps`.
- **Public hosting of the pitch** beyond the laptop: the deploy has no public address except the press-day tunnel.
- **Analytics, SEO tags:** not in the design.

## Test plan

- **Frontend (Vitest):** `/` renders the pitch with each Copy string; `/how-it-works/` with each, including both fixed sentences; `/console/` renders today's sign-in and console tests unchanged (moved path); "All press days" pushes `/console/`; exactly one accent-filled control kind per page (by class).
- **Backend (pytest):** each new path returns the app page when `WHITENOISE_ROOT` is set, and 404 through the tunnel.
- **Outside `make check`:** both pages on staging in both themes and at 360 px, compared with the screenshots; `scripts/smoke.py`'s `/` check still passes.

## Deviations

- (none yet)
