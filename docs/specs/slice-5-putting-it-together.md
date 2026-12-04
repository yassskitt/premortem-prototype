# Spec: slice 5, putting it together

**Summary.** In phase 06b the facilitator builds the group board from the pieces shared on the record. Every piece starts on its own. The facilitator merges pieces that say the same thing into one item with a short title, takes a piece back out to keep it separate, and can ask a piece's author a clarifying question, which appears on that person's phone; the answer comes back to the console. The shared screen shows the groups taking shape. When the facilitator advances, the board is fixed, and its items are what the room votes on in slice 6.

**Goal.** The room's pieces become a short list of distinct items, each understood, ready to vote on.

## Acceptance criteria

- [x] **The board.** Entering 06b makes one item per shared piece, holding it and its already-said notes, titled with the piece's text cut to 120 characters (at a word boundary, with "…" when cut). Items are ordered by their earliest piece's turn, so columns don't move when the board changes. The board has a `version` number; merge, split and retitle check and increment it, and questions and answers don't touch it.
- [x] **Merge.** `POST /api/press-days/<id>/board/merge/` with `{"version": v, "items": [a, b, ...]}` moves every piece into the first item listed and removes the rest. Fewer than two items, or an item listed twice, returns `400`.
- [x] **Retitle.** `PATCH /api/press-days/<id>/board/items/<item>/` with `{"version": v, "title": "…"}` (1–120, trimmed; else `400`).
- [x] **Keep separate.** `POST /api/press-days/<id>/board/split/` with `{"version": v, "piece": p}` takes a piece out of a group into a new item titled as in "The board". On an item holding only that piece it returns `409`.
- [x] **Order of checks.** A missing or non-integer `version`, or any other malformed body, returns `400`; then an unknown item or piece `404`; then outside 06b or a stale `version` `409`. The version check and the update are one conditional `UPDATE … WHERE version = v`, so of two writes at once with the same `version`, one gets `409` and changes nothing.
- [x] **Ask an author.** `POST /api/press-days/<id>/board/questions/` with `{"piece": p, "question": "…"}` (1–200, trimmed; else `400`; unknown piece `404`; outside 06b or the author removed `409`) sends it to the piece's author. Their phone shows "The facilitator asks about your piece:", the piece, the question and an answer field, oldest unanswered question first. `POST /api/phone/questions/<q>/answer/` with `{"text": "…"}` (1–280, trimmed; else `400`) answers it; another contributor's question returns `404`; a second answer, or one after the question closed, `409`, made one conditional update like the version check. The console shows the question and answer under the piece.
- [x] **Surfaces.** Console: the board as columns of items with Merge, Keep separate, retitle and Ask, already-said notes under their pieces with authors' names; Advance as the accent action. Phone: an open question, or "The facilitator is putting the pieces together." Screen: items as columns under their titles, each piece with its speaker's name and "Also said by n" as in slice 4, without already-said authors. The screen's state carries no questions or answers.
- [x] **Fixed on advance.** Advancing out of 06b closes open questions and fixes the board; from then on every board write and answer returns `409`. A phone whose answer lands in that moment shows "The board is fixed. Your answer wasn't sent."

## Edge cases

- No pieces were shared: the board is empty, the console says "Nothing was shared on the record", and advancing still works (slice 6 then has nothing to vote on and says so).
- A contributor removed during 06b: their open questions close and show on the console as unanswered; their pieces stay.
- A merged item keeps the first item's title; splitting out the piece that title came from can leave two items with the same title, which the facilitator retitles.
- Two console tabs: the second write on an old `version` gets `409`, and the console reloads the board.

## Out of scope

- **Contributors grouping or editing pieces**: the brief gives the board to the facilitator; phones only answer questions.
- **Undo, beyond Keep separate**: splitting a piece out reverses a merge one piece at a time.
- **AI suggestions**: slice 8 adds 06a before this phase; the board works without it.
- **Drag and drop**: select and press is enough at 15 to 30 pieces, and works with a keyboard.

## Ledger and docs

No ledger triggers; questions and answers are demo data that "Retention policy" covers. `docs/architecture.md` adds the board endpoints.

## Test plan

- **Backend (pytest):** the board on entering 06b, with already-said notes, cut titles and the column order; merge, retitle, split, each `400`/`404`/`409` and their order; a stale `version`, and two writes at once with the same one; ask and answer with every refusal; questions and answers leave `version` alone; a removed author's questions close; the screen's state carries no questions and no already-said authors; writes and answers refused after the advance.
- **Frontend (Vitest):** console merge, split, retitle and ask; reload on a `409`; phone question and answer, and the board-fixed message; screen shows groups but no questions.
- **By hand:** a board of about 20 pieces from a real round, merged to under ten items, read from the back of a room on the shared screen; the phone's question screen at 360 px with 44 px targets.

## Deviations

- (none yet)
