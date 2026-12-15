# Spec: one demo window, from the owner's story to edition day

Issue: none · Depends on: demo-cast · Builder: agent · Status: built (v6)

**Summary.** `make demo STORY=1` opens one page, the demo window, at `/demo/`. It plays the whole story as a presentation in ten steps: the owner puts a decision to the test, a facilitator takes it on, press day opens, the room runs it, the corrected edition is printed, and the owner acts on it and makes the call. Nothing in the panels takes clicks, and there are no buttons to press: the space bar (or →, for a presentation clicker) moves it on, landing on a step and then playing each of its parts. A large bar at the top tells the story: whose turn it is, in that role's colour, what happens, and why it matters. A running log down the left, like a chat, says who did what. Each step shows at most two frames, the ones that show the why. A progress bar along the bottom shows how far the story has come. Every frame is drawn at its real size and scaled to fit, so zooming the browser out enlarges them. At the end, space goes to How it works; a small "Restart" replays the story from the start.

**Goal.** One person can present the full flow end to end, from an owner testing a decision to completed follow-ups, from one browser window on one laptop, by pressing one key.

## Assumptions

- Kitt's v6 feedback (Dec 15, after a walkthrough): the owner's laptop opens on the new story form (`/story/`), and each part's frame shows the page where that part's action happens — writing up the decision lands on the completed story form (`/pre-mortems/<id>/edit/`), not the owner's home.
- Kitt's v6 option (Dec 15, 12:23 PT): no buttons; the space bar moves both steps and their parts forward, a press each; a running log down the left, like a chat, says who did what (the room's activity grouped as "The room"); a progress bar instead of "N / 10". v5 (Play and Next step buttons) stays in the branch history at 86c540a.
- Kitt's v5 feedback (Dec 15, 12:00 PT): separate Play and Next. Play sits at the top right of the story bar; Next step stays below, disabled until the step has played. A step with no parts to play has no Play. Each part shows a note at the bottom for context.
- Kitt's v4 feedback (Dec 15, 11:46 PT): Next did two things; split it into Play and Next step, 20 presses for 10 steps: land, read the why, Play, Next step. The last button goes to the How it works page.
- Kitt's v3 feedback (Dec 15, 11:23 PT, approved 11:24): the role change wasn't notable enough; at most 10 steps; the top bar tells the story and should be prominent, with the why; no "Next: …" preview; at most two frames, the screen with a contributor's phone on press day and the console only at the open and on the record.
- Kitt's answers (Dec 15): one Next per phase on press day (about ten presses), one setup frame that switches between owner and facilitator with a clear marker, and restart by replaying from the start (no Back).
- Every panel borrows a scripted actor's session for `GET` requests only, so the browser needs no sign-in and no panel can write.
- Check-ins and edition day have no server-side date gate, only "printed". Proofs opens press day only within a day of its date, so the owner schedules press day for today, with the story's commitment at today + 30 days and edition date at today + 120.

## Acceptance criteria

