# Spec: one demo window, from the owner's story to edition day

Issue: none · Depends on: demo-cast · Builder: agent · Status: built

**Summary.** `make demo STORY=1` opens one page, the demo window, at `/demo/`. It plays the whole story as a presentation: a scripted owner writes the story and sets up the room, a scripted facilitator accepts, practises and opens press day, the room runs press day phase by phase, and the owner works through the debrief, follow-ups, both check-ins and edition day. Nothing in the panels takes clicks. One "Next step" button (or → or space, for a presentation clicker) moves every step forward. The layout follows the act: one large frame in setup, which switches between the owner's and the facilitator's screen with a clear marker, all four panels on press day, and one large owner frame after print. Every panel is drawn at its real size and scaled to fit, so zooming the browser out enlarges them all. "Restart" replays the story from the start.

**Goal.** One person can present the full flow end to end, from an owner testing a decision to completed follow-ups, from one browser window on one laptop, by pressing one key.

## Assumptions

- Kitt's answers (Dec 15): one Next per phase on press day (about ten presses), one setup frame that switches between owner and facilitator with a clear marker, and restart by replaying from the start (no Back).
- Every panel borrows a scripted actor's session for `GET` requests only, so the browser needs no sign-in and no panel can write.
- Check-ins and edition day have no server-side date gate, only "printed". Proofs opens press day only within a day of its date, so the owner schedules press day for today, with the story's commitment at today + 30 days and edition date at today + 120.

## Acceptance criteria

