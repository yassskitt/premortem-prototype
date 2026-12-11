# Screen map

One row per prototype screen. Fill in **App route** and **State / fixture** so Claude Code can open the matching screen in the app. Rows are in canvas order, grouped by page.

| Page | Screen | What it is | Surface | Design size | Links to | App route | State / fixture |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5 · Next editions | OwnerDebrief | 10 · Owner debrief (private, opens at close) | Owner (laptop) | 672×2300 | 10-O-send, Close | TODO | TODO |
| 5 · Next editions | CheckInEmail | 11 · Apr 1 · edition day email | Owner (laptop) | 680×1500 | CheckIn | TODO | TODO |
| 5 · Next editions | CheckIn | 11 · Apr 1 · edition day · each sign to watch | Owner (laptop) | 1280×1700 | FollowUp | TODO | TODO |
| 5 · Next editions | FollowUp | 11 · Apr 1 · follow up with the people who said it | Owner (laptop) | 1280×1500 | CheckIn, FollowUpDone | TODO | TODO |
| 5 · Next editions | FollowUpDone | 11 · Apr 1 · edition day saved, notes to copy | Owner (laptop) | 1280×1460 | 02-O-decision, OwnerDebrief | TODO | TODO |
| 3 · The contributors | 04-O-crew | 04 · Test the room (CTA 2) | Owner (laptop) | 1440×1180 | 03-O-home, 05-O-roles | TODO | TODO |
| 3 · The contributors | 05-O-roles | 05 · Assign roles + copy facilitator invite | Owner (laptop) | 1440×1200 | 03-O-home, 05-O-waiting | TODO | TODO |
| 3 · The contributors | 05-O-waiting | 05 → Owner home · waiting for facilitator (F1) | Owner (laptop) | 1440×1020 | 04-O-crew, 05-O-roles, 06-F-invite | TODO | TODO |
| 3 · The contributors | 07-O-schedule | 07 · Schedule session (CTA 3) | Owner (laptop) | 1440×1180 | 03-O-home, 07-F-home | TODO | TODO |
| 3 · The contributors | 06-F-invite | 06 · Facilitator accepts invite | Facilitator console (laptop) | 1440×1060 | 03-O-signin, 06-F-practice | TODO | TODO |
| 3 · The contributors | 06-F-practice | 06 · Practice run + confirm setup (F2) | Facilitator console (laptop) | 1440×960 | 07-O-schedule | TODO | TODO |
| 3 · The contributors | 07-F-home | 07 → Facilitator home · scheduled | Facilitator console (laptop) | 1440×1000 | 06-F-practice, 08-F-preflight | TODO | TODO |
| 3 · The contributors | 04-O-crew--hold-large | 04 · Hold C3 · room of 10 | Owner (laptop) | 720×680 |  | TODO | TODO |
| 3 · The contributors | 05-O-roles--block-owner | 05 · Needed R1/R2 · owner or contributor as facilitator | Owner (laptop) | 720×680 |  | TODO | TODO |
| 5 · Next editions | 10-O-send | 10 · Send follow-ups (CTA 5) · by Dec 4 | Owner (laptop) | 1440×1240 | 11-O-checkin-14, OwnerDebrief | TODO | TODO |
| 5 · Next editions | 11-O-checkin-14 | 11 · Dec 17 · follow-up edition · fixes started? | Owner (laptop) | 1440×1080 | 11-O-checkin-gonogo | TODO | TODO |
| 5 · Next editions | 11-O-checkin-gonogo | 11 · Jan 1 · go/no-go + tell the room | Owner (laptop) | 1440×1380 | CheckInEmail | TODO | TODO |
| 1 · Pitch | 01-O-pitch--short | 01 · Pitch → CTA 1 Test your decision | Owner (laptop) | 1440×1900 | 01-O-how, 02-O-decision, 03-O-signin | TODO | TODO |
| 1 · Pitch | 01-O-how | 01b · How it works (linked from the pitch) | Owner (laptop) | 1440×4900 | 01-O-how, 01-O-pitch--short, 02-O-decision, 03-O-signin | TODO | TODO |
| 0 · Foundations | 00-journey | Owner journey · 11 steps | Foundations (reference, not a screen) | 3200×1180 |  | TODO | TODO |
| 0 · Foundations | 00-tokens | Tokens · look and words | Foundations (reference, not a screen) | 1440×2360 |  | TODO | TODO |
| 0 · Foundations | 00-components | Components | Foundations (reference, not a screen) | 1440×2100 |  | TODO | TODO |
| 0 · Foundations | 00-readiness | Before we go to print · all checks | Foundations (reference, not a screen) | 1440×2300 |  | TODO | TODO |
| 2 · The story | 02-O-decision | 02 · Test your decision (CTA 1) | Owner (laptop) | 1463×1532 | 01-O-pitch--short, 03-O-account, 03-O-signin | TODO | TODO |
| 2 · The story | 03-O-account | 03 · Save your story + create account | Owner (laptop) | 1440×1000 | 02-O-decision, 03-O-recovery, 03-O-signin | TODO | TODO |
| 2 · The story | 03-O-recovery | 03 · Recovery codes | Owner (laptop) | 1440×960 | 03-O-pledge | TODO | TODO |
| 2 · The story | 03-O-pledge | 03 · Owner pledge (A1) | Owner (laptop) | 1440×1040 | 03-O-home | TODO | TODO |
| 2 · The story | 03-O-home | 03 → Owner home, next: the room | Owner (laptop) | 1440×1180 | 02-O-decision, 03-O-home, 04-O-crew | TODO | TODO |
| 2 · The story | 02-O-decision--hold-committed | 02 · Hold D6 · already committed | Owner (laptop) | 720×680 |  | TODO | TODO |
| 2 · The story | 02-O-decision--block-dates | 02 · Needed D4/D5 · dates out of order | Owner (laptop) | 720×680 |  | TODO | TODO |
| 2 · The story | 03-O-signin | 03 · Sign in (returning owner) | Owner (laptop) | 720×680 | 01-O-pitch--short, 02-O-decision, 03-O-home | TODO | TODO |
| 4 · Press day | Lobby | F2 · Before we start · the story | Facilitator console (laptop) | 1440×1200 | Declare | /press-days/<id>/ · Console phase 02 | Create a press day; stay on 02 "Before we start"; join contributors on phones to populate the room/count |
| 4 · Press day | ShareJoin | S1 · Join card + the story | Shared screen | 1440×810 | ShareDeclare | /screen/<token>/ · SharedScreen phase 02 | Same press day on 02; open the shared-screen link from the console |
| 4 · Press day | PhoneJoin | P1 · Join | Contributor phone | 402×844 | PhoneBrief | /join/ · Phone JoinForm | Visit /join/ (optionally /join/?code=XXXX) before joining |
| 4 · Press day | PhoneBrief | P2 · The story + private confidence | Contributor phone | 390×844 | PhoneDeclare | /join/ · Phone Joined, phase 02 | Join a phase-02 press day; shows "You're in" + the Confidence form |
| 4 · Press day | Declare | F3 · The headline (teleprompter) | Facilitator console (laptop) | 1440×1120 | Write | /press-days/<id>/ · Console phase 03 | Advance to 03 "The headline"; renders the .read-aloud paper |
| 4 · Press day | ShareDeclare | S2 · The headline | Shared screen | 1440×810 | ShareWrite | /screen/<token>/ · SharedScreen phase 03 | Screen on 03 (renders Headline size=lg) |
| 4 · Press day | PhoneDeclare | P3 · The headline + standby | Contributor phone | 390×844 | PhoneWrite | /join/ · Phone phase 03 | Joined phone on 03 |
| 4 · Press day | Write | F4 · Off the record · writing monitor | Facilitator console (laptop) | 1440×1180 | RoundRobin | /press-days/<id>/ · Console phase 04 | On 04 "Off the record"; writing timer running (secondsLeft > 0) |
| 4 · Press day | ShareWrite | S3 · Off the record countdown | Shared screen | 1440×810 | ShareTurn | /screen/<token>/ · SharedScreen phase 04 | Screen on 04 |
| 4 · Press day | PhoneWrite | P4 · Off the record — open | Contributor phone | 390×844 | PhoneWritePrompt | /join/ · Phone OffTheRecord phase 04 | Joined on 04, before the prompt (secondsLeft > prompt_at_seconds_left) |
| 4 · Press day | PhoneWritePrompt | P5 · Off the record — prompt | Contributor phone | 390×844 | PhoneWait | /join/ · Phone OffTheRecord phase 04 | Same, after prompt (secondsLeft ≤ prompt_at) — NOT a distinct layout; reuses OffTheRecord |
| 4 · Press day | RoundRobin | F5 · On the record · turn control | Facilitator console (laptop) | 1440×1400 | AIReview | /press-days/<id>/ · Console phase 05 (Sharing) | Live round (round.order / round.speaker / round.pieces) |
| 4 · Press day | ShareTurn | S4 · On the record · current turn | Shared screen | 1440×810 | ShareAI | /screen/<token>/ · SharedScreen phase 05 | Live round, lg TurnCard |
| 4 · Press day | PhoneTurn | P6 · On the record — my turn | Contributor phone | 390×844 | PhoneAdopt | /join/ · Phone phase 05 (my turn) | It's my turn, not yet chosen |
| 4 · Press day | PhoneWait | P7 · On the record — mark already said | Contributor phone | 390×844 | PhoneTurn | /join/ · Phone phase 05 (waiting) | Not my turn |
| 4 · Press day | AIReview | F6 · Suggested edits · AI review | Facilitator console (laptop) | 1440×1180 | Cluster | — (no phase 06 in backend) | NOT IMPLEMENTED — backend advances 05 → 06b, skipping the AI-review phase |
| 4 · Press day | ShareAI | S5 · Suggested edits · AI | Shared screen | 1440×810 | ShareCluster | — (no phase 06) | NOT IMPLEMENTED |
| 4 · Press day | PhoneAdopt | P8 · Accept suggested edits | Contributor phone | 390×844 | PhoneClarify | — (no phase 06) | NOT IMPLEMENTED — no accept/skip-suggestion UI |
| 4 · Press day | Cluster | F7 · Putting it together | Facilitator console (laptop) | 1440×1500 | Vote | /press-days/<id>/ · Console phase 06b (ConsoleBoard) | Live 06b; board present |
| 4 · Press day | ShareCluster | S6 · Putting it together | Shared screen | 1440×810 | ShareVote | /screen/<token>/ · SharedScreen phase 06b (ScreenBoard) | 06b; board present |
| 4 · Press day | PhoneClarify | P8b · Putting it together — clarifying question | Contributor phone | 390×844 | PhoneVote | /join/ · Phone phase 06b (Question) | 06b with state.question set for this contributor |
| 4 · Press day | Vote | F8 · Choosing the lead → results + tie-break | Facilitator console (laptop) | 1440×1240 | Mitigate | /press-days/<id>/ · Console phase 07 (ConsoleVotePanel) | 07; revealed=false shows VoteBars+voted list, revealed shows Results+TieBreak |
| 4 · Press day | ShareVote | S7 · Choosing the lead · results | Shared screen | 1440×810 | ShareMitigate | /screen/<token>/ · SharedScreen phase 07 (ScreenVote) | 07; not-revealed count then revealed Results |
| 4 · Press day | PhoneVote | P9 · Choosing the lead | Contributor phone | 390×844 | PhoneFollow | /join/ · Phone phase 07 (VoteStepper) | 07; voting, then "Your votes are in" |
| 4 · Press day | Mitigate | F9 · The correction + not ready to print | Facilitator console (laptop) | 1440×1300 | Close, Success | /press-days/<id>/ · Console phase 08 (ConsoleCorrection) | 08; three fields per top item; "Not ready to print" gate in the Live-checks aside |
| 4 · Press day | ShareMitigate | S8 · The correction · working item | Shared screen | 1440×810 | ShareSuccess | /screen/<token>/ · SharedScreen phase 08 (WorkingItem) | 08; shows the working item only |
| 4 · Press day | PhoneFollow | P10 · Follow-along | Contributor phone | 390×844 | PhoneClose | /join/ · Phone phase 08 (WorkingItem) | 08; "Follow along" + working item; no read-only notice |
| 4 · Press day | Close | F11 · Corrected edition + export | Facilitator console (laptop) | 1440×1640 | 07-F-home | /press-days/<id>/ · Console phase 10 (ConsoleClosingPanel + Edition) | 10; printed/unprinted closing state |
| 4 · Press day | ShareClose | S10 · Corrected edition · totals only | Shared screen | 1440×810 | ShareJoin | /screen/<token>/ · SharedScreen phase 10 (Edition) | state.closing.printed |
| 4 · Press day | PhoneClose | P12 · Corrected edition — private ratings | Contributor phone | 390×844 | PhoneJoin | /join/ · Phone phase 10 (ClosingQuestions) | closing seal flow (ask_confidence / said_sealed) |
| 4 · Press day | Success | F10 · The other ending (optional) | Facilitator console (laptop) | 1440×1180 | Close | — (no phase 09) | NOT IMPLEMENTED — backend PHASES go 08 → 10, no success-mode UI |
| 4 · Press day | ShareSuccess | S9 · The other ending | Shared screen | 1440×810 | ShareClose | — (no phase 09) | NOT IMPLEMENTED |
| 4 · Press day | PhoneSuccess | P11 · The other ending — write | Contributor phone | 390×844 | PhoneClose | — (no phase 09) | NOT IMPLEMENTED |
| 4 · Press day | PhoneOwnerTurn | V1a · Owner — goes last | Contributor phone | 390×844 | PhoneOwnerDecide | /join/ · Phone phase 05 (waiting, owner) | Owner waiting on the record; state.owner set |
| 4 · Press day | PhoneOwnerDecide | V1b · Owner — closing decision | Contributor phone | 390×844 | PhoneClose | /join/ · Phone OwnersCallForm (inside phase-10 ClosingQuestions) | NOT IMPLEMENTED as a standalone screen; call collected inside closing |
| 4 · Press day | PhoneLateJoin | V2 · Late join / reconnect | Contributor phone | 390×844 | PhoneWrite | /join/ · Phone (no late-join/reconnect branch) | NOT IMPLEMENTED |
| 4 · Press day | 08-F-preflight | 08 · Proofs (CTA 4) | Facilitator console (laptop) | 1440×1120 | Lobby | — (create → live PressDayConsole) | NOT IMPLEMENTED — no pre-session final-check page |
| 4 · Press day | 08-P-owner-join | 08 · Owner joins as a contributor (goes last) | Contributor phone | 390×844 | PhoneBrief | /join/ · Phone phase 02 (generic) | NOT IMPLEMENTED — no owner-specific join variant |
| 4 · Press day | 08-O-today | 08 · Owner home on session day | Owner (laptop) | 1440×974 | 08-P-owner-join | — (no owner web app) | NOT IMPLEMENTED |
| 4 · Press day | 09-F-guardrails-live | 09 · Live checks L1–L4 (replaces V3) | Facilitator console (laptop) | 1440×1160 |  | /press-days/<id>/ · Console aside "Live checks" (lines ~493–559) | Implemented as an aside list, not a banner under the phase track |
| 1 · Pitch | 01-O-how--steps | 01c · How it works · step by step (6 chapters, interactive) | Owner (laptop) | 1440×1100 | 01-O-how--steps, 01-O-how, 01-O-pitch--short, 02-O-decision, 03-O-signin | TODO | TODO |
