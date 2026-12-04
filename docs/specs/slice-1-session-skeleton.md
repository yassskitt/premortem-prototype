# Spec: slice 1, the press-day skeleton

**Summary.** A signed-in facilitator creates a press day (the decision's name, the edition date and the story, fixed from then on; this departs from the brief, which fixes them before press day, and the brief's author approved it on Dec 4) and gets a join code and a shared-screen link. Anyone with the code joins from a phone by name; the facilitator can remove people. There is no list of who's expected (decided Dec 4), so the room count is "n here" and there's no admit step. The console advances through the phases, forward only, and every phone and the shared screen follow within a second. A phone that reloads or closes comes back where it was. Phase 02 has its content; later phases show only their number and name until their slice. The Tasks demo is removed.

**Goal.** A facilitator runs the skeleton of a press day: the room joins, sees the story, and follows the facilitator from phase to phase.

## Acceptance criteria

- [x] **Create.** `POST /api/press-days/` (signed in) with a decision name (1–120 characters), an edition date as `YYYY-MM-DD` and a story (1–5000) returns `201` with a 6-character join code (no `0`, `O`, `1` or `I`) unique among press days, and a shared-screen link carrying a random token. Nothing on a press day can be edited afterwards. Bad input returns `400 {"error": ...}`.
- [x] **Ownership.** Signed out, every facilitator endpoint returns `401` (a write without a CSRF token gets `403` from the CSRF check first). Another facilitator's press day returns `404`, on every endpoint. `GET /api/press-days/` lists only your own, newest first.
- [x] **Join.** `POST /api/join/` with a code and a name (1–40 characters, trimmed) adds a contributor and remembers them in this browser's Django session. An unknown code returns `404`; a name an active contributor in that press day already has (compared with Python's `casefold`, since SQLite folds only ASCII) returns `400`; joining at phase 10 returns `409`.
- [x] **Late join (L1).** A contributor who joins after phase 02 is let in and shows on the console as a Hold, "Joined late", until the facilitator acknowledges it (then Ack'd).
- [x] **Remove.** The facilitator removes a contributor. Their phone then shows that they were removed, and that browser can't rejoin that press day.
- [x] **Advance.** `POST /api/press-days/<id>/advance/` with the phase the console is showing moves to the next phase in 02, 03, 04, 05, 06b, 07, 08, 10. A stale phase returns `409` and changes nothing, even when two requests arrive at once (a conditional update), so two tabs can't skip a phase. At 10 it returns `409`. There is no going back.
- [x] **Sync.** Console, phones and screen poll their own state endpoint every 500 ms and show the new phase within 1 second of an advance.
- [x] **Rejoin.** Reloading or reopening a phone in the same browser shows the same name and the current phase, with no join form.
- [x] **Surfaces, phase 02.** Console: a phase track (01 shown as skipped), the joined names with Remove, "n here", live checks, and Advance as the one accent action. Phone (`/join/`, the code prefilled from `?code=`): "You're in, \<name\>", the story, waiting for the facilitator. Screen (`/screen/<token>/`, no sign-in): masthead with the edition date, the join code, the story and "n here", never a contributor's name; for an unknown token its state endpoint returns `404` and the page says there's no press day there. Later phases show their number and name on all three.
- [x] **Routes.** Django serves the app's `index.html` at `/join/`, `/screen/<token>/` and `/press-days/<id>/`, so a reload on any of them works in the deployed build. *(Tests prove Django serves it when `DJANGO_FRONTEND_DIR` is set, which the production image sets; reloading the console and the screen on staging worked, below.)*
- [x] **Tasks removed.** The tasks app, its endpoints, UI, tests and its one migration are gone (removed with the app, not edited; existing databases keep the table, below). `GET /api/csrf/` stays at the same path, moved into the accounts app. Every write endpoint refuses a request without a CSRF token with `403`. `scripts/smoke.py` checks `/api/auth/me/` instead of tasks and, in full mode, posts a sign-in with an unknown username and expects `401`, which exercises the CSRF and secure-cookie path while writing nothing; its request helper learns to accept an expected error status. `/healthz` stays as written in `config/urls.py`, which `make verify-deploy` patches to make a failing build. *(The smoke test runs against a live server in both modes in `make check`; `make deploy-staging` and `make verify-deploy` run on the host.)*

## Edge cases

- The `tasks_task` table stays in existing databases, unused, so a rollback to the slice 0 image still finds it.
- A removed contributor can rejoin from another browser; the facilitator removes them again.
- A phone whose browser lost its session can't reclaim its name; the facilitator removes the old entry and the person joins again.
- Signing out clears that browser's whole Django session, including any press day it joined as a contributor. Phones and the screen use their own browsers (or Chrome profiles), so the facilitator signing out doesn't affect them.
- A wrong screen token returns `404`.

## Out of scope

- **A list of who's expected, "n of 6" and admitting unlisted joiners:** the brief's author chose no list on Dec 4.
- **QR code:** slice 2, which gives the phones an address to scan.
- **Marking the owner:** slice 4, the first slice that uses it.
- **Read-aloud script:** the brief has no text for it yet.
- **Private confidence:** slice 3.
- **06a and 09 in the track:** slices 8 and 9.
- **Closing, deleting or listing others' press days:** the corrected edition (slice 7) closes one; nothing else asks for these.
- **Join-code throttling:** slice 2, with the public address.

## Ledger and docs

"Per-user data" closes: press days belong to their facilitator. "Unauthenticated task API" closes with Tasks. The stage line adds contributor names. Polling keeps one process, so "Move from SQLite to Postgres" stays quiet. `docs/architecture.md` and the README replace Tasks with press days. `CLAUDE.md` names `tasks/test_api.py` as its example backend test; it is human-owned, so the person updates it.

## Test plan

- **Backend (pytest):** create and each `400`; `401` signed out and `404` for another facilitator on every endpoint; join, each refusal, late join and acknowledge; remove and the removed phone's state; advance, stale and last-phase `409`s; each state endpoint, with the screen's carrying no names; `403` without a CSRF token on every write; the routes serving `index.html`; the smoke test against a live server in both modes.
- **Frontend (Vitest, fake timers):** each surface shows an advance within 1 second of the server's state changing; phone join, rejoin on load and removed state; console remove and acknowledge; the screen shows no names.
- **By hand, on the host:** staging in Chrome with one profile for the console and two for phones, plus a screen window: join, advance and see all follow, remove, reload a phone, join late. `make deploy-staging` passes its smoke test, and `make verify-deploy` passes every scenario. Keep the windows side by side: Chrome slows timers in hidden windows.

Host results, 2026-12-04: the person deployed this branch to staging with `make deploy-staging` (at `b12702c`), which passed its smoke test against the image, and confirmed in Chrome profiles that the by-hand steps worked as described: joining from two phones with the count on the console and the screen, both phones and the screen following an advance, a reloaded phone coming back to its place, a removed phone being told, a late join held until acknowledged, and the console and screen reloading on their own addresses. `make verify-deploy` on this branch, after the merge of `main`, passed all 26 scenarios. Safari wasn't part of the check.

## Deviations

- **Joining twice from one browser.** The spec doesn't say what happens when a browser that already has a place in a press day joins it again. It gets its existing place back (`200`, its original name) rather than a second contributor, so opening the join link again and joining keeps one place. Two joins sent at the same instant from a browser with no place yet can both get in; the facilitator removes the extra.
- **A phone can move on to another press day.** The spec doesn't say what a phone that has joined one press day does with another's link. A joined phone has a "Join a different press day" button, a join link with a different code shows the join form, and a removed phone shows the form under the notice that it was removed, so a phone used once (in a rehearsal, say) isn't stuck there. Leaving the view doesn't give up the place: a reload returns to it until the phone joins elsewhere, and the old press day counts the phone until the facilitator removes it. The server still refuses a removed browser for the press day it was removed from; the phone's state carries the join code so the page can tell a link's code from its own.
- **The phone names the decision.** At phase 02 the phone shows the decision's name above "You're in, \<name\>", as the console and the screen do, so the story has a title. In later phases it shows "Joined as \<name\>" under the phase, which the Rejoin criterion needs.
- **A list of your press days.** The console's home page lists your press days, with Open, beside the create form. The spec names the list endpoint but no page for it; without one, a facilitator who leaves a press day's address can't get back to it.
