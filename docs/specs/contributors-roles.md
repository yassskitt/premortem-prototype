# Spec: assign roles and copy the facilitator invite (contributors step 2 of 4)

Issue: none · Depends on: contributors-room · Builder: agent · Status: queued

**Summary.** "Continue to roles" leads to the roles page (design `05-O-roles` and its Needed variant `05-O-roles--block-owner`). The owner names a facilitator and gives that person's sign-in, then picks a skeptic and an outsider from the room. Checks R1–R4 run as they go. The facilitator can't be the owner or someone in the room (Needed). A missing skeptic or outsider is a Hold, acknowledged with a reason. Saving makes a one-use invite link, valid for 14 days, which the owner copies and sends themselves; nothing is emailed. Facilitators sign in with an existing account (one added with `make facilitator`), as the person decided, so the invite names that account's sign-in.

**Goal.** An owner names a neutral facilitator, a skeptic and an outsider, and has an invite link to send.

## Assumptions

- Changed copy, because accounts already exist: the field "Their work email" becomes "Their sign-in", with the hint "The email or username they sign in with. Nothing is sent; you copy the invite yourself."
- The invite text fills in the design's sentence: "Hi {facilitator's first word}, would you facilitate a pre-mortem on our {name, first letter lower-cased}? About an hour, before {commitment − 14 days, as "Jan 1"}. Accept here: {origin}/invites/{token}/". The link line reads "Works once, for {first word} only. Expires in 14 days."
- Before the first save the copy block reads "Save roles to make the link." in place of the link.
- R1 and R2 match as the design does, case-insensitively. R1 is the sign-in matching the owner's username, or the name matching the owner's full name or first word. R2 is the name, or its first word, matching a room member's full name or first word.
- The block-owner variant's "so Marcus would lose his voice" becomes "so {first word} would lose their voice", since the app doesn't know anyone's pronouns.
- The sign-in is stored as typed (trimmed) and compared case-insensitively. Accounts from `make facilitator` (`createsuperuser`) may have usernames with capitals, and sign-in matches them exactly.

## Acceptance criteria

