# Spec: the facilitator accepts, and the owner waits (contributors step 3 of 4)

Issue: none · Depends on: contributors-roles · Builder: agent · Status: queued

**Summary.** The invite link opens the facilitator's invite page (design `06-F-invite`). It shows who is asking, the story, the room, and what the facilitator does and doesn't do. The facilitator signs in with their existing account to accept, or declines. Until then the owner's home shows "Waiting for {name} to accept." (design `05-O-waiting`, check F1), with "Copy invite again" and "Choose someone else". A decline shows on the owner's home as Needed.

**Goal.** An invited facilitator accepts or declines, and the owner sees which.

## Assumptions

- Changed copy, because the person chose existing accounts: "Accept and create your account", "Your name", "Create passkey and accept", "Already have an account?" and "Sign in to accept" give way to "Sign in to accept", a "Sign-in" field prefilled with the invite's sign-in (editable, since usernames are case-sensitive at sign-in), "Password", and one "Sign in and accept" button. Under the button: "No account yet? Ask whoever runs Pre-Mortem to add one for this sign-in." "Set by Dana's invite. We never send email." stays, as "Set by {owner first name}'s invite. We never send email." "Dana sees it on her home" becomes "{owner first name} sees it on their home", since the app doesn't know anyone's pronouns.
- The owner's first name is the first word of the owner account's `first_name`. The design's owner title ("Dana Ortiz · Head of Pricing") is dropped: there's no field for a title, and the page shows the first name only.
- Two audiences, each built from its own allow-list (`allow-list-per-audience`). The link's token is the secret (`identifier-is-not-a-credential`). Anyone holding the link sees the decision's name, the owner's first name and the invite's `sign_in`, with the invite's `state` and `expires_at` so the page knows what to offer. The story, the room, the roles, the pledge state and the pre-mortem's id are shown only to the invited account, signed in.
- Signed out or as another account, the page shows the decision's name, "For {sign-in} · expires {Oct 30}", "{owner first} asked you to facilitate a pre-mortem.", "Your job" (fixed copy) and the form or the other-account line. The Advance Edition card, "The room" and the holds line appear once the invited account is signed in, with "For {facilitator first word}" in the kicker.
- A signed-in account that isn't the invited one sees "This invite is for {sign-in}." and "Sign out", in place of the form.
- The invited account is the one whose username equals the invite's `sign_in` after both get the normalisation owner usernames get (`normalize_username`, trimmed, lower-cased, as `_email` does): so "Kitt" invited as "kitt " matches. One helper makes this comparison for the read and for accept.

## Acceptance criteria

- [ ] **Read.** `GET /api/invites/<token>/` returns `200` with the same keys in every answer (`shape-is-stable`): `name`, `owner_first_name`, `sign_in`, `state` and `expires_at` for anyone; and `pre_mortem_id`, `facilitator_name`, `decision`, `success`, `commitment_date`, `edition_date`, `n`, `estimate_minutes`, `room` (names), `skeptic`, `outsider`, `pledged` and `holds`, which are `null` unless the invited account is signed in. An unknown token (including a replaced one, whose row step 2 deleted), or one still `invited` past `expires_at`, is `404 {"error": "This invite has expired or was replaced."}`. Accepted and declined invites keep answering after `expires_at`.
- [ ] **Accept.** `POST /api/invites/<token>/accept/` sets `accepted_by` and `accepted_at` when signed in as the invited account, and returns the read's body. It answers `401` signed out and `403 {"error": "This invite is for another account."}` for any other account. It is idempotent once accepted by that account. An unknown, expired or declined invite is `404`, with the read's error. The write is a conditional update that matches only a row not yet accepted, not declined and not expired; a deleted (replaced) row matches nothing. If it writes no row, the view reads again and answers by what it finds. CSRF is required.
- [ ] **Decline.** `POST /api/invites/<token>/decline/` sets `declined_at`, by the same kind of conditional update. Declining needs no sign-in, since the design offers it to anyone holding the link. An unknown, expired or already declined invite is `404`; an accepted one is `409`. It returns the read's body. CSRF is required.
- [ ] **Progress.** `progress.invite` (from step 2) now reaches `accepted`, with `accepted_at` set, and `declined`.
- [ ] **Facilitator access.** A new helper gives an account the pre-mortems whose invite it accepted. Every later facilitator endpoint uses it, in one place, and nothing else lets a facilitator read a pre-mortem. No facilitator endpoint exists until step 4, so this step tests the helper directly.
- [ ] **Routes.** `config/urls.py` serves the app page at `invites/<str:token>/` and `re_path(r"^facilitating/")`, as it does for `pre-mortems/`, and the API at the three `api/invites/` paths. `App.tsx`'s route table gains `/invites/<token>/`.
- [ ] **Tunnel.** `/invites/`, `/api/invites/`, `/facilitating/` and `/api/facilitating/` are added to `LAPTOP_ONLY_PREFIXES` in `config/tunnel.py`, and its docstring names them. They answer `404` through the tunnel, as sign-in does.
- [ ] **Invite page.** `/invites/<token>/` shows the copy of `docs/design/design-reference/specs/06-F-invite.md` with the Assumptions' changes. That covers the site bar "· Facilitator invite", the kicker, "{owner first} asked you to facilitate a pre-mortem.", the Advance Edition card (edition date, "{name} fails", decision, "Success:", Commitment, Edition date), "The room" ("{n} people · ~{est} min", "{owner first} · owner", the skeptic and outsider tags and the others), the holds line, "Your job" with the "You do" and "You don't" lists, and "Can't do it? Decline; {owner first} sees it on their home." A `404` shows the error.
- [ ] **Signing in.** "Sign in and accept" calls the existing `POST /api/auth/sign-in/` with the Sign-in field as typed, then accepts. A `401` shows "Email or password is wrong." and clears the password. On acceptance the page goes to step 4's practice page, `/facilitating/<id>/practice/`. Until step 4 is built, it instead shows "✓ Accepted. {owner first name} can see it on their home."
- [ ] **Owner home, waiting.** For an invite that is invited but not accepted, the home's Next block shows "Step 6 · waiting", "Waiting for {first word} to accept.", "Invite created {Oct 16} · expires {Oct 30}. Scheduling opens once {first word} accepts and confirms the story.", F1 Needed "Facilitator hasn't accepted yet", the CopyBlock "Copy invite again" (its text from the roles read), and "Choose someone else" (linking to roles). Beside it is a disabled "Schedule press day" with "Opens when {first word} accepts." Below are "The room · {n} contributors + facilitator", "Edit the room", and the facilitator's PersonRow tagged "Facilitator · pending" (step 1's `tag`). The 06 row reads "Waiting" with an F1 Needed chip, replacing step 2's "Invited {date}"; step 2's home tests change with it.
- [ ] **Declined or expired.** F1 reads "{first word} declined" or "The invite expired", with "Choose someone else". Accepted: the PersonRow tag reads "Facilitator", the 06 row reads "Accepted {Oct 18}" ✓, and the Next block waits on step 4's confirmation.

