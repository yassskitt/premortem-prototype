# Feature 1 plan: decisions and slices

Dec 4, 2026 · Follow-up to [the Feature 1 brief](brief-feature-1.md)

The brief is too large for one spec, so Feature 1 is built in slices. Each slice gets its own spec, approval, review and pull request. This page records the decisions taken after reviewing the brief, the order of the slices, and what each slice's spec must settle.

## Decisions

Agreed by the brief's author on Dec 4, 2026.

| Question | Decision |
| --- | --- |
| What standard is Feature 1 built to? | A demo prototype, run with people in a room but not for real decisions or real data. A retention policy, Postgres for real data and reversible migrations are out of scope. If it is ever used for real sessions, the ledger's triggers bring them back. |
| Where does the room connect? | Through a [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) from the laptop. The app keeps listening only on the laptop; `cloudflared` connects out to Cloudflare, and phones reach the app over HTTPS at a random `trycloudflare.com` address, on Wi-Fi or mobile data. No Cloudflare account or domain is needed. The address changes every time the tunnel starts, Cloudflare offers no uptime guarantee and reads the traffic at its edge, and the laptop needs internet access; all acceptable for a demo. A named tunnel on a domain replaces it if a stable address is needed. |
| When does the tunnel go on? | Slice 2, after slice 1 has replaced Tasks, so the unauthenticated Tasks API is never reachable from the internet. |
| Does the first build include the AI pass (06a)? | No. It is slice 8, after the core loop works. 06b runs without it. |
| Does The other ending (09) ship in Feature 1? | Yes, last: slice 9, after the core loop works. |
| Dark theme at launch, or light only? | Both. The tokens are defined for both themes, so the second costs almost nothing. |
| How is the owner identified without an account? | The facilitator marks one joined contributor as the owner on the console. |
| Accent on kickers? | No. Accent stays for the next action, Needed, Hold and the failure headline. |
| Who is expected in the room? | No list. Anyone with the join code gets in and the facilitator can remove people; the room count is "n here", not "n of 6", and there is no admit step. |
| When do the story, the decision's name and the edition date lock? | At creation. The facilitator enters them on press day, which departs from the brief (fixed before press day); approved. |
| Can the facilitator go back a phase? | No. Phases only advance. |
| If the tunnel restarts mid-session? | The room rejoins at the new address, in the same phase with everything it had entered; the session isn't restarted. |
| Is a note marked "already said" kept? | Yes. It counts as shared and stays on the record with the piece it matches. |
| A unanimous or end-of-scale total? | Shown as it is. |
| The proposals in the slice 2–9 specs? | Approved with the specs on Dec 4, including those that depart from the brief (L2 as the facilitator's button, "It's \<Month\>", "Print the corrected edition", suggestions as new reasons), and slice 2's rejoin code, shown on the phone and needed to take back a name, with the facilitator issuing a new one as the fallback. |
| Phase timings: fixed or set by the facilitator? | Fixed defaults from the brief's phase table. Facilitator-set timings can come later. |
| Remove the Tasks demo first? | No. Slice 1 replaces it. Tasks underpins the CSRF tests, `backend/config/test_deploy.py`, `scripts/smoke.py` (and with it every deploy and `make verify-deploy`), the whole frontend and the API contract in `docs/architecture.md`. It goes when slice 1's endpoints can take over each of these. |

## Slices

| # | Slice | Delivers | Brief coverage |
| --- | --- | --- | --- |
| 0 | Sign-in and design | The facilitator signs in. The Advance Edition tokens and type are in place in both themes. | Facilitator account; no email (Stack); design tokens |
| 1 | Session skeleton | The facilitator creates a session with the story, the decision's name and the edition date, and gets a join code. Phones join by name; the shared screen opens from a read-only link. Every surface follows the facilitator's advance, and a dropped phone rejoins in the same phase. Replaces Tasks. Until slice 2, each phone is a browser window on the laptop in its own browser profile, so each keeps its own rejoin token and none carries the facilitator's sign-in. | 02; L1; live session state (Stack); sync criterion; rejoin to the same phase |
| 2 | The tunnel | Phones reach the app over HTTPS through a quick tunnel, on their own Wi-Fi or mobile data. | Contributors on their own phones; sync and rejoin criteria again, through the tunnel |
| 3 | Headline and off the record | The headline built from the decision's name and the edition date; private confidence; timed private notes with the mid-way prompt. | 02 confidence, 03, 04; headline locked; off the record first; rejoin keeps notes |
| 4 | On the record | Turn order with the owner last in every pass; sharing one note per turn; "already said"; unshared notes deleted after the round, count kept. | 05; L2, L3; owner goes last; replies locked; unshared notes deleted |
| 5 | Putting it together | The group board: merge, keep separate, ask an author. | 06b |
| 6 | Choosing the lead | Three hidden votes, at most two on one item; reveal when all have voted; tie-break. | 07; hidden votes |
| 7 | The correction and the corrected edition | Fix, owner and sign to watch per top item, "Not ready to print" until complete; closing confidence, "Said everything?" and room totals. | 08, 10; L4; private values stay private |
| 8 | Suggested edits · AI | The AI pass over pieces shared on the record. | 06a; AI after the team; Anthropic API (Stack) |
| 9 | The other ending | The optional phase after the correction is locked. | 09 |

Each slice ships the console, phone and shared-screen parts of its phases together, so the session works end to end up to that phase.

## To settle in a slice's spec

Nothing here is decided. **Open** items are questions the spec asks. **Proposed** items are suggested answers the spec puts to the brief's author for approval. **Ledger** items are entries in `docs/reviews/LEDGER.md` whose trigger the slice fires or could fire, or whose reason it ends.

**Slice 0**

- **Ledger: "Authentication and per-user data"** fires here with the facilitator's sign-in, and again in slice 1.

**Slice 1**

- **Proposed: live sync by polling.** The sync design has to work through the quick tunnel slice 2 adds. Quick tunnels don't support Server-Sent Events, Cloudflare's page says nothing about WebSockets, and WebSockets would move Django off the WSGI server it runs on now. Each surface asks for the session's state about twice a second, which keeps within the 1-second criterion and within one process.
- **Ledger: "Move from SQLite to Postgres"** fires with more than one process or real data. The app runs one gunicorn process with four threads (`deploy/entrypoint.sh`) and a demo holds no real data, so polling keeps the trigger quiet. A design that holds a connection open per surface (eight for a room of six) would not.
- **Ledger: "Unauthenticated task API"** closes when Tasks is removed.
- **Proposed: identity on rejoin.** Contributors join by name, but a rejoin is recognised by a token kept on the phone, so nobody can type another person's name and read their notes.
- **Proposed: phase numbering.** The phase table starts at 02 and the console shows an 11-step track; 01 is owner prep (Feature 2) and is shown as skipped.

**Slice 2**

- **Open: an address the app can't know in advance.** Django answers only the hosts in its `ALLOWED_HOSTS` setting, and the tunnel's address is random. The spec chooses between learning the address when the tunnel starts and passing it to the app, and accepting any `trycloudflare.com` address. Once Django reads Cloudflare's forwarded-protocol header (next item), the CSRF check needs no list of trusted origins.
- **Open: HTTPS ends at Cloudflare.** The tunnel delivers plain HTTP to the app. Django's CSRF check compares the browser's `https://` origin with the app's own, which it builds from whether the request arrived over HTTPS, so unless Django reads Cloudflare's forwarded-protocol header every write is refused with 403. Trusting that header is safe only while the app listens on the laptop alone, as `scripts/deploy.sh` has it now, and only if Cloudflare replaces the header when a visitor sends their own; the spec tests that through a real tunnel.
- **Open: where the console connects.** Through the tunnel, a restart signs the facilitator out along with everyone else. On the laptop at `http://localhost`, Safari most likely won't send the secure sign-in cookie, as adding a task failed there, most likely for the same reason, so the console needs Chrome or Firefox, as the deploy docs already say.
- **Open: what the public address exposes.** Contributors and the shared screen have no accounts, so anyone with the address can try join codes, and the facilitator's sign-in can be guessed at. The read-only link shows the story, the pieces shared on the record, the votes and the room totals, and during 02 the join code itself, so the link works as an invitation. The spec says what a stranger with the address can do, and whether the facilitator's admit and remove is the only gate.
- **Ledger: the stage line.** The ledger says the app is deployed only to local Podman environments on 127.0.0.1. That stays true, but the tunnel makes the app reachable from the internet, so the spec updates the line to say so.
- **Open: the deploy pipeline.** Where `cloudflared` runs (on the host or in a container beside the app), which environments get a tunnel, a smoke test through the tunnel's address, and the `make verify-deploy` scenarios that cover it.

**Slice 3**

- **Proposed: the headline line.** The fixed sentence says "It's April." The month comes from the edition date.

**Slice 4**

- **Proposed, departs from the brief: L2, owner replying.** The tool can't hear the room, so the facilitator records that the owner replied and the tool logs it as a Note. The brief's nudge to the facilitator becomes the facilitator's own action. The brief's author approves the change or names another way.

**Slice 7**

- **Open: totals that reveal individuals.** Three ways a total can show one person's answer. A late joiner has no opening confidence, so opening and closing totals over different people can be subtracted. Showing two closing totals lets one be subtracted from the other. And a unanimous or end-of-scale total, such as "Said everything? 4 of 4", reveals every answer. Proposed starting point: one closing total, over people who answered both, shown only when four or more did. A unanimous or end-of-scale total is shown as it is (decided above).

**Slice 8**

- **Proposed: what the AI sees.** Only pieces shared on the record; never unshared notes, names or confidence.

## Acceptance criteria beyond the slices

Most of the brief's criteria are proven slice by slice. Two are not:

- **A 6-person session end to end in under 60 minutes** is proven by a timed dry run with people. The phase budgets add up to 54 minutes after slice 7 and 57 after slice 8 adds 06a, without The other ending. The dry run runs after slice 7 and again after slice 8.
- **Phones at 360 px wide, every touch target at least 44 px** applies to every slice that adds a phone screen, and is checked in each one; on real phones from slice 2.
