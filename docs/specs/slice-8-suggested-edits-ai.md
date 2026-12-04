# Spec: slice 8, suggested edits · AI

**Summary.** A new phase, 06a, sits between on the record (05) and putting it together (06b). The facilitator asks for suggested edits: the app sends only the text of the pieces shared on the record to Claude, never names, unshared notes or confidence, and gets back up to five reasons the room didn't mention. The facilitator drops any that repeat a piece already on the record or aren't useful; the rest appear on the shared screen and on phones as "Suggested edit · AI" cards. A contributor who was on the record and accepts one puts it on the board under their name, and the rest are dropped when the phase ends. If the API isn't set up or doesn't answer, the console says so and the press day goes on to 06b without it.

**Goal.** After the team has spoken, the room sees what it may have missed, and only what a named person accepts joins the board.

## Acceptance criteria

- [ ] **The phase.** The track becomes 01 (skipped), 02, 03, 04, 05, 06a, 06b, 07, 08, 10, with 06a's budget 3 minutes for L3. 06a opens only after a pass in which nobody shared (slice 4), so every contributor in 05's turn order has had their turns.
- [ ] **Asking.** In 06a the console has "Ask for suggested edits" (once; again returns `409`). `POST /api/press-days/<id>/suggestions/` returns `202` and runs the request as a background job, so the four gunicorn threads keep answering polls; the job closes its database connection when it ends. The console's state shows "Asking…", then the suggestions or the failure. "Asking…" older than 3 minutes (the process restarted mid-call) counts as failed.
- [ ] **What is sent.** One call: `client.beta.messages.parse(model="claude-opus-5-5", max_tokens=16000, output_config={"effort": "medium"}, output_format=<Pydantic model: a list of suggestions, each a reason>, betas=["server-side-fallback-2026-07-01"], fallbacks="default", …)` through the `anthropic` Python SDK, with a 60-second timeout and `max_retries=1`. The prompt holds the text of every piece and already-said note on the record and nothing else: not the decision's name, contributor names, unshared notes, confidence, the story or the join code. It asks for at most five reasons the pieces don't already cover, each one reason of at most 280 characters in the room's plain register.
- [ ] **What comes back.** The Pydantic model carries no length limits, so one long reason can't fail the whole parse; the app keeps the first five suggestions and drops any over 280 characters afterwards. A response that fails validation, a refusal (`stop_reason == "refusal"` after fallbacks), `stop_reason == "max_tokens"`, a timeout or any API error leaves 06a with "Suggested edits aren't available" and nothing stored; the facilitator advances as usual.
- [ ] **Not set up.** With no `ANTHROPIC_API_KEY` in the environment, the console shows "Suggested edits aren't set up" in place of the button, and makes no call.
- [ ] **Review.** Suggestions reach the console first, as dashed cards with the "Suggested edit · AI" chip. The facilitator drops any (`DELETE /api/press-days/<id>/suggestions/<s>/`), then presses "Show the room" (`POST …/suggestions/show/`, once). Before that, no phone or screen state carries a suggestion.
- [ ] **Accept or ignore.** Once shown, phones list the suggestions; contributors who were in 05's turn order get "Accept", others (late joiners) see them read-only. `POST /api/phone/suggestions/<s>/accept/` makes the first accepter its named person, by a conditional update (`403` for someone not in the turn order; `409` once accepted, before Show, or outside 06a). The screen shows the cards and, under an accepted one, "Accepted by \<name\>". An accepted suggestion becomes a piece on the record, authored by the person who accepted it (so slice 5 asks them about it), marked "AI · accepted by \<name\>" wherever it's shown, and starts on the 06b board like any piece, its item sorted after every piece from 05, in the order suggestions were accepted. Advancing out of 06a deletes the rest.
- [ ] **Key handling.** The key comes from the environment only. `make ai-key ENV=staging|production` reads it from the terminal without echoing it and stores it with `podman secret create --replace` as `<prefix>-<env>-anthropic-key`; `start()` in `scripts/deploy.sh` passes it with `type=env,target=ANTHROPIC_API_KEY` when that secret exists. A new key takes effect at the next deploy, promote or rollback, which recreate the container. In development, export `ANTHROPIC_API_KEY`.

## Edge cases

- Nothing was shared on the record: "Ask" is disabled with "Nothing on the record to work from".
- The call returns no usable suggestions: the console says "No suggested edits"; Advance as usual.
- The facilitator advances while the request is running: its result is discarded when it lands.
- The facilitator drops every suggestion: "Show the room" shows an empty list, and phones say there are none.
- A contributor removed after accepting: the piece stays, as their other pieces do.

## Out of scope

- **AI rewording of the room's own pieces**: the brief's rule is that the team's own pieces come first; suggestions add, they don't edit.
- **AI grouping on the 06b board**: the facilitator builds the board.
- **Streaming or a second round of suggestions**: one call per press day keeps cost and time inside 3 minutes.
- **A choice of model**: `claude-opus-5-5` is the default; the person can name another.

## Ledger and docs

The ledger's stage line says pieces shared on the record go to the Anthropic API when suggested edits run; new Deferred item: "Pieces shared on the record go to the Anthropic API; trigger: real data". "Host commands run code the agent can edit" gains `make ai-key`. `requirements.txt` adds `anthropic` and `pydantic`, which the app imports directly. `docs/architecture.md` adds the AI pass, what it sends, and the key. For the brief's author, proposed here: suggestions as new reasons rather than rewordings; acceptance by anyone who was on the record; and "AI · accepted by \<name\>" after acceptance, since the brief keeps "Suggested edit · AI" for wording nobody has accepted yet.

## Test plan

- **Backend (pytest):** the client is replaced with a fake and the job runner runs inline (no network or real thread in `make check`): the exact arguments passed to the client, with no decision name, names, unshared notes, confidence or story; suggestions stored, the first five kept and over-long ones dropped; each failure (validation, refusal, `max_tokens`, timeout, API error) stores nothing and reports; a stale "Asking…" counted as failed; no key, no call; ask once; drop; nothing on phones or the screen before Show; accept first-wins, `403` for a late joiner, each `409`; the accepted piece's author on the board; the rest deleted on advance; the phase order.
- **Frontend (Vitest):** Asking…, the failure and not-set-up states; dashed cards with the chip; drop and Show; phone accept and read-only; "Accepted by" on the screen and "AI · accepted by" on the piece.
- **By hand:** `make ai-key ENV=staging`, then `make deploy-staging`, a press day on staging with real pieces, a real call, and its result inside 3 minutes; then the plan's second timed dry run, with 06a.

## Deviations

- (none yet)
