# Spec: the facilitator accepts, and the owner waits (contributors step 3 of 4)

Issue: none · Depends on: contributors-roles · Builder: agent · Status: queued

**Summary.** The invite link opens the facilitator's invite page (design `06-F-invite`). It shows who is asking, the story, the room, and what the facilitator does and doesn't do. The facilitator signs in with their existing account to accept, or declines. Until then the owner's home shows "Waiting for {name} to accept." (design `05-O-waiting`, check F1), with "Copy invite again" and "Choose someone else". A decline shows on the owner's home as Needed.

**Goal.** An invited facilitator accepts or declines, and the owner sees which.

## Assumptions

- Changed copy, because the person chose existing accounts: "Accept and create your account", "Your name", "Create passkey and accept", "Already have an account?" and "Sign in to accept" give way to "Sign in to accept", a "Sign-in" field prefilled with the invite's sign-in (editable, since usernames are case-sensitive at sign-in), "Password", and one "Sign in and accept" button. Under the button: "No account yet? Ask whoever runs Pre-Mortem to add one for this sign-in." "Set by Dana's invite. We never send email." stays, as "Set by {owner first name}'s invite. We never send email." "Dana sees it on her home" becomes "{owner first name} sees it on their home", since the app doesn't know anyone's pronouns.
- Signed out, the page shows the story and "{n} people · ~{est} min" but not the room's names or the skeptic and outsider tags. Those are private to the owner and the facilitator (`05-O-roles`), and anyone holding the link could otherwise read them. The names and tags appear once the invited account is signed in.
- A signed-in account that isn't the invited one sees "This invite is for {sign-in}." and "Sign out", in place of the form.

## Acceptance criteria

- [ ] **Read.** `GET /api/invites/<token>/` returns `200` with the owner's name, the story (name, decision, success, commitment and edition dates), n and the estimate, the facilitator's name, `expires_at` and `state`. When the signed-in account's username matches the invite's `sign_in` case-insensitively, it also returns `room` (names), `skeptic`, `outsider` and the acknowledged holds. An unknown or revoked token, or one still `invited` past `expires_at`, is `404 {"error": "This invite has expired or was replaced."}`. Accepted and declined invites keep answering after `expires_at`.
- [ ] **Accept.** `POST /api/invites/<token>/accept/` sets `accepted_by` and `accepted_at` when signed in as the invited account, and returns the read's body. It answers `401` signed out and `403 {"error": "This invite is for another account."}` for any other account. It is idempotent once accepted, and refused with `409` once declined. A conditional update means two accepts can't both write. CSRF is required.
- [ ] **Decline.** `POST /api/invites/<token>/decline/` sets `declined_at`. Declining needs no sign-in, since the design offers it to anyone holding the link. It is refused with `409` once accepted. CSRF is required.
- [ ] **Facilitator access.** A new helper gives an account the pre-mortems whose unrevoked invite it accepted. Every later facilitator endpoint uses it, in one place, and nothing else lets a facilitator read a pre-mortem.
- [ ] **Routes.** `config/urls.py` serves the app page at `invites/<str:token>/` and `re_path(r"^facilitating/")`, as it does for `pre-mortems/`, and the API at the three `api/invites/` paths.
- [ ] **Tunnel.** `/invites/`, `/api/invites/`, `/facilitating/` and `/api/facilitating/` are added to `LAPTOP_ONLY_PREFIXES` in `config/tunnel.py` and answer `404` through the tunnel, as sign-in does.
- [ ] **Invite page.** `/invites/<token>/` shows the copy of `docs/design/design-reference/specs/06-F-invite.md` with the Assumptions' changes. That covers the site bar "· Facilitator invite", "For {first word} · expires {Oct 30}", "{owner} · …" "asked you to facilitate a pre-mortem.", the Advance Edition card (edition date, "{name} fails", decision, "Success:", Commitment, Edition date), "The room" ("{n} people · ~{est} min" and, signed in, "{owner first} · owner", the skeptic and outsider tags and the others), the holds line, "Your job" with the "You do" and "You don't" lists, and "Can't do it? Decline; {owner first} sees it on their home."
- [ ] **Signing in.** "Sign in and accept" calls the existing `POST /api/auth/sign-in/` with the Sign-in field as typed, then accepts. A `401` shows "Email or password is wrong." and clears the password. On acceptance the page goes to step 4's practice page, `/facilitating/<id>/practice/`. Until step 4 is built, it instead shows "✓ Accepted. {owner first name} can see it on their home."
- [ ] **Owner home, waiting.** For an invite that is invited but not accepted, the home's Next block shows "Step 6 · waiting", "Waiting for {first word} to accept.", "Invite created {Oct 16} · expires {Oct 30}. Scheduling opens once {first word} accepts and confirms the story.", F1 Needed "Facilitator hasn't accepted yet", the CopyBlock "Copy invite again", and "Choose someone else" (linking to roles). Beside it is a disabled "Schedule press day" with "Opens when {first word} accepts." Below are "The room · {n} contributors + facilitator", "Edit the room", and the facilitator's PersonRow tagged "Facilitator · pending" (step 1's `tag`). The 06 row reads "Waiting" with an F1 Needed chip.
- [ ] **Declined or expired.** F1 reads "{first word} declined" or "The invite expired", with "Choose someone else". Accepted: the PersonRow tag reads "Facilitator", the 06 row reads "Accepted {Oct 18}" ✓, and the Next block waits on step 4's confirmation.
- [ ] **Both themes and 360 px.**

## Edge cases

- **The owner replaces the facilitator after acceptance.** The old invite is revoked. The old facilitator then gets `404` from every facilitator endpoint and from the invite.
- **The owner opens their own invite.** The sign-in can't be the owner's (R1), so they see "This invite is for {sign-in}."
- **An accepted facilitator opening the link again**, even after 14 days: they see the page with "✓ Accepted" and a link to practice.
- **Opening the link from another machine.** Deploys listen on 127.0.0.1 and `/invites/` stays off the tunnel, so the link opens only where the deploy's address does, as with every owner and facilitator page today.

## Out of scope

- **Creating an account from the invite:** the person chose existing accounts only.
- **Practice, confirmation and scheduling:** step 4.

## Test plan

- **Backend (pytest):** read signed out without the room, and as the invitee with it; `404` for unknown, revoked and expired tokens, and still `200` for an accepted one past `expires_at`; the invitee matched with a different case; accept as the invitee, as another account, signed out, twice, and after decline; decline after accept; revoked access; tunnel `404`s; CSRF.
- **Frontend (Vitest):** the page's strings, signed out and signed in; another account; sign-in failure; accept navigates; decline; the owner home's invited, declined, expired and accepted states.
- **Outside `make check`:** on staging, invite a `make facilitator` account, open the link in a second browser, and accept.

## Deviations

- (none yet)
