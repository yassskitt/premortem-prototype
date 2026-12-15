# Spec: building groups, the questions panel, and the board on the screen (press-day gaps, 06b Putting it together)

Issue: none · Depends on: gaps-05-on-the-record · Builder: agent · Status: built

**Summary.** The open P2 rows for 06b, on all three surfaces. The console (`Cluster`) gets an action title, a "+ New group" flow that replaces "Merge selected", one panel for clarifying questions, and "Start choosing the lead". The shared screen (`ShareCluster`) gets "N pieces → M to choose from", a headline and a "Questions open" chip. The phone (`PhoneClarify`) names the asker and the reason, and offers "I'll say it". Rows about suggested groups need the AI phase, which isn't being built.

**Goal.** The facilitator builds named groups from the pieces and follows every question in one place. The room sees the pieces narrowing to what it will choose from, and an author may answer out loud.

## Assumptions

- **Pieces, not items, are ticked**, as the design's hint says. A ticked piece leaves its item. An emptied item is deleted, and one with pieces left keeps its title.
- **A group needs a name.** "Create group" is enabled once 2 pieces are ticked and the name has a character. The prototype falls back to "Untitled group", but that title would go on to the vote.
- **No reason numbers.** The app doesn't number reasons anywhere, so "on R04" and "Your reason · R04" would point at nothing. The console quotes the piece instead, and the phone shows "Your reason" above it.
- **The asker is "The facilitator"**, as `say-the-rules` and `design-late-join-catch-up` render "Kitt". No facilitator name reaches 06b.
- **No "+ Ask an author" in the panel.** Asking starts from the piece's own "Ask". A second way in would need a piece picker.
- **The panel sits in the 06b view, under the board**, not in the sidebar, so it shows when looking back too.
- Copy not in the design: the intro line "Group pieces that say the same thing. Counts carry over." (the design's names suggested groups); "✓ Answered out loud"; "Unanswered" is kept for a question closed unanswered.

## Acceptance criteria

- [x] **Group route.** `POST /api/press-days/<id>/board/group/` with `{"version", "pieces": [id, ...], "title"}`, behind the facilitator's ownership check and CSRF. The view validates the version as `merge` does today, `pieces` as 2 or more different ids (`_board_number`), and `title` as 1–120 characters after trimming. Each failure is a `400 {"error": ...}` and changes nothing. An id that isn't a shared piece of this press day is a `404`. Inside one transaction, behind `_take_version` (so its `409`s stand), it creates the item with the title, moves the pieces into it (their +1s and questions go with them), and deletes items left empty. It returns the console state.
- [x] **`merge` goes.** The route, its view, `mergeItems` and their tests are deleted. Demo fast-forward builds its groups through `group`, titling them from `scenario.titles`.
- [x] **Question answered out loud.** `Question` gains `aloud` (bool, default false), in one new migration. `POST /api/phone/questions/<id>/answer/` takes either `{"text"}`, as today, or `{"aloud": true}`. Both, neither, or `aloud` other than `true` is a `400`. An aloud answer sets `answered` and `aloud` in the same conditional update, so a question takes one answer, and the existing `409`s stand. The console's question gains `aloud`, and its `answer` stays `null` for one. The phone's state doesn't change. The console's allow-list in the backend tests names it.
- [x] **Console title [126, 127].** The registry entry for 06b gives a title. Where an entry has one, the console heads the phase with the kicker "{code} · {name}" and that title, here "06b · Putting it together" and "Group the pieces.", with the intro line under it. Other phases keep "Phase {code}" and their name.
- [x] **New group [129].** "+ New group" (secondary) toggles to "Cancel". While it's on, a region labelled "New group" shows "New group · {n} selected", a field labelled "Name for the new group" (placeholder "Name it, e.g. “No one owned the launch”"), "Create group" (solid) and "Tick reasons below. They move in with their authors and +1s. Pick at least 2." Each piece gets a checkbox, named "Select for new group: {piece text}". Creating closes the flow. If it's refused, the ticks and name stay. "Merge selected" and the per-item "Select" boxes are gone. "Keep separate" and "Retitle" stay.
- [x] **Clarifying questions [132].** Under the board, a section titled "Clarifying questions", with an "Open" chip while 06b is live. Every question on the board, in the order asked: "To {author}", the piece's text as a dim quote, the question in quotes, then "Waiting for {author}…", "✓ “{answer}”", "✓ Answered out loud" or "Unanswered". "Questions clarify. They don't debate whether a reason counts." moves under it. Pieces no longer list their questions inline.
- [x] **Next [135].** In live 06b the Advance bar shows the kicker "Next · 07 Choosing the lead", the button reads "Start choosing the lead" (its `advanceLabel`), and under it "3 votes each · max 2 on one group · results hidden until everyone votes", when the board has 2 or more items. Enabling still comes from `state.advance`.
- [x] **Screen masthead [137].** In 06b with a non-empty board the masthead line reads "Putting it together · {p} pieces → {m} to choose from", counting pieces and items from the screen's board ("1 piece", "1 to choose from"). It replaces the edition date there, as 04's line does.
- [x] **Screen headline [138].** The "Putting it together" kicker gives way to the title "The pieces," with the turn "taking shape." in italics (`Title`'s `turn`).
- [x] **Screen chip [140].** A "Questions open" status chip beside the existing "The facilitator may ask…" line.
- [x] **Phone question [141, 143].** The kicker reads "The facilitator has a question · {own name}". "Your reason" sits above the piece, and the question is the title. "Send answer" becomes "Send" (primary), with "I'll say it" (secondary) beside it, which sends `{"aloud": true}`.
- [x] **No new names.** The screen gains only counts. The phone sees only its own question. Nothing is added before 05.
- [x] **Demo.** The demo still answers its one question in text (Ezra's prepared answer; `FALLBACK_ANSWER` stays), so the fast-forward facilitator, which waits for a text answer, is unchanged. `test_demo.py` reaches a built group. The aloud path is covered by the backend and phone tests.
- [x] **The gap list.** Lines 126, 127, 129, 132, 135, 137, 138, 140, 141 and 143 are ticked `[x]`, with 127 noting the changed line.
- [ ] **Both themes and 360 px.** One accent-filled control per screen: Advance on the console, "Send" on the phone.
- [x] **`make check` passes, within the complexity budget.**

## Edge cases

- **Two tabs grouping from the same board.** The second gets `_take_version`'s "The board has changed since you loaded it." and keeps its ticks.
- **A piece with a waiting question is grouped.** The question stays open, and its author can still answer it.
- **"I'll say it" after the board is fixed or the author removed.** The `409`s answer, as for text.
- **One-item or empty board.** No voting caption, and with an empty board, no masthead count: the edition date shows, as today.
- **Looking back at 06b.** The panel shows without "Open"; no controls.

## Out of scope

- **Suggested groups: their review progress, "Accept group" / "Keep separate" on them, and the Hold about them (lines 128, 130):** they come from phase 06a's AI, which isn't being built.
- **"Items going into choosing the lead", "+ Ask an author" wording, group status chips, "N pieces" on screen cards, the "Answer here, or out loud" label and "Where your pieces landed" (lines 131, 134, 136, 139, 142, 144):** P3 rows stay on the gap list.

## Test plan

- **Backend (pytest, the board tests):** each `group` `400`, parametrised, changes nothing. Also another press day's piece (`404`), a stale version (`409`), CSRF, pieces moving with their +1s and questions, emptied items deleted, and a rollback on failure. For the aloud answer: each `400`, one answer only, the `409`s, and `aloud` on the console only. A migration test.
- **Frontend (Vitest), in the 06b folder:** the title; the new-group flow (disabled until 2 ticks and a name; a refusal keeps the draft); the panel's four statuses; the Next block; the masthead line, singulars and empty board; the phone's kicker and two buttons.
- **Outside `make check`:** `make demo` through 06b on all three surfaces, both themes, 360 and 1440 px.

## Deviations

- **The console's allow-list.** No backend test holds an allow-list for the 06b board, so `aloud` is named where the question's exact shape is asserted, in `test_board.py`. Those tests also check that `aloud` reaches neither the phone nor the screen.
- **The "Questions open" chip** sits on the "The facilitator may ask…" line, which an empty board doesn't show. With nothing shared there is nothing to ask about, so there is no chip either.
- **The piece checkboxes** show only while "+ New group" is on, the same time as the rest of the flow.
- **The "Open" chip** uses the outline `status` level, not the accent-filled `status-on`, so Advance stays the console's only accent fill.
- **`Group`'s `before` slot** (`ui/GroupBoard.tsx`) is removed: the per-item "Select" box was its only user.
- **Both themes and 360 px** is unticked because it can't be proven inside `make check`. What proves it: on `make demo TO=06b`, screenshots of the console (with the new-group flow open) and the shared screen, light and dark, at 360 and 1440 px, laid out without overflow. The phone wasn't screenshotted; its single accent control ("Send") is covered by `Board.test.tsx`, as is the console's (Advance).