## Edge cases

- **The owner replaces the facilitator after acceptance.** The old invite is deleted. The old facilitator then gets `404` from every facilitator endpoint and from the invite.
- **The owner opens their own invite.** The sign-in can't be the owner's (R1), so they see "This invite is for {sign-in}."
- **An accepted facilitator opening the link again**, even after 14 days: they see the page with "✓ Accepted" and a link to practice.
- **A declined invite's link.** The read still answers, so the page says it was declined; accept and decline answer `404`.
- **Opening the link from another machine.** Deploys listen on 127.0.0.1 and `/invites/` stays off the tunnel, so the link opens only where the deploy's address does, as with every owner and facilitator page today.

## Out of scope

- **Creating an account from the invite:** the person chose existing accounts only.
- **Practice, confirmation and scheduling:** step 4.
- **The owner's title** ("Head of Pricing"): there's no field for it.

## Test plan

- **Backend (pytest):** the read signed out and as another account, with every invitee key present and `null`, and as the invitee with them filled; `404` for unknown, replaced and expired tokens, and still `200` for an accepted or declined one past `expires_at`; the invitee matched with a different case and outer spaces; accept as the invitee, as another account, signed out, twice, and on an expired, declined or replaced invite (`404`); decline after accept (`409`) and on an expired or declined invite (`404`); a race test that lands a competing decline between the view's read and its conditional update, so the update writes nothing (and patching it out makes the test fail, `patches-prove-they-bite`); a unit test that the access helper drops a pre-mortem once its invite is replaced; tunnel `404`s; CSRF.
- **Frontend (Vitest):** the page's strings, signed out and signed in as the invitee; another account; sign-in failure; accept navigates; decline; a `404`; the owner home's invited ("Waiting"), declined, expired and accepted states, with step 2's "Invited {date}" test updated.
- **Outside `make check`:** on staging, invite a `make facilitator` account, open the link in a second browser, and accept. Both themes and 360 px: layout and the device theme can't be measured in jsdom, so this is checked here and left unticked.

## Deviations

- Revised after a fact-check against the code: the read has two allow-listed audiences with every key always present (link holders see the decision's name, the owner's first name, the sign-in, state and expiry; only the signed-in invitee sees the story, room, roles, pledge and id); the owner's title is dropped and the first name is the first word of `first_name`; accept and decline answer `404` for expired, replaced or declined invites; the invitee is matched after owner-style normalisation; accept and decline are conditional updates, with a race test that lands a competing write; the access helper is unit-tested, since no facilitator endpoint exists until step 4; replaced invites are deleted (step 2), not revoked; the 06 row's "Waiting" replaces step 2's "Invited {date}"; the themes-and-widths criterion moved to "Outside `make check`", left unticked.
