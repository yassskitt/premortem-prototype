# Spec: sign in as a returning owner

Issue: none · Depends on: owner-account, refactor-follow-ups · Builder: agent · Status: queued

**Summary.** "Sign in" on the pitch and the story form opens the returning owner's page (design `03-O-signin`): "Welcome back.", work email and password, and a way to test a decision first for someone new. An owner lands on their home; an account with no pre-mortems (a facilitator) lands on the console. With passwords chosen over passkeys, the recovery-code mode of the design is dropped.

**Goal.** An owner who created an account signs back in and reaches their pre-mortems.

## Assumptions

- Copy changed for passwords: "Sign in with passkey", "Lost your device? Use a recovery code", "Recovery code", "XXXX-XXXX", "Each code works once…" and "Back to passkey" are dropped; the form has "Work email" and "Password" fields and one "Sign in" button.
- The page uses the existing `POST /api/auth/sign-in/`. It sends what was typed, trimmed, as `username`, lowercased only when it contains "@" (owners' usernames are their lowercased emails), so a facilitator can also sign in here with a plain username. The field is therefore `type="text"` with `inputmode="email"`.
- On `400` or `401` the page shows "Email or password is wrong." in place of the API's message, whose wording is about usernames.
- Until `owner-home` is built, `/home/` shows the pitch (the app's fallback from `owner-pitch`).

## Acceptance criteria

- [ ] **List endpoint.** `GET /api/pre-mortems/` returns `200 {"pre_mortems": [...]}`, the signed-in account's pre-mortems newest first, each with the same keys `owner-account`'s `pre_mortem` has; another account's never appear. Signed out: `401 {"error": "sign in first"}`, as the press-day endpoints answer.
- [ ] **Page.** `/sign-in/` shows the Masthead, "Welcome back.", "For owners and facilitators. Contributing to a session? Use your facilitator's code.", "Work email" (`type="text"`, `inputmode="email"`, `autocomplete="username"`), "Password" (`autocomplete="current-password"`), "Sign in" as the page's only accent-filled control, and "New here? Test a decision first. You'll create an account after." with "Test a decision first" linking to `/story/`.
- [ ] **Where it leads.** After a `200`, the page fetches `/api/pre-mortems/` and goes to `/home/` when the list isn't empty, else to `/console/`.
- [ ] **Wrong details.** A `401` or `400` shows "Email or password is wrong.", keeps the email and clears the password.
- [ ] **Already signed in.** Opening `/sign-in/` while signed in goes straight where a sign-in would lead.
- [ ] **Both themes and 360 px**, every control at least 44 px; the page is a 720 px column on wide screens, as the design frame.

## Edge cases

- Email typed with capitals or spaces: matches, since the page lowercases and trims it and `owner-account` stored it that way. A facilitator's mixed-case username without "@" is sent as typed.
- An inactive account: the same `401` as a wrong password (slice 0's rule).
- A facilitator with pre-mortems of their own: goes to `/home/`; the console stays at `/console/`.
- The list request failing after a successful sign-in: the page shows the error and stays; a reload leads on (already signed in).

## Out of scope

- **Passkeys and recovery codes:** the person chose passwords.
- **Signed-in site bars on the pitch and story pages** ("Sign in" becoming the account): not in the design; a signed-in owner reaches home from `/sign-in/`.
- **Sign out:** on the owner home, `owner-home`.

## Test plan

- **Backend (pytest):** list signed out `401`; only the account's own, newest first; keys identical to sign-up's `pre_mortem`; an email-shaped username signs in through the existing endpoint.
- **Frontend (Vitest):** the page's strings and the absence of every dropped passkey string; email lowercased and trimmed, plain username sent as typed; `401` message, email kept, password cleared; leads to `/home/` with pre-mortems and `/console/` without; already-signed-in redirect.
- **Outside `make check`:** sign in on staging in Chrome as the owner made in `owner-account` and as a `make facilitator` account.

## Deviations

- (none yet)
