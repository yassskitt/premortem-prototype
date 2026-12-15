# Spec: the owner home

Issue: none · Depends on: owner-sign-in, owner-pledge · Builder: agent · Status: built

**Summary.** After the pledge, and after every sign-in, the owner lands on their home (design `03-O-home`): their pre-mortems down the side, the current one's name and decision, the 11-step track, the next step ("Test the room"), a timeline from today to the edition date, "Before we go to print · by step", and the story with "Edit". From here the owner can edit the story, start another pre-mortem, or sign out. The room step itself (04) isn't built yet, so its button says so.

**Goal.** A signed-in owner sees where each pre-mortem stands, edits a story, and starts a new one.

## Assumptions

- Strings not in the design, proposed here: "Not open yet in the alpha." (under a disabled "Test the room" until step 04 is built); "Sign out" (a text button under the owner's name; the design shows none); for an unpledged pre-mortem, "Next · Owner pledge", "Agree to the pledge" and "Not agreed"; for a committed one, "Acknowledged holds: D6 Already committed. {reason}".
- The owner's name comes from `GET /api/auth/me/`'s `name`, falling back to the username when it is `null`, as `Pledge.tsx` does; the PersonRow is `owner-pledge`'s.
- Dates from the story (`YYYY-MM-DD`) are formatted as `storyDraft.ts` does today. `pledged_at` is a timestamp, so "Agreed Oct 16" is its date in the browser's own time zone.
- `/home/` shows the newest pre-mortem; `/pre-mortems/<id>/` shows a given one.
- The Decision row re-runs checks D0–D7 with today's date, so a commitment date that has since passed shows as Needed.

## Acceptance criteria

- [x] **Create while signed in.** The list view from `owner-sign-in` gains `POST`, and `detail` gains `PUT` (today it answers only `GET`). Both take `{"story": {...}}`, the same `story` key and object sign-up takes. `POST /api/pre-mortems/` returns `201 {"pre_mortem": {...}}`; `PUT /api/pre-mortems/<id>/` updates the owner's own and returns `200 {"pre_mortem": {...}}`, keeping `pledged_at` and `created_at`. A body that isn't a JSON object is `400 {"error": "body must be a JSON object"}`; a `story` that isn't one is `400 {"error": "story must be a JSON object"}` (the text `clean_story` already returns). Otherwise both validate exactly as sign-up's story does, through `clean_story`, with the same `400`s, and change nothing when refused; signed out `401`; another's id `404`; CSRF required.
- [x] **Progress.** `pre_mortem_json` gains `"progress": {"room": null, "roles": null, "invite": null, "schedule": null}`, so every reply that carries a `pre_mortem` has it, in every state (`shape-is-stable`). Each entry stays `null` until the contributors specs fill it in; this spec defines only the key and its null shape. The frontend's `PreMortem` type gains it, and the by-step rows 04–07 read it.
- [x] **Facilitator.** `GET /api/auth/me/` today returns only `username` and `name`, so it gains `"facilitator"`: `true` when the account `is_staff` (what `make facilitator`'s `createsuperuser` sets; sign-up never does) or has created a press day (the demo facilitator isn't staff), `false` otherwise and when signed out. Backend tests that compare the whole reply expect the new key. Home's site bar shows a "Console" link to `/console/` when it is `true`, and none otherwise.
- [x] **Story form, signed in.** On `/story/` (new) and `/pre-mortems/<id>/edit/` (prefilled from the API), the site bar shows the owner's PersonRow with "Owner" and "Sign out", as on home, not "No account yet · Sign in". "Save the story" calls `primeCsrf()`, then posts or puts directly: a new one goes to its pledge page, an edit back to `/pre-mortems/<id>/`; an error shows the API's message and keeps the form. The new-story draft key in `localStorage` is cleared on success; edits aren't written to it. The stored pre-mortem maps back to a `Draft`, the reverse of `Account.tsx`'s `storyOf` (`decision` to `stmt`, `commitment_date` to `commit`, `edition_date` to `horizon`, `committed_reason` to `reason`), with `acked = status === "committed"`.
- [x] **Story form copy, signed in.** The gate's ready line reads "Ready. Save it to your pre-mortems." in place of "Ready. Next, save it to an account."; "Your answers stay in this browser until you save." is hidden. On edit, the site bar's "Step 2 of 11" and the kicker "Test your decision · CTA 1" are hidden too. Signed out, `/story/` is as it is today.
- [x] **Story stays in budget.** `Story` scores 16 today; the signed-in branches (site bar, save, copy) are extracted into their own components or functions so it stays at 20 or under (`stays-in-budget`).
- [x] **Page.** `/home/`, `/pre-mortems/<id>/` and `/pre-mortems/<id>/edit/` use the Django routes and tunnel entries from `owner-pitch`; `App.tsx` gains the three routes, which today fall through to the pitch. The first two show the copy of `docs/design/design-reference/specs/03-O-home.md` from the pre-mortem's data: site bar "Pre-Mortem · Home" and PersonRow with "Owner" and "Sign out"; "Your pre-mortems" listing each (current one marked), with "Step 4 of 11 · The room" when pledged and "Step 3 of 11 · Owner pledge" (linking to the pledge page) when not; "+ New pre-mortem" to `/story/`, which opens the draft in `localStorage` (empty when there is none); a kicker with "✓ Story ready" when D0–D7 have nothing Needed and "✓ Pledge agreed" when pledged, joined by " · ", leaving out the part that isn't true; name and decision; StepTrack with Pitch and Decision done, then Account current when unpledged, or Account done and Room current when pledged.
- [x] **Next.** "Next · CTA 2 · The contributors", "Test the room", "4–6 people who know the plan, with at least one likely to disagree.", with the button per Assumptions. A pre-mortem not yet pledged shows instead "Next · Owner pledge" and an enabled accent button "Agree to the pledge" to its pledge page. Either way one accent-styled control. Before the pledge, the pledge row is the only one in "By step" with a "Next" chip.
- [x] **Timeline.** Headed "Timeline", as the design's copy has it. Today's date "Today" with "n days to commitment", or "Commitment date passed" when the commitment date is today or earlier (D4's rule); "By {commitment − 14 days}" "Press day" "At least 14 days before you commit"; commitment date "Commitment" "When it becomes hard to undo"; edition date "Edition date" "The date the story is printed for". Dates as "Jan 15, 2027". The press-day date comes from a new day-subtraction helper in `storyDraft.ts` (beside `addMonths`), not from `Date` arithmetic in the page.
- [x] **By step.** 02 Decision "n of 8" with ✓ when nothing is Needed or a Note, a Note chip when D7 is a Note, and a Needed chip linking to Edit when anything is Needed; 03 Account + pledge "Agreed {date}" (as "Agreed Oct 16", from `pledged_at` in the browser's time zone) ✓, or "Not agreed" with a Needed chip and a "Next" chip; 04 The room "Not started", with a "Next" chip only when pledged; 05 Roles "Not started", 06 Facilitator "Not invited", 07 Schedule "Not set", each with a "Later" chip. Rows 04–07 show these while their `progress` entry (`room`, `roles`, `invite`, `schedule`) is `null`, which is always, until the contributors specs. Then "Acknowledged holds: none." or, for a committed decision, "Acknowledged holds: D6 Already committed. {reason}"
- [x] **The story.** "The story", "Edit" (to `/pre-mortems/<id>/edit/`), "Success looks like" and the text, Commitment, Edition date and Status. Commitment, Edition date and Status reuse `Account.tsx`'s facts list and `STATUS_LABEL`, moved to be shared rather than copied.
- [x] **Sign out** calls `POST /api/auth/sign-out/` and goes to `/`. Signed out on any of these pages: goes to `/sign-in/`. An account with no pre-mortems on `/home/`: goes to `/story/`.

## Edge cases

- Another account's id in `/pre-mortems/<id>/`: "not found" and a link to `/home/`.
- Commitment under 14 days away: the press-day date is before today; the timeline shows it as it is, and D7's Note shows in the Decision row.
- Editing so that D6 becomes a Hold without a reason: refused by the form's gate as on `/story/`, and by the API.
- Commitment date passed: the timeline says "Commitment date passed", the Decision row shows D4 as Needed, and saving an edit is refused until the date moves (D4, the API's rule too).
- An unsaved anonymous draft in `localStorage` when the owner signs in: "+ New pre-mortem" opens it, so nothing is lost; saving it clears it.
- A facilitator who also owns pre-mortems: lands on `/home/` from sign-in and reaches the console through the "Console" link. An account that isn't a facilitator sees no link.

## Out of scope

- **Steps 04–11** (room, roles, facilitator, schedule, proofs, press day link, send, next editions): later pages of the design.
- **Deleting a pre-mortem:** not in the design.

## Test plan

- **Backend (pytest):** the shared validation table is split in two: account rows (name, email, password, taken email), run against sign-up only, and story rows (body not an object, `story` not an object, every story field case), run against sign-up, create and update; each refused request changes nothing. Update keeps `pledged_at` and `created_at`; other's id `404`; `401`; `403` without CSRF; `progress` present and all `null` on every reply with a `pre_mortem`; `me`'s `facilitator` true for a staff account and for one that has created a press day, false for an owner and signed out.
- **Frontend (Vitest):** the three routes render their pages, not the pitch; home strings from a fixture; pledged and unpledged variants, including which row carries "Next"; timeline dates including the 14-day subtraction and "Commitment date passed"; by-step rows including a passed commitment; "Agreed {date}" from a `pledged_at` near midnight in local time; holds line both ways; the "Console" link with and without `facilitator`; owner name falling back to the username; sign out; redirects; story form signed in posts and puts, its PersonRow and copy, the edit prefill (including `acked` for a committed story), and "+ New pre-mortem" opening a stored draft.
- **Outside `make check`:** on staging, a full walk from the pitch to home and a second pre-mortem, in both themes at 360 px, with the side list stacking above the content at narrow widths: layout and the device theme can't be measured in jsdom, so this is checked here and left unticked.

## Deviations

- Revised after a fact-check against the code: create and update take `{"story": {...}}` with the existing error texts, through the list view's new `POST` and `detail`'s new `PUT`; `pre_mortem_json` gains a `progress` object of nulls and `me` a `facilitator` flag for home's "Console" link; the signed-in story form gets its copy, PersonRow, the reverse of `storyOf` and a budget note; the timeline gets its heading, a passed-date line and a day-subtraction helper; only the pledge row carries "Next" before the pledge; "Agreed" uses the browser's date; `App.tsx` gets the three routes; the validation table is split into account and story rows; the themes-and-widths criterion moved to "Outside `make check`", to stay unticked as in `owner-pitch` and `owner-pledge`.
- Built: in "Your pre-mortems" the name links to `/pre-mortems/<id>/` and, while unpledged, "Step 3 of 11 · Owner pledge" beside it links to the pledge page (two sibling links, since a link can't hold another).
- Built: before the pledge, row 04 The room carries a "Later" chip; the spec says only that "Next" appears there once pledged.
- Built: `/pre-mortems/<id>/` finds the pre-mortem in the list call it already makes for the side, so another account's id is "not found" without a second request.
- Built: the story form, signed in, shares home's site bar, so a facilitator sees the "Console" link there too.
- Built: `/story/` shows the signed-out form until `GET /api/auth/me/` answers, and keeps it if that call fails.
- Built: the StepTrack on home is labelled "Journey", the design's label, in place of the default "Your journey".
- Built: the pitch's "unknown address" test listed `/home/` and `/pre-mortems/3/`, which are now routes; it now uses other unknown paths.
- Note from the fact-check: `facilitator` is a display hint for the "Console" link only; any signed-in account can create a press day and open the console, as before this change.
- Outside `make check`: the walk from the pitch to home and a second pre-mortem, in both themes at 360 px, is for staging and wasn't run here.
