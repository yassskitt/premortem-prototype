# Spec: slice 6, choosing the lead

**Summary.** In phase 07 each contributor has three votes to place on the board's items, at most two on one, and submits them once. Nobody sees any tally, the facilitator included, until the facilitator reveals, which they can do only once everyone active has voted; until then the console shows only how many have. Then the shared screen shows results bars with the lead story marked. The lead and the next two items become the top items the correction works on in slice 7; where a tie decides which items those are, the facilitator breaks it.

**Goal.** The room picks what to correct first, each person voting without seeing anyone else's votes.

## Acceptance criteria

- [x] **Votes.** The phone shows the board's items with a vote counter on each: three votes, at most two on one item. `POST /api/phone/votes/` with `{"votes": {"<item id>": n, ...}}` seals them. Each count must be the integer 1 or 2 (not `true`, not `1.0`; 0 is left out, not sent), each key the id of an item on this board, and the counts must add up to the votes due: three, or two on a one-item board. Anything else returns `400`, an unknown item included, since the whole body is validated against the board before anything is stored. On an empty board, outside 07, after the reveal, or a second submission returns `409`, checked before the body. A unique constraint on the contributor's ballot makes two submissions at once give one `409`. Every active contributor votes, the owner included.
- [x] **Hidden.** Until the reveal, no state endpoint carries a room tally: the console shows "Votes in: n of m" and the names of who has voted, never what; the screen shows "Votes in: n of m" and "Results after everyone has voted"; a phone's state carries only its own votes, and a submitted phone shows "Your votes are in" with them.
- [x] **Reveal.** `POST /api/press-days/<id>/reveal/` returns `409` until every active contributor has voted, and `409` once revealed. Afterwards every state endpoint carries each item's total; the screen shows results bars, highest first, with the lead marked "Lead story". From the reveal, m is fixed: a late joiner owes nothing and sees the results.
- [x] **Top items.** The top items are the three with the most votes (fewer if fewer got any), the first the lead. Where equal totals cross first or third place, tied bars show side by side in board order, marked "Tie: the facilitator decides", until `POST /api/press-days/<id>/tie-break/` with `{"top": [id, id, id]}` sets the top items in order. The list must be exactly the untied leaders in their places plus a choice from each tied group, so one call settles a tie at first and one at third together; any other list returns `400`. With no tie, before the reveal, once broken, or outside 07, it returns `409`. Advancing from 07 returns `409` until the votes are revealed and any tie broken.
- [x] **Removing someone.** Removing a contributor lowers m, since they no longer owe votes. If they had voted, their votes stay in the tally and n stays as it is, before the reveal and after it, so the facilitator can't narrow the room to one ballot by removing everyone else. "Votes in: n of m" can therefore fall only by removing someone who hadn't voted.

## Edge cases

- An empty board: the phone says there's nothing to vote on, m counts nobody, the console shows "Nothing to vote on", and the facilitator can reveal at once (there are no top items) and advance; slice 7 then has nothing to correct and says so.
- A contributor who joins during 07 before the reveal owes votes like anyone, and the reveal waits for them.
- Two items: three votes split 2 and 1, so both get votes.
- Every item gets the same total: the tie-break list picks the three from all of them.
- Item ids arrive as JSON keys, which are strings; a key that isn't a number returns `400`.

## Out of scope

- **Changing a vote after submitting**: sealed like confidence, which keeps "votes in" honest.
- **Reveal by itself when the last vote lands**: the facilitator controls when the room sees it, as the brief's "Votes in, reveal, tie-break" has it.
- **Per-voter results**: only item totals are ever shown.

## Ledger and docs

No ledger triggers. `docs/architecture.md` adds the vote, reveal and tie-break endpoints. For the brief's author: three top items, and the facilitator breaking ties at first and third place, are proposed here; the brief says "per top item" without a number.

## Test plan

- **Backend (pytest):** each `400` (over two on one, wrong sum, unknown item, 0, `true`, `1.0`, a non-numeric key); votes due on one- and two-item boards; each `409` (second, outside 07, after the reveal, empty board) and two at once; no tally in any state endpoint before the reveal, and only its own votes in a phone's; reveal refused until all voted and a second reveal; removal of a non-voter before the reveal lowers m, and removal of a voter before or after the reveal leaves the revealed totals unchanged (including removing all but one voter); top items with a tie at first, at third, at both, and all tied; each tie-break `400` and `409`; advance refused until revealed and tied.
- **Frontend (Vitest):** the vote counter's limits; "Your votes are in"; the console shows names and n of m only; the screen before the reveal, and its bars, ties and lead after; the tie-break picker.
- **By hand:** a vote with four Chrome profiles (phones after slice 2), checking the console shows nothing per item until the reveal; the phone at 360 px with 44 px targets.

## Deviations

- **Tie-break check order.** The spec lists the tie-break's `400`s and `409`s without an order. A `top` that isn't a list of ids is refused with `400` first; then the `409`s (outside 07, before the reveal, no tie or already broken); then a list that isn't one choice per tied place gets `400`, since which lists are valid depends on the revealed totals.
