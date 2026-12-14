# Spec: sign in as a returning owner

Issue: none · Depends on: owner-account, refactor-follow-ups · Builder: agent · Status: built

**Summary.** "Sign in" on the pitch and the story form opens the returning owner's page (design `03-O-signin`): "Welcome back.", work email and password, and a way to test a decision first for someone new. An owner lands on their home; an account with no pre-mortems (a facilitator) lands on the console. With passwords chosen over passkeys, the recovery-code mode of the design is dropped.

**Goal.** An owner who created an account signs back in and reaches their pre-mortems.

## Assumptions

- Copy changed for passwords: "Sign in with passkey", "Lost your device? Use a recovery code", "Recovery code", "XXXX-XXXX", "Each code works once…" and "Back to passkey" are dropped; the form has "Work email" and "Password" fields and one "Sign in" button.
- The page uses the existing `POST /api/auth/sign-in/`. It sends what was typed, trimmed, as `username`, lowercased only when it contains "@" (owners' usernames are their lowercased emails), so a facilitator can also sign in here with a plain username. The field is therefore `type="text"` with `inputmode="email"`.
- On `400` or `401` the page shows "Email or password is wrong." in place of the API's message, whose wording is about usernames.
- Until `owner-home` is built, `/home/` shows the pitch (the app's fallback from `owner-pitch`).

## Acceptance criteria

- [x] **List endpoint.** `GET /api/pre-mortems/` is a new URL in `config/urls.py` (today there are only `<int:pk>/` and `<int:pk>/pledge/`); the Django route, the app's page and the tunnel already cover the prefix. It returns `200 {"pre_mortems": [...]}`, the signed-in account's pre-mortems newest first (`order_by("-created_at", "-pk")`), each built by `pre_mortem_json`, so with the same keys `owner-account`'s `pre_mortem` has; another account's never appear. Signed out: `401 {"error": "sign in first"}`, as the press-day endpoints answer. Other methods: `405`.
- [x] **Route.** `App.tsx` gains a `/sign-in/` route; today that address falls through to the pitch. The page is a new component with a name distinct from `App.tsx`'s facilitator `SignIn` (for example `OwnerSignIn` in `OwnerSignIn.tsx`); the console's form stays as it is.
- [x] **Page.** `/sign-in/` shows the Masthead, "Welcome back.", "For owners and facilitators. Contributing to a session? Use your facilitator's code.", "Work email" (`type="text"`, `inputmode="email"`, `autocomplete="username"`), "Password" (`autocomplete="current-password"`), "Sign in" as the page's only accent-filled control, and "New here? Test a decision first. You'll create an account after." with "Test a decision first" linking to `/story/`.
- [x] **Submit.** "Sign in" calls `primeCsrf()`, then `POST /api/auth/sign-in/` with the username as Assumptions say. The button is disabled while the request runs.
- [x] **Where it leads.** After a `200`, the page fetches `/api/pre-mortems/` and goes to `/home/` when the list isn't empty, else to `/console/`.
- [x] **Wrong details.** A `401` or `400` shows "Email or password is wrong.", keeps the email and clears the password.
- [x] **Already signed in.** Opening `/sign-in/` while signed in goes straight where a sign-in would lead.

## Edge cases

- Email typed with capitals or spaces: matches, since the page lowercases and trims it and `owner-account` stored it that way. A facilitator's mixed-case username without "@" is sent as typed.
- An inactive account: the same `401` as a wrong password (slice 0's rule).
- A facilitator whose username is an email with capitals (made by `make facilitator`): can't sign in here, since the page lowercases it and the endpoint compares exactly, so they get "Email or password is wrong."; they still sign in at `/console/`, which sends the username as typed. Accepted.
- A facilitator with pre-mortems of their own: goes to `/home/`, which shows a "Console" link for a facilitator (specified in `owner-home`); the console stays at `/console/`.
- The list request failing after a successful sign-in: the page shows the error and stays; a reload leads on (already signed in).

## Out of scope

- **Passkeys and recovery codes:** the person chose passwords.
- **Signed-in site bars on the pitch and story pages** ("Sign in" becoming the account): not in the design; a signed-in owner reaches home from `/sign-in/`.
- **Sign out:** on the owner home, `owner-home`.

## Test plan

- **Backend (pytest):** list signed out `401`; only the account's own, newest first (two created in the same instant order by `pk`); keys identical to sign-up's `pre_mortem`. An owner signed up through `/api/owners/` with a mixed-case, padded email signs in through the existing endpoint with that email lowercased and trimmed, as the page sends it; the same email sent raw gets `401`, since the endpoint doesn't fold case.
- **Frontend (Vitest):** `/sign-in/` renders the page, not the pitch; the page's strings and the absence of every dropped passkey string; `primeCsrf` called before the sign-in post; email lowercased and trimmed, plain username sent as typed; `401` message, email kept, password cleared; leads to `/home/` with pre-mortems and `/console/` without; already-signed-in redirect.
- **Outside `make check`:** sign in on staging in Chrome as the owner made in `owner-account` and as a `make facilitator` account. Both themes and 360 px, every control at least 44 px, and the page a 720 px column on wide screens, as the design frame: layout and the device theme can't be measured in jsdom, so this is checked here and left unticked.

## Deviations

- Revised after a fact-check against the code: the list endpoint is named as a new URL with its order (`-created_at`, `-pk`); the page primes CSRF, gets its own `/sign-in/` route and a name apart from the console's `SignIn`; a facilitator's capitalised email username is an accepted edge case, and a facilitator with pre-mortems finds the console through home's "Console" link; the backend sign-in test signs up first; the themes-and-widths criterion moved to "Outside `make check`", to stay unticked as in `owner-pitch` and `owner-pledge`.
- Built: the page renders nothing until `GET /api/auth/me/` answers, so the form doesn't flash up for someone already signed in, as the console does. While a signed-in visitor is sent on, the page shows only the Masthead (and the error, if the list request fails).
- Built: "Sign in" carries the design's trailing arrow (`Button arrow`). The Masthead isn't a link to the pitch, as in the design frame, because the shared `Masthead` component has none.
- Built: the existing pitch test that `/sign-in/` falls through to the pitch now leaves `/sign-in/` out, since the address has its own page.
- Not proven in `make check`: both themes, 360 px, 44 px controls and the 720 px column (Test plan, "Outside `make check`"). The page's `.signin` column is `max-width: 720px` with the design's 80 px side padding from 720 px up; checking it on staging in Chrome is left to a person.