- [ ] **Schema.** `PreMortem` gains `skeptic` and `outsider` (FKs to `RoomMember`, null, `SET_NULL`) and `skeptic_reason` and `outsider_reason` (500, blank). A new `FacilitatorInvite` has `pre_mortem` (FK, cascade), `name` (150), `sign_in` (150), `token` (unique, from `secrets.token_urlsafe`), `created_at`, `expires_at`, `accepted_by` (FK to the user, null), `accepted_at`, `declined_at`, `revoked_at` (all null). At most one invite per pre-mortem is unrevoked. One new migration.
- [ ] **Read.** `GET /api/pre-mortems/<id>/roles/` returns `200 {"facilitator": {name, sign_in, state, invite_url, expires_at} | null, "skeptic_id", "outsider_id", "skeptic_reason", "outsider_reason"}`. `state` is one of `invited`, `accepted`, `declined` or `expired`. Accepted and declined stand whatever the date; only an invite still `invited` past `expires_at` is `expired`. The ownership answers are as in step 1.
- [ ] **Save.** `PUT /api/pre-mortems/<id>/roles/` takes `{"facilitator": {name, sign_in}, "skeptic_id", "outsider_id", "skeptic_reason", "outsider_reason", "remove_member_id"}` and returns the read's body. The current invite is revoked and a new one made when the name or sign-in differs from it (compared case-insensitively), or when it is declined or expired. Otherwise it is kept, whether invited or accepted. `remove_member_id` (R2's "Remove {name} as a contributor") deletes that room member in the same transaction. It is applied before R2 is checked, and refused if the room would fall below C1's minimum. CSRF is required.
- [ ] **Validation, in the view, before anything changes.** Each failure is `400 {"error": "..."}`. The name must be 1–150 characters after trimming. The sign-in must be 1–150 characters after trimming. Owner's sign-in or name: "You can't facilitate your own plan." (R1). The name of someone in the room: "{name} is a contributor. Facilitators don't write, vote or rate." (R2). `skeptic_id` or `outsider_id`, when given, must be a member of this room, and the two may be the same person. A missing skeptic or outsider needs a trimmed reason of at least 3 characters (R3, R4); a reason is stored as `""` once someone is named.
- [ ] **CopyBlock.** A new `CopyBlock` in `frontend/src/ui`, per `docs/design/advance-edition/components/CopyBlock/README.md`, shows a label, the text, and a copy button that reads "✓ Copied" after copying with `navigator.clipboard.writeText`.
- [ ] **Page.** `/pre-mortems/<id>/roles/` shows the copy of `docs/design/design-reference/specs/05-O-roles.md`, with the Assumptions' changes. That covers the site bar "· Step 5 of 11", "Three people make the room work." and its standfirst, the Facilitator block with Name and sign-in, the invite CopyBlock, Skeptic and Outsider each choosing one room member (or none) with the design's question, "Before we go to print · Criteria 4 + 5" with R1–R4, "Save roles", and "Skeptic and outsider tags are private to you and the facilitator."
- [ ] **R1/R2 Needed.** They show the `05-O-roles--block-owner` copy. For R1 that is "You can't facilitate your own plan.", the why, and "Who could do it?" with its two suggestions. For R2 it is "{name} is a contributor", "Facilitators don't write, vote or rate, so {name} would lose their voice.", "Pick someone else" (clears the facilitator fields) and "Remove {name} as a contributor".
- [ ] **Gate.** "Save roles" is the only accent-filled control. While R1 or R2 is Needed or a Hold is unacknowledged, it is disabled with the design's line: "Add what's needed" and/or "Acknowledge {k} hold(s)", joined by " and ", + " to continue." On `200` the page stays and shows the invite's link in the CopyBlock, with "Don't forget to copy the invite." until it is copied and then "Invite copied. Send it however you usually reach {first word}." The site bar's "Home" leads on.
- [ ] **Owner home.** The room page's "Continue to roles" opens this page. Once roles are saved, the side list reads "Step 6 of 11 · Facilitator" and the StepTrack's current step is Facilitator. The 06 row reads "Invited {Oct 16}" with a "Next" chip. The 05 row reads "Facilitator, skeptic, outsider" with ✓, or with a Hold chip per missing tag. Acknowledged holds list "R3 No skeptic. {reason}" and "R4 No outsider. {reason}".
- [ ] **Both themes and 360 px.**

## Edge cases

- **The skeptic is removed from the room later.** `SET_NULL` reopens R3 as an unacknowledged Hold, and the home shows it.
- **The room gains someone with the facilitator's name.** R2 is Needed again on the home and on this page, and step 4's scheduling refuses until it is fixed.
- **Re-saving with only the tags changed.** The invite and its link are kept.
- **An expired or declined invite.** Saving again with the same facilitator makes a fresh link, so the owner can ask the same person again.
- **The link only opens where the deploy's address does.** Deploys listen on 127.0.0.1, and `/invites/` stays off the tunnel because it carries a sign-in. So the facilitator opens the link on the machine running Pre-Mortem, as owners and `make facilitator` accounts already do.

## Out of scope

- **Accepting, declining and the owner's waiting home:** step 3.
- **Sending the invite:** no email is ever sent.
- **Creating an account from the invite:** the person chose existing accounts only.

## Test plan

- **Backend (pytest):** each `400`; R1 by sign-in and by name; R2 case-insensitive; a changed facilitator revokes and replaces the invite while unchanged keeps it; remove-member in the same transaction and its C1 floor; `SET_NULL` on removal; `401`, `404`, `403` without CSRF.
- **Frontend (Vitest):** each check's states; the block-owner variant and both actions; the invite text from a fixture, including the date and the lower-cased name; the copy button; save and navigate; the home's 05 row.
- **Outside `make check`:** copy the invite on staging in Chrome (the clipboard needs a secure origin), in both themes at 360 px.

## Deviations

- (none yet)