- [x] **Command.** `make demo STORY=1` passes `--story` through `scripts/dev.py --demo` to `manage.py demo`, on a fresh demo database. It prints "Demo window: http://localhost:5173/demo/". `STORY` with `TO` exits non-zero from `scripts/dev.py` before the database is deleted or any server starts. `make demo` without `STORY` is unchanged.
- [x] **The script.** Every actor acts only through the real API with its own cookie jar and CSRF token: the owner through the owner's endpoints, the facilitator `demo` through the invite, facilitating and press-day endpoints, and the cast through the phone's.
- [x] **Ten steps, a space press for each landing and each part.** The window opens on step 1, with nothing played. Each press of space (or →) plays the step's next part, or once all have played, lands on the next step: its what, its why and its frames as they stand. A step of one part (4, the headline, and 5, off the record) plays in the press that lands on it. A press while a part plays does nothing. A refused part stays, and the next press retries it. After the last part, space (and a link at the end of the log) goes to `/how-it-works/`. Twenty-nine presses in all: nine landings and twenty parts (steps 4 and 5 land and play in one press). The owner's laptop opens on the new story form (`/story/`), and each part's frame shows the page where that part's action happens: the written-up decision on the completed story form, then the pledge, the room and the roles each on their own page, and likewise the debrief, follow-ups, go/no-go and edition day. The owner's roles call also sets the console's page to the invite, so step 2 lands on it; opening press day sets the owner's page to the pre-mortem. A frame whose page isn't open yet (the shared screen before step 3's second part) says "Not open yet."
- [x] **The log.** Down the left, a running list like a chat: a heading for each step landed on ("4 The headline: it has already failed."), then a message for each part as it starts, headed by who does it (Morgan, The facilitator or The room) in that role's colours. The room's activity is one message per part, never one per person. A retry after a refusal adds no second message. It scrolls to the newest line.
- [x] **The progress bar.** Along the bottom, a segment per step, sized by its parts and filled by those played, with the current step outlined in its role's colour. Beside it, a quiet "Space" key hint ("Playing…" while a part plays) and a small "Restart" text button; no other buttons.
  1. *Owner:* story and account, pledge, room, roles (invites `demo`). Frame: the owner's laptop, opening on the new story form.
  2. *Facilitator:* accept the invite, practice, confirm. Frame: the console.
  3. *Facilitator:* the owner schedules press day for today and the facilitator opens it; the cast and the owner join. Frames: console and shared screen.
  4. *Room:* play to the start of 03, the headline. Frames: shared screen and a contributor's phone.
  5. *Room:* to 04, off the record. Frames: screen and phone.
  6. *Room:* to 05, then 06b, on the record. Frames: screen and console.
  7. *Room:* to 07, then 08, the lead and the correction. Frames: screen and phone.
  8. *Room:* to 10, then print once the closing answers and the owner's call are in. Frames: screen and the owner's laptop.
  9. *Owner:* debrief, follow-ups, follow-up edition. Frame: the owner's laptop.
  10. *Owner:* go/no-go, edition day and close. Frame: the owner's laptop.
- [x] **Demo API, DEBUG only.** `GET /api/demo/` returns `{"step", "of", "actor", "what", "why", "busy", "finished", "shown", "panels", "log", "progress"}`: `step` is the step shown, from 1: `actor` is `owner`, `facilitator` or `room`; `what` says what the step shown does and `why` why it matters (after a refused part, what was refused and that space tries again); `shown` lists the one or two panels the step shows, in order; `panels` maps each shown panel to its path or null; `log` lists `{"kind": "step", "step", "actor", "text"}` and `{"kind": "part", "step", "actor", "who", "text"}` lines; `progress` lists each step's `{"parts", "done"}`. Nothing says what the next step is. `POST /api/demo/next/` (CSRF; no sign-in) asks for the next press and returns `202`, or `409 {"error": "..."}` while a part plays or a press or restart is waiting, or after the last part. `POST /api/demo/restart/` (CSRF) returns `202`. All three answer `404` unless `DEBUG` is on and a demo is running, and `/demo/` and `/api/demo/` are laptop-only through the tunnel. The fields go into the branch's unmerged `0023_demo_state` migration, rewritten in place.
- [x] **Panel sessions, DEBUG only.** A request carrying `X-Demo-Panel: console`, `phone` or `owner` is served with that actor's session, only for `GET`. Any other method with the header gets `403`, and the response sets no cookies. The frontend sends the header from the frame's name (`demo-panel:<name>`). Through the tunnel the header is ignored.
- [x] **Restart.** Restart deletes only what the story made (the press day opened from the owner's pre-mortem, then the owner's account), resets to step 0 with fresh actors, and keeps the facilitator account.
- [x] **The story bar.** At the top, full width, in the acting role's colour: the owner's in the accent, the facilitator's in ink, the room's on paper with heavy ink rules. It names the role in capitals ("THE OWNER", "THE FACILITATOR", "THE ROOM"), then the step's what in large display type and its why below it. When the role changes, the bar wipes in from the left and every frame's border takes the new colour.
- [x] **Frames.** One or two frames side by side, each drawn at a fixed device size (laptop 1280×800, shared screen 1600×900, phone 390×844), scaled to fit, keeping proportions. Each frame's share of the width follows its device's aspect ratio, so both fill the height; zooming out makes them larger. A frame is remounted when its panel changes so it borrows that actor's session.
- [x] **It can't go stale.** `test_demo_story.py` plays every step through `Story.step` and the window's API, reaching edition day closed, and checks each step's frames, the owner's go/no-go call and the follow-up edition statuses.
- [x] **Both themes.** The window's chrome uses the existing tokens.

## Edge cases

- **A press while a part plays:** `409`, and the window ignores space; one press at a time.
- **A part is refused:** the why says so, the step stays at that part, and the next press tries it again.
- **A panel header on a write:** `403`.
- **Restart mid-part:** the running part finishes, then the replay starts.
- **DEBUG off:** the demo API and the panel header do nothing; the page says "The demo runs only with make demo STORY=1."

## Out of scope

- **Back:** Restart covers it.
- **Clicking inside panels:** every panel is read-only by design.
- **Fast-forward (`TO`) in story mode,** and screenshots or video of the window.
- **New colour tokens:** the three roles use the existing accent, ink and paper.

## Test plan

- **Backend:** demo API (`404` without DEBUG, `409` rules, CSRF, restart, no next-step text), panel middleware, restart's deletes, the end-to-end story with each step's frames, a refused call retried from itself, and the tunnel's laptop-only paths.
- **Frontend:** the header from the frame name; one and two frames; the role bar's colour and remount on a role change; what and why; Next disabled while busy; → and space; restart; scaling keeps proportions.
- **By hand:** `make demo STORY=1` was run in Chromium at 1600×900 with the space bar through all twenty-nine presses, to the "How it works" link at the end of the log, with no console errors. Zoom and the dark theme were not checked by hand. The two new opening frames — the new story form at `/story/` and the completed form at `/pre-mortems/<id>/edit/` — are covered by the story test and were confirmed live.

## Deviations

- **The owner's frame is the laptop view (1280×800) in every step,** not a phone: the owner's pages are laptop pages, and on press day the owner's frame shows only at print, alongside the screen.
- **Writing up the decision shows the completed story form (`/pre-mortems/<id>/edit/`),** not the pre-mortem home: the frame shows the decision as just written, which the home only summarises. The real app goes straight from the new form to the pledge, so the completed form is a demo-only pause.
- **A refused part reads "Refused: <reason>. Press space to try again."** in the why line.
- **Frame borders are outlines,** drawn in padding outside the scaled page so they never shrink or clip it; the room's are double, like its bar's rules.
- **The "Space" hint and "Restart" stay at the bottom right,** small, though "the buttons go away": without them nothing on screen says how to move on or replay.
- **"Not open yet." shows in a frame before its page exists:** only the shared screen when step 3 lands.
- **By hand:** `make demo STORY=1` was run in Chromium at 1600×900 with the space bar through all twenty-nine presses, to the "How it works" link at the end of the log, with no console errors. Zoom and the dark theme were not checked by hand. The two new opening frames — the new story form at `/story/` and the completed form at `/pre-mortems/<id>/edit/` — are covered by the story test and were confirmed live.
