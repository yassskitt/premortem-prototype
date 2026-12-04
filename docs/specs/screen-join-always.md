# Spec: the join code on the shared screen in every phase

**Summary.** Today the shared screen shows the join code and the QR code only in phase 02, so someone who arrives late has to ask the facilitator. With this change, the code and the QR stay on the shared screen in every phase where joining still works, which is every phase except 10 (Corrected edition), where a new name is refused with "This press day has finished." Phase 02 keeps its side column. Every other phase gets a small block in the corner, so the timer, the speakers and the board stay the main thing. Wherever the QR shows, the join address is also printed under it as text, for people who can't scan.

**Goal.** A latecomer can join from the shared screen in any phase before 10, by scanning or by typing the address and code, without asking the facilitator.

## Acceptance criteria

- [x] **Phase 02** keeps its side column (label, code, QR or the laptop hint, "n here"), now an `aside` labelled "Join". On the public address it adds the join address as text under the QR: `window.location.host` followed by `/join` (for example `abc.trycloudflare.com/join`), with no scheme and without the code, since the code is shown above. A typed `/join` already works: the phone's route accepts it with or without the slash.
- [x] **Phases 03, 04, 05, 06b and every later phase except 10** show a compact join block at the top right, under the masthead. It is an `aside` labelled "Join" (role `complementary`, name "Join", distinct from 05's unnamed turn-order `aside`) and shows "Join with code", the join code, and, on the public address only, a small QR for `<origin>/join/?code=<code>` (the same link as phase 02's) with the join address as text under it.
- [x] **On the laptop** (`localhost`, `127.0.0.1`, `[::1]`) the corner block shows the code and no QR and no address, since phones can't reach the laptop's address. It also doesn't show phase 02's hint, so the corner stays small.
- [x] **Phase 10** shows no join block, no code and no QR.
- [ ] The corner block doesn't cover the phase's content: above 720 px wide (the breakpoint `.columns` already uses) it sits to the right of the phase content, below the masthead, and the content takes the rest of the width. At 720 px and below it sits above the content. It has its own smaller sizes rather than phase 02's 96 px code and QR of up to 280 px: about a 40 px code and a QR about 140 px wide.
  *Not provable in `make check`: jsdom doesn't lay out. Proven by eye on staging through the tunnel (see the test plan).*
- [x] The QR has the accessible name "QR code to join on your phone" in both places. Exactly one `aside` named "Join" is on the screen in every phase but 10.

## Edge cases

- **The phase changes while the screen is open:** the block appears, moves or disappears on the next poll (within a second), like the rest of the screen.
- **No tunnel:** the screen is on the laptop, so the corner shows only the code. Phones can't reach the laptop, so it only helps someone who already has the public join page open (from another person or the console), as in phase 02 today. The corner skips 02's hint to stay small.
- **Phase 10:** someone who already joined can still take their place back with their rejoin code. The screen still shows no join block, since a new name can't get in, and a rejoin uses the address the person already has.
- **Permissions:** no change. The screen's state already carries `join_code` in every phase (`GET /api/screen/<token>/`), and the screen link is already read-only.

## Out of scope

- **Backend changes:** none are needed. `join_code` is already in the screen state for every phase, and joining is already allowed in every phase except 10.
- **The console and the phone:** the request is about the shared screen only.
- **"n here" in the corner block:** that count belongs to phase 02's waiting moment. In later phases it isn't a join aid.
- **A clickable link:** the screen is projected, not clicked. The address is printed for typing.

## Test plan

- **Frontend (vitest):**
  - `SharedScreen.test.tsx`, on the laptop: phases 03, 04, 07 and 08, and 05 with a round in its fixture (so the turn-order `aside` is there too), each show the code in the `aside` named "Join" with no QR and no address. Phase 02's is named "Join" too. Phase 10 shows no code. Phase 02's other tests keep passing. "the screen follows an advance within a second" moves to phase 07 and asserts the code is gone, so it changes: it asserts that phase 02's story is gone and that the code is now in the corner block.
  - `SharedScreen.public.test.tsx`, on the public address: in 02 and 04, the QR's text is `<origin>/join/?code=<code>`, and the address text is `<host>/join`. Phase 10 has no QR. The existing test "the QR code is only for phase 02" is replaced by these.
- **Outside `make check`:**
  - Position and size (to the right of the content above 720 px, above it at 720 px and below, no overlap with the 04 timer or the 06b board) are checked by eye on staging through the tunnel, projected or at full screen.
  - Scanning the corner QR from a phone in phase 04 joins as a late joiner.

## Deviations

- **Test plan:** "the screen follows an advance within a second" moves to 08, not 07. Since slice 6, 07 has its own screen (the vote), so 08 is the phase that still shows the generic heading. The test still checks that the code moves into the corner block.
- **Test plan:** the by-eye check on staging also covers 07 with results revealed, since 07's vote screen now sits beside the corner block.
