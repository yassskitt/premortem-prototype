# Spec: the owner pledge

Issue: none · Depends on: owner-account · Builder: agent · Status: built

**Summary.** Right after creating an account, the owner makes two promises (design `03-O-pledge`, check A1): "I’ll go last." and "I won’t rebut." A preview shows what contributors will see: the failure headline, the owner's name, and whether they have agreed. Both must be ticked to go on to the pre-mortem. The app records when the owner agreed.

**Goal.** An owner agrees to go last and not to rebut, and the pre-mortem records it.

## Assumptions

- The pledge is per pre-mortem (`PreMortem.pledged_at` from `owner-account`), as the home's "Account + pledge · Agreed {date}" row suggests.
- Once agreed, it can't be withdrawn here; the page shows both ticked.
- Until `owner-home` is built, `/home/` shows the pitch (the app's fallback from `owner-pitch`).
- The owner's name comes from `GET /api/auth/me/`'s `name` (added by `owner-account`).

## Acceptance criteria

- [x] **Read one.** `GET /api/pre-mortems/<id>/` returns `200 {"pre_mortem": {...}}` (the keys `owner-account` defined) for the signed-in owner's own; another account's or a missing id is `404 {"error": "not found"}`; signed out `401 {"error": "sign in first"}`. The same ownership check serves every `/api/pre-mortems/<id>/…` endpoint, in one place.
- [x] **Agree.** `POST /api/pre-mortems/<id>/pledge/` with `{"go_last": true, "no_rebuttal": true}` sets `pledged_at` to now if it is null and returns `200 {"pre_mortem": {...}}`; a second call keeps the first time. A body that isn't a JSON object, or either value not exactly `true`, is `400 {"error": "agree to both promises"}` and changes nothing. CSRF required; 404 through the tunnel (the `/api/pre-mortems/` prefix, from `owner-pitch`).
- [x] **PersonRow.** A new `PersonRow` in `frontend/src/ui`, per `docs/design/advance-edition/components/PersonRow/README.md`, shows a `Monogram` (now exported from `ui/index.ts`) with a name and an optional second line.
- [x] **Page.** `/pre-mortems/<id>/pledge/` (route and tunnel entry from `owner-pitch`) shows the copy of `docs/design/design-reference/specs/03-O-pledge.md`: site bar "Pre-Mortem · Step 3 of 11 · Owner pledge" with a PersonRow of the account's name; kicker "Before the room"; "Two promises, because you own the plan."; the two promises, each a 44 px checkbox row with its line and why; the "Contributors will see this" card with "The Advance Edition", Headline "{name} fails", "{owner name} · owner" and "On every phone, before the headline."; "People tend to speak up more when they know the owner agreed to hear them out."
- [x] **States.** With neither ticked: Needed chip (A1), "Agree to both to continue.", the card reads "Hasn’t agreed yet."; with one: "One promise left."; with both: the card reads "Has agreed to go last and not to rebut." and "Go to your pre-mortem", the page's only accent-filled control, is enabled. It is disabled until both are ticked.
- [x] **Submit.** "Go to your pre-mortem" posts the pledge and on `200` goes to `/home/`; an error shows the API's message and keeps both ticks.
- [x] **Already agreed.** Opening the page for a pledged pre-mortem shows both ticked and the button enabled.
- [x] **Signed out or not theirs.** Signed out: the page goes to `/sign-in/`. A `404`: the page shows "not found" and a link to `/home/`.
- [ ] **Both themes and 360 px.**

## Edge cases

- Two tabs agreeing at once: both succeed; `pledged_at` is the earlier write (set only where null, in one conditional update).
- A tampered body `{"go_last": "yes"}`: `400`.

## Out of scope

- **Showing the pledge on contributors' phones in a press day:** pre-mortems and press days aren't linked yet; that arrives with the steps that turn a pre-mortem into a press day.
- **Withdrawing the pledge:** not in the design.

## Test plan

- **Backend (pytest):** read own/other/missing/signed out; agree sets the time once (second call unchanged, time patched); each `400`; `403` without CSRF; another account's pledge is `404` and unchanged.
- **Frontend (Vitest):** the strings in each of the three tick states; button disabled until both; success navigates to `/home/`; already-agreed state; signed-out redirect.
- **Outside `make check`:** from a new account on staging, the pledge then home, in both themes at 360 px.

## Deviations

- **Page:** the page also shows the design's standfirst, "The tool holds you to both. Agreeing now means no surprises on press day." The spec's copy list leaves it out, but the criterion asks for the copy of `03-O-pledge.md`, which has it.
- **Already agreed:** the two checkboxes are shown ticked and disabled, since the pledge can't be withdrawn here (Assumptions). Unticking would otherwise disable the button while the record still stands.
- **PersonRow:** built as the spec says, a monogram, a name and an optional second line. The README's tag (Owner · goes last, Facilitator, Skeptic, Outsider) is left for the spec that first shows one.
- **Contributors' preview:** the owner line in the preview is a `Monogram` beside "{owner name} · owner" rather than a `PersonRow`, so the initials come from the name alone.
- **Both themes and 360 px:** unticked. Every colour comes from the tokens, which `tokens.test.ts` and `styles.test.ts` hold to both themes, and the layout wraps (flex with `min-width: 0`, the phone preview at `min(300px, 100%)`). What proves it is the staging check in the test plan: a new account, the pledge, then home, in both themes at 360 px.
