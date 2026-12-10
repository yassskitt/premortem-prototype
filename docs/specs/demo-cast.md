# Spec: a demo cast, so one person can run a whole press day

**Summary.** `make demo` starts the app with six scripted contributors (the cast) who join, write, share, vote and answer on their own, each as its own phone session through the real API. The person runs the real console and shared screen, so one laptop can run a full room of six. `make demo TO=07` plays the facilitator too, up to the start of a phase, then hands over, so a new feature can be shown without sitting through the earlier phases. Any cast member's seat can be taken from a browser with the rejoin code printed at start. A test runs the whole scenario to the corrected edition, so a change that breaks the demo fails `make check`.

**Goal.** A person can show any phase of a six-person press day, with believable content, from one machine in under a minute of setup.

## Acceptance criteria

- [x] **Command.** `make demo` deletes `backend/demo.sqlite3` (and its `-journal`), then runs `scripts/dev.py`'s migrate step and both servers with `DJANGO_DB_PATH` set to that file's absolute path and `DJANGO_WRITING_SECONDS=30`, plus a third process, `manage.py demo`, which waits until the API answers at `http://127.0.0.1:8000`. `scripts/dev.py` gains a `--demo [phase]` option that adds these; `make dev` runs it without one. Ctrl-C stops all three; if any one exits, the rest stop, as `make dev` does today. *(Ctrl-C checked by hand: `make demo TO=07` run in the container, interrupted, both ports free afterwards.)* `backend/demo.sqlite3` is gitignored. `make dev` and the dev database are unchanged.
- [x] **Facilitator.** `manage.py demo` refuses to run unless `DEBUG` is on, exiting non-zero with a message. It creates the facilitator `demo` in the demo database, with the password from `DEMO_PASSWORD` if set, otherwise a random one. It prints the username and password, then signs in as `demo` over HTTP (`/api/csrf/`, then `/api/auth/sign-in/`, re-reading the `csrftoken` cookie after sign-in, which rotates it) and creates the press day from the scenario (`POST /api/press-days/`).
- [x] **What it prints.** The console URL (`http://localhost:5173/press-days/<id>/`), the shared screen URL, the join URL and join code, and a table of the cast (name, owner or not, rejoin code), all under a heading "Demo ready".
- [x] **The scenario.** A fixed, fictional scenario lives in `backend/pressday/demo.py`: a decision name, edition date and story; six contributors, one of them the owner (listed last); for each, a confidence (1–5), two or three notes, which notes to share on the round's first pass and on the second, which notes to mark "already said" against whose piece, an answer to a clarifying question, a closing confidence, "Said everything?", and the owner's call. It also holds the facilitator's moves used by fast-forward: which pieces to merge and retitle on the board, one question to ask, and a fix, owner and sign for each top item. The scenario's votes give three top items with no tie on the board fast-forward builds. All six seal a confidence in 02, so the room totals at print have enough answers to show.
- [x] **One loop, one step at a time.** The demo runs as a single loop. On each step, the facilitator acts first (in fast-forward only), then each cast member in turn reads its state and makes at most one write. Nothing runs concurrently, so the cast never races itself.
- [x] **The cast acts like phones.** Each member has its own cookie jar and CSRF token, so its own Django session. It joins with its name and the join code, then each step reads `GET /api/phone/` (about once a second in a live demo) and does its part of whatever phase the press day is in:
  - **02:** seals its confidence.
  - **04:** writes its notes, spread over the first half of writing time.
  - **05:** on its turn, shares its scenario note for that pass. With none planned for this pass, it passes; that includes later passes, and turns held only because of a note waiting to be marked "already said". While others speak, it marks its "already said" notes once the named piece is on the record.
  - **06b:** answers any open question to it with its scenario answer, or a short fixed answer when the question is on a piece the scenario doesn't expect.
  - **07:** casts a valid ballot for whatever board it sees. The phone's state doesn't say which item holds which piece, so the cast reads that from the shared screen's state (`GET /api/screen/<token>/`, `board`), which the demo knows because it created the press day. Its scenario votes go to the items holding its chosen pieces, with at most 2 on one, and any votes left over go to the first other items on the board.
  - **10:** sends its closing confidence (only if it sealed one in 02), "Said everything?", and the owner's call if it is the owner.
