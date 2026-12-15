# Spec: one demo window, from the owner's story to edition day

Issue: none · Depends on: demo-cast · Builder: agent · Status: built

**Summary.** `make demo` gains a whole-story mode that opens one page, the demo window, at `/demo/`. It shows four panels side by side: the facilitator's console (the only one that takes clicks), the shared screen, one cast member's phone, and the owner's phone. A scripted owner writes the story, signs the pledge, sets up the room and invites the facilitator. The person accepts and practises in the console, the owner then schedules press day for today, and the person opens and runs press day from proofs. After print, the scripted owner works through the debrief, follow-ups, both check-ins and edition day. A "Next step" button above the panels moves the owner on, so the person sets the pace of the whole story from one window.

**Goal.** One person can show the full flow end to end, an owner testing a decision through the corrected edition to completed follow-ups, from one browser window on one laptop.

## Assumptions

- "Owner phone instead of owner panel" means the owner's panel is phone-sized (360 px wide) and shows whatever the owner sees: their pages before and after press day, and their phone (`/join/`) during it.
- Every panel is same-origin, so in a normal browser they would share one login. Read-only panels instead borrow the scripted actor's session for `GET` requests only (below). The console keeps the browser's own session, so its writes go through CSRF as usual.
- Check-ins and edition day have no server-side date gate, only "printed", so nothing here moves the clock. Proofs only opens press day within a day of its date, so the owner schedules press day for today.
- Story dates are relative to the day the demo runs: commitment today + 30 days, edition date today + 120 days, press day today (so the gap reason S2 is not needed), with the room's budgeted minutes as the slot length.

## Acceptance criteria