- [x] **Command.** `make demo STORY=1` passes `--story` through `scripts/dev.py --demo` to `manage.py demo`, on a fresh demo database. It prints "Demo window: http://localhost:5173/demo/". `STORY` with `TO` exits non-zero from `scripts/dev.py` before the database is deleted or any server starts. `make demo` without `STORY` is unchanged.
- [x] **The script.** The scenario in `backend/pressday/demo.py` gains the owner's account, room, roles, schedule and post-print answers, and the facilitator's practice choice. Every actor acts only through the real API with its own cookie jar and CSRF token: the owner through the owner's endpoints, the facilitator `demo` through the invite, facilitating and press-day endpoints, and the cast through the phone's.
- [x] **The steps, one per Next.** Setup, owner: 1 story and account, 2 pledge, 3 room, 4 roles (invites `demo`). Setup, facilitator: 5 accept the invite, 6 practice, 7 confirm. Owner: 8 schedule for today. Facilitator: 9 open press day from proofs; the cast and the owner join (the owner with its account email, so press day recognises it). Press day, one step per phase: the facilitator plays the room (the existing fast-forward) to the start of 03, 04, 05, 06b, 07, 08 and 10, then waits for the cast's closing answers and the owner's call and prints (`/close/`); opening reads the join code from `/api/facilitating/<pk>/`. After print, owner: debrief, follow-ups, follow-up edition, go/no-go, edition day and close. A step that takes time (writing time in 04, the cast's turns) finishes before the next press is taken.
- [x] **Demo API, DEBUG only.** `GET /api/demo/` returns `{"step", "of", "act", "actor", "caption", "busy", "finished", "panels"}`: `act` is `setup`, `press_day` or `after`; `actor` is `owner`, `facilitator` or `room`; `caption` says what the last step did and what Next does; `panels` maps `console`, `screen`, `phone` and `owner` to a path or null (in `setup` and `after` only the acting role's panel is shown). `POST /api/demo/next/` (CSRF; no sign-in, since the browser no longer signs in) asks for the next step and returns `202`, or `409 {"error": "..."}` while a step is running or after the last one. `POST /api/demo/restart/` (CSRF) asks for a replay from the start and returns `202`. All three answer `404` unless `DEBUG` is on and a demo is running, and `/demo/` and `/api/demo/` are laptop-only through the tunnel. The new fields and a restart flag go into the branch's unmerged `0023_demo_state` migration, rewritten in place.
- [x] **Panel sessions, DEBUG only.** A request carrying `X-Demo-Panel: console`, `phone` or `owner` is served with that actor's session, only for `GET`. Any other method with the header gets `403`, and the response sets no cookies. The frontend sends the header from the frame's name (`demo-panel:<name>`). Through the tunnel the header is ignored.
- [x] **Restart.** Restart deletes only what the story made: the press day opened from the owner's pre-mortem (its contributors, session and edition cascade with it), then the owner's account (its pre-mortem, room, invite and check-ins cascade), resets the script to step 0 with fresh actors, and keeps the facilitator account. It never deletes anything else in the database. Their stale Django session rows are left to expire.
- [x] **Acts and layouts.** In `setup` the window shows one large frame, the acting role's panel (owner or console, remounted when the actor changes so it borrows that actor's session), with a full-width marker above it naming whose screen it is ("The owner's laptop" or "The facilitator's laptop") in that actor's colour. The marker animates when the actor changes. In `press_day` it shows the console, the shared screen, a contributor's phone and the owner's phone. In `after` it shows one large owner frame.
- [x] **Scaled panels.** Each frame is drawn at a fixed size for its device (laptop 1280×800, shared screen 1600×900, phone 390×844) and scaled to fit its cell, keeping its proportions. The cells fill the window, so zooming the browser out makes every panel larger. On press day the console and the screen share the top row and the two phones sit at true phone proportions beside them.
- [x] **Driving.** A bar above the panels shows the actor, the caption, "Step N of M", "Next step" and "Restart". → and space press Next when focus isn't on a button. Next is disabled with "Working…" while a step runs.
- [x] **It can't go stale.** `test_demo_story.py` plays every step through `Story.step` and the window's API (pace 0), reaching edition day closed, and checks each act's panels, the owner's go/no-go call and the follow-up edition statuses. A restart test checks that only demo data goes and the story starts again.
- [x] **Both themes.** The window's own chrome uses the existing tokens.

## Edge cases

- **Next pressed while a step runs:** `409`; one step per press.
- **A step's API call is refused:** the caption says so, the step stays, and Next tries it again.
- **A panel header on a write:** `403`.
- **Restart mid-step:** the running step finishes, then the replay starts.
- **DEBUG off:** the demo API and the panel header do nothing; the page says "The demo runs only with make demo STORY=1."

## Out of scope

- **Back:** steps happen in the database, so going back means replaying; Restart covers it.
- **Clicking inside panels:** every panel is read-only by design.
- **Fast-forward (`TO`) in story mode,** and screenshots or video of the window.

## Test plan

- **Backend:** demo API (`404` without DEBUG, `409` rules, CSRF, restart), panel middleware (GET only, `403` on writes, no cookies), restart's deletes, the end-to-end story through `Story.step`, and the tunnel's laptop-only paths.
- **Frontend:** the header from the frame name; each act's layout; the actor marker; Next disabled while busy; → and space; restart; scaling keeps proportions.
- **By hand:** `make demo STORY=1` in Chromium at 1600 px and at 67% zoom, through the whole story.

## Deviations

- **Press day's layout stacks the console over the shared screen on the left, with the two phones side by side at full height on the right,** rather than console and screen sharing the top row. Phones are tall: beside a stacked pair every panel comes out larger at a 16:9 window, and the screen's 16:9 page fits a half-height cell better than a half-width one.
- **The banner reads "Press day · the room" through press day,** including the step that opens it, since all four panels show then; after print it reads "The owner's laptop", including the print step itself, whose frame is the owner's.
- **Steps: 22,** not "about 23": 9 in setup, 7 phases and the print, then 5 for the owner.
- **Space and → press Next wherever focus is, except a text field,** and each button gives up focus when pressed. Otherwise a clicker's space after pressing Restart would press Restart again.
- **The busy flag in the API also covers a press not yet taken:** `busy` is true from the moment Next or Restart is asked for, so the window disables Next at once.
- **The migration `0023_demo_state` was rewritten in place,** as the spec allows; it isn't on `main`.
- **By hand:** `make demo STORY=1` was run in Chromium at 1600×900 through all 22 steps (about 2 minutes 15 seconds at the default pace; 05 takes the longest, about 20 seconds) and at a 67%-zoom viewport, with no console errors; Restart then Space was run live and sent one restart and one next.
