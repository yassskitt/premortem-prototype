# Spec: save your story and create an account

Issue: none · Depends on: owner-story-draft · Builder: agent · Status: built

**Summary.** "Save the story" leads to the account page (design `03-O-account`): the draft shown as an Advance Edition page with "Still to be written · press day" under it, and "Create your account" beside it. The owner gives their name, work email and a password; the app creates the account and saves the story to it in one step, signs them in, and moves on to the owner pledge. The person chose email and password over the design's passkeys, so there is no passkey and no recovery-codes screen (`03-O-recovery`).

**Goal.** An owner with a ready draft creates an account and finds their story saved to it.

## Assumptions

- Copy changed for passwords: the button reads "Create account" (not "Create passkey"); a third field "Password" has the hint "At least 8 characters."; the line under the button reads "Next: your owner pledge." in place of the passkey sentence.
- An account's username is its email, trimmed and lowercased, so an email is at most 150 characters (the username's limit and sign-in's); the name goes in `first_name`. Any active account can still open the console, as slice 0 set; separating roles belongs to the facilitator steps.
- The story lives in a new `premortems` app as `PreMortem`, owned by its account, kept until deleted (no delete yet).

## Acceptance criteria

- [x] **Schema.** `PreMortem`: `owner` (FK to the user, cascade), `name` (40), `decision` (300), `success` (500), `commitment_date`, `edition_date`, `status` (`exploring`, `drafted`, `approved`, `committed`), `committed_reason` (500, blank), `pledged_at` (null), `created_at`. One new migration.
- [x] **Sign-up.** `POST /api/owners/` with `{"name", "email", "password", "story": {"name", "decision", "success", "commitment_date", "edition_date", "status", "committed_reason"}}` creates the user and the pre-mortem in one transaction, signs in, and returns `201 {"username", "name", "pre_mortem": {...}}`, where `pre_mortem` has `id` and the story's fields, `pledged_at` (null) and `created_at`, always the same keys.
- [x] **Validation, in the view, before anything is created**, each `400 {"error": "..."}`: body not a JSON object; `name` not 1–150 characters after trimming; `email` failing Django's `EmailValidator` or over 150 characters; `password` not a string of 1–1024 characters (sign-in's limit) or refused by the configured validators (their messages joined); story fields missing, of the wrong type, empty after trimming or over their limits; dates not `YYYY-MM-DD`; commitment date not after today (D4); edition date not after the commitment date (D5); `status` not one of the four; `committed` with a trimmed reason under 3 characters (D6). Today comes from `django.utils.timezone.localdate()`, patched in tests.
- [x] **Taken email.** An email that already has an account (compared lowercased) returns `400 {"error": "An account with this email already exists. Sign in instead."}` and creates nothing. Two requests racing for one email: the loser's `IntegrityError` is caught and answered the same way.
- [x] **Who is signed in.** `GET /api/auth/me/` returns `{"username", "name"}`, `name` being `first_name` or `null` when empty, so later pages can show the owner's name after a reload. Existing callers read only `username`.
- [x] **CSRF and tunnel.** Without a CSRF token: `403`, nothing created. `/api/owners/` answers 404 through the tunnel (added to `config/tunnel.py`); `/account/` and `/api/pre-mortems/` are already covered by `owner-pitch`.
- [x] **Page.** `/account/` shows the copy of `docs/design/design-reference/specs/03-O-account.md` with the Assumptions' changes: site bar "Pre-Mortem · Step 3 of 11", "Have an account? Sign in"; StepTrack with Pitch and Decision done, Account current; kicker "✓ Ready to print · 8 of 8"; the draft card (masthead "The Advance Edition · draft" and the edition date as `formatEditionDate` gives it, "Thursday, April 1, 2027"; Headline, sentence, Success looks like; Commitment / Edition date / Status with dates as "Jan 15, 2027"; the three "Still to be written" columns); "Edit the story" to `/story/`; "Only you and your facilitator need accounts. Contributors join with a code."
- [x] **No draft, or not ready.** Opening `/account/` with no draft, or one with a Needed or unacknowledged Hold, sends the browser to `/story/`.
- [x] **Submit.** "Create account" is the page's only accent-filled control. On `201` the draft is removed from `localStorage` and the browser goes to `/pre-mortems/<id>/pledge/`. On `400` the API's error shows above the form, name and email are kept, the password is cleared, and the draft stays.

## Edge cases

- A draft whose commitment date passed since it was written: the server refuses with D4's error; the page shows it, with "Edit the story" to fix it.
- Browser and server dates differ near midnight: the server's date decides.
- Already signed in: `/api/owners/` returns `400 {"error": "You're already signed in."}`; the page shows it. (Saving another story while signed in is `owner-home`'s.)
- Double submit: the button is disabled while the request runs; a second request after the first signed in gets "You're already signed in.", and a concurrent one the taken-email error.

## Out of scope

- **Passkeys and recovery codes (`03-O-recovery`):** the person chose passwords.
- **Password reset:** no email is ever sent; `manage.py changepassword` on the host remains the way.
- **Sign-up throttling:** sign-up answers only on the laptop's address, as sign-in does.

## Test plan

- **Backend (pytest):** success creates exactly one user and one pre-mortem and signs in; each `400`, parametrised, creates nothing; taken email, case-insensitive; already signed in; `403` without CSRF; tunnel 404s; a failure after the user is created rolls both back.
- **Frontend (Vitest):** redirect without a ready draft; the card's strings from the draft; success clears the draft and navigates; error keeps name and email and clears the password.
- **Outside `make check`:** create an account on staging in Chrome from a fresh draft; both themes and 360 px against the screenshot.

## Deviations

- **Who is signed in:** the spec said existing callers read only `username`; three backend tests compared the whole `/api/auth/me/` reply, so they now expect `"name": null` too. The frontend reads only `username`.
- **Taken email:** compared with `username__iexact` against every account, so a facilitator's mixed-case username also counts as taken.
- **A ready draft with no status:** the story's checks don't ask for a status, so such a draft reaches `/account/`. It is sent as it is; the server refuses it (`story.status must be one of …`) and the page shows that, with "Edit the story" to fix it. The card's Status shows "—".
- **A stale reason:** the draft keeps its reason when the status changes, so the page sends `committed_reason` only for a Committed story, and `""` otherwise.
- **Kicker:** "8 of 8" is written as is: a draft that reaches the page always passes all eight checks.
- **The pledge page:** `/pre-mortems/<id>/pledge/` belongs to `owner-pledge`; until it is built that address shows the pitch.
- **Outside `make check`:** creating an account on staging in Chrome, both themes and 360 px against the screenshot are still to do on the host.