- [x] **Command.** `make demo STORY=1` passes `--story` through `scripts/dev.py --demo` to `manage.py demo`. It runs on a fresh demo database as `make demo` does, and prints "Demo window: http://localhost:5173/demo/" plus the facilitator's username and password. `STORY` with `TO` exits non-zero from `scripts/dev.py`, before the database is deleted or any server starts. `make demo` without `STORY` is unchanged.
- [x] **Scripted owner.** The scenario in `backend/pressday/demo.py` gains the owner's account email and the story's pre-press-day answers (story with relative dates, pledge, room list of the five non-owner cast members, since the owner can't list themself, roles inviting the facilitator `demo`, schedule for today) and post-print answers (debrief, follow-ups sent, follow-up edition statuses, go/no-go call and note, edition-day signs). The owner acts only through the real owner API (`/api/owners/`, `/api/pre-mortems/...`), with its own cookie jar and CSRF token, one step per "Next step".
- [x] **The steps, in order.** 1 story and account, 2 pledge, 3 room, 4 roles (invites `demo`); the console's turn: the person accepts the invite, runs the practice and confirms; 5 schedule (refused by the API until the invite is accepted and confirmed); the console's turn again: the person opens press day from proofs; then story mode reads the join code from `/api/facilitating/<pk>/`, and the cast and the owner join by the join code (the owner with its account email, so press day recognises it) and press day runs as `make demo` autopilot; after print, 6 debrief, 7 send follow-ups, 8 follow-up edition, 9 go/no-go, 10 edition day and finish. "Next step" is disabled, with "Waiting on the console", while the console's turn or press day is in progress.
- [x] **Demo API, DEBUG only.** `GET /api/demo/` returns `{"step", "label", "waiting_on_console", "panels": {"console", "screen", "phone", "owner"}}`, each panel a path. `POST /api/demo/next/` (CSRF, signed-in facilitator) queues the owner's next step and returns `202`, or `409 {"error": "..."}` while waiting on the console or after the last step. Both answer `404` unless `DEBUG` is on and a demo is running. "Signed-in facilitator" here means the user `demo`, since a fresh database gives it no staff flag. The demo process and the API share this state, and the panel sessions below, through one new DEBUG-only table (`DemoState`, one row, one migration), since there is no shared cache.
- [x] **Panel sessions, DEBUG only.** A request carrying `X-Demo-Panel: phone` or `owner` is served with that actor's session from the running demo, only for `GET`, only with `DEBUG` on; any other method with the header gets `403`, and the response sets no cookies. The frontend's `api.ts` adds the header when the page was opened with `?panel=<name>`. Without a running demo the header is ignored. The swap sits between `SessionMiddleware` and `AuthenticationMiddleware`, and cookie stripping sits outside `SessionMiddleware`. `api.ts` reads `?panel=` once at load and keeps it in `sessionStorage`, so in-app navigation can't drop it.
- [x] **The window.** `/demo/` polls `GET /api/demo/` about once a second, shows the step label and "Next step", and sets each iframe's `src` to its panel's path (with `?panel=` for the two phones). The console iframe is interactive; the other three have `pointer-events: none` and `tabindex="-1"`. The cast phone follows the first cast member who isn't the owner.
- [x] **Facilitator in the console.** The console panel starts at `/sign-in/` for the facilitator if the browser isn't signed in, then shows `/facilitating/`, then the invite (`/invites/<token>/`) once step 4 is done, then the console's own pages from there; the person navigates inside the console as normal.
- [x] **Story mode waits for the real press day.** In story mode `Demo.start` doesn't create a press day; it waits for the one proofs creates from the pre-mortem, then seats the cast. The owner joins with its account email (not `name@example.com`), so press day recognises it.
- [x] **It can't go stale.** `test_demo.py` gains a story-mode test that plays every owner step and the facilitator's setup in-process (pace 0) and reaches edition day finished, checking the owner's go/no-go call and the follow-up edition statuses are saved.
- [x] **Both themes.** The window's own chrome uses the existing tokens.

## Edge cases

- **"Next step" pressed twice quickly:** the second press returns `409` until the first step is done; one step runs per press.
- **A panel header on a write:** `403`, so a read-only panel can never act as the owner or a cast member.
- **The person signs out in the console:** the console panel shows sign-in again; the scripted actors are unaffected.
- **Someone takes the cast phone's seat from another browser:** the phone panel shows the moved state, as the cast member does.
- **DEBUG off (staging, production):** `/demo/`'s API and the panel header do nothing; the page shows "The demo runs only with make demo."

## Out of scope

- **A clickable owner or phone panel:** Kitt chose the console as the only interactive panel.
- **Moving the clock between print and the check-ins:** they open early, so the story needs no time travel.
- **Fast-forward (`TO`) in story mode:** a later spec if the full story proves too long to demo.
- **Screenshots or video of the window.**

## Test plan

- **Backend:** demo API (`404` without DEBUG, `409` rules, step order), panel-session middleware (GET only, `403` on writes, no cookies set, ignored without a demo), and the story-mode end-to-end test.
- **Frontend:** `api.ts` adds the header only with `?panel=`; the window renders four iframes, disables "Next step" while waiting, and only the console iframe takes pointer events.
- **By hand:** `make demo STORY=1` on the host, run the whole story in Chrome at 1440 px, and check that each panel shows the right page at each step.

## Deviations

- **Panels are named by the iframe, not `?panel=`.** The window gives each read-only frame the name `demo-panel:<name>`, and `api.ts` (through `demoPanel.ts`) sends `X-Demo-Panel` from `window.name`. Same-origin frames share one `sessionStorage`, so the spec's way would have leaked one panel's name into the others; a frame's name is its own and survives every navigation inside it.
- **The console panel starts at `/console/`,** the facilitator's sign-in, not `/sign-in/`, which is the owner's. It then suggests the invite, proofs and the press day's console; the person moves between pages inside it as normal, and the window changes the frame only when its suggested page changes.
- **The shared screen panel has no borrowed session:** it reads by its public link, so it needs none. Before press day the screen and phone panels show "Opens on press day."
- **A panel's write is refused whatever the panel's name,** once a demo is running, and a read with an unknown name keeps the browser's session (with cookies still stripped).
- **The story's name is its own scenario field** (`story_name`, at most 40 characters), since the press day's `decision_name` is longer than a pre-mortem's name allows. The owner's email is `morgan.reyes@example.com`, so a test fails if the owner joins with the cast's default email instead of its account's.
- **The panel middleware sits before `SessionMiddleware`,** not between it and `AuthenticationMiddleware`. It swaps the session cookie in `request.COOKIES`, which `SessionMiddleware` then reads, and strips cookies from the response on the way out, so one middleware does both halves.
- **The window polls every 500 ms** with the app's shared `usePoll`, rather than about once a second.
- **By hand:** `make demo STORY=1` was run in the container with Chromium at 1600 px: sign-in in the console panel, four Next steps, the console's turn through the API, scheduling and opening press day, with all four panels showing the right pages and the owner recognised on its phone. Running the room to print and the five owner steps after it were covered by `test_demo_story.py`, not by hand.