- [x] **Pacing.** Each action waits a random 1–3 seconds by default, so the room looks alive, and notes are spread over the first half of writing time. The scenario's order of events is fixed. `--pace 0` removes both the waits and the spread, so all notes are written on the first step in 04.
- [x] **Autopilot (default).** The person drives the console: marks the owner, advances, presses Next, merges, asks questions, reveals, fills in the correction, prints. The cast never calls a facilitator endpoint in this mode. It prints one line per action (`Ana shared a note`, `Ben voted`) and keeps running until Ctrl-C. If a vote ties, the person breaks the tie in the console, as in a real room.
- [x] **Fast-forward.** `make demo TO=<phase>` (passing `--to <phase>`) also plays the facilitator: it marks the owner, advances, presses Next once a speaker has chosen, waits out writing time (through a `wait` hook, which sleeps in the command and moves the clock in the test), makes the scenario's merges, retitles and question, reveals, fills in every top item's correction, and stops once the press day reaches `<phase>`. From there it behaves as autopilot. `<phase>` is any code in `PHASES` (02, 03, 04, 05, 06b, 07, 08, 10). Any other value exits non-zero, listing the valid codes, before anything is created.
- [x] **Take a seat.** If someone rejoins as a cast member with its printed rejoin code (one private window per seat, since a browser already holding a seat gets that seat back), that member's next read gets `{"moved": true}`, and its writes get `404`. It prints `<name>'s seat was taken from a browser`, and does nothing more. A member the facilitator removes (`{"removed": true}`) stops the same way. A person can also join under a new name as a seventh contributor; the cast ignores them.
- [x] **No AI needed.** Nothing in the demo calls the Anthropic API or reads `ANTHROPIC_API_KEY`.
- [x] **It can't go stale.** `backend/pressday/test_demo.py` sets `settings.DEBUG = True` (pytest-django turns it off). It calls the demo's loop in-process against pytest-django's `live_server`, with pace 0 and the `wait` hook moving the `clock` fixture past writing time. It steps until the press day is in 10 and the cast has made the closing answers and the owner's call, then has the facilitator print. The loop takes a stop condition, so the test returns; the command's stop condition is Ctrl-C. Then it checks: six contributors; the owner's call and the scenario's top three are in the console state; and `closing.totals` holds non-null values.
- [x] **Rubric.** `docs/rubric.md` gains `demo-shows-the-feature`: a change that adds or alters a phase extends the demo scenario so the cast acts in it and `test_demo.py` reaches it, because a feature the demo can't show can't be reviewed by watching it.

## Edge cases

- **A write is refused** (for example, the person presses Next while a member is sharing, or removes a member mid-turn): the API returns a `4xx` (`400`, `403`, `404` or `409`). The cast prints the error, reads the state again on its next step, and carries on. It never crashes on a `4xx`.
- **A seventh person joins in 02 and then fast-forward runs:** fast-forward waits on that person's turns and votes, and their votes may tie. Fast-forward is for the cast alone: take a seat instead, or join after handover.
- **The API isn't up yet:** `manage.py demo` retries for up to 30 seconds, then exits non-zero naming the URL.
- **Port 8000 or 5173 is taken** (for example, `make dev` is already running): `make demo` refuses, as `make dev` does.
- **The person removes the owner before sharing starts:** in autopilot the person marks a new owner; the cast doesn't. Fast-forward never removes anyone.
- **A board the scenario didn't expect** (autopilot merges): ballots stay valid by the 07 rule above; answers fall back to the fixed answer.
- **Late join:** the cast joins in 02. A person joining later is handled by the app as any late joiner.

## Out of scope

- **Screenshots and video.** Phase 2 of the demo plan, a separate spec built on this cast.
- **Running against staging or production.** Those run with `DEBUG` off and secure cookies, and the command refuses outside `DEBUG`. Demo data has no place in a real room's database.
- **The AI phase (06a).** It isn't built yet. When slice 8 lands, the rubric line makes that slice extend the scenario.
- **The other ending (09).** It isn't built yet; same reason.
- **A button in the console to start a demo.** The command line is enough for one person demoing; a UI adds a facilitator-facing endpoint for no reader.

## Test plan

- **Backend (`make check`):** `test_demo.py` covers the end-to-end run, every cast behaviour along the way, and the fast-forward facilitator. Small tests cover: `--to` with an invalid phase exits non-zero before creating anything; the command refuses without `DEBUG`; a member whose poll returns `{"moved": true}` or `{"removed": true}` stops acting; a `4xx` mid-action doesn't stop the cast; the 07 ballot rule gives a valid ballot when two chosen pieces are merged into one item.
- **Frontend:** nothing changes in the frontend.
- **Outside `make check`:** that `make demo` starts all three processes on the host, and that Ctrl-C stops them, are checked by hand: run `make demo TO=05`, open the console and screen, take one seat in a private window, press Next until the round ends. `scripts/dev.py`'s existing tests cover its stop-on-exit behaviour; a new test there covers the third, optional process.

## Deviations

- **Shares are an ordered list, one per turn,** rather than notes named per pass. Each turn the member shares the next planned note it hasn't shared, otherwise it passes. This gives the same pass-by-pass result and still holds if the person skips someone with Next.
- **Fast-forward holds Next and the advance out of 05 while a cast member still has a note to mark already said** against a piece on the record. Paced, the cast takes 1–3 seconds over each action, and without this hold a mark could miss the end of the round and its note would be deleted. A unit test and a paced fast-forward test cover it.
- **`--pace` scales the waits** (1 by default, 0 for none) instead of only switching them on or off. That's one flag, with no extra option.
- **A failed request is said and tried again.** If the API doesn't answer a request (read or write), or answers a read with an error, the cast prints one line and tries again on the next step, so a reload of `runserver` on save doesn't end the demo.
- **README:** one row for `make demo` in the commands table, so the target can be found.
