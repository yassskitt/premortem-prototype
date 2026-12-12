# Spec: contributors by email, and their past editions (step 4 of 4)

Issue: none · Depends on: record-at-print · Builder: agent · Status: built

**Summary.** Phones join with the join code, a name and an email. The email identifies the person within a press day. Rejoining still needs the rejoin code, so an email alone never gives anyone a seat. A phone can open "Your editions", which lists every printed edition from a press day the same email took part in and wasn't removed from. The facilitator sees each contributor's email; nobody else does. Typed emails aren't confirmed: a known limit of the demo. Built on step 3's record.

**Goal.** A person can reread every edition they helped write, and the facilitator can tell who took part.

## Acceptance criteria

- [x] **Schema.** `Contributor` gains `email`, with a `UniqueConstraint` on (`press_day`, `email`). The new migration first deletes every existing press day, as steps 2 and 3 do, since existing contributors have no email to be unique on or to rejoin by. Like steps 2 and 3, it also deletes every Django session row, because adding the constraint rebuilds the `Contributor` table and its ids start again. Staging and production hold mock data.
- [x] **Joining.** `POST /api/join/` takes `code`, `name`, `email` and an optional `rejoin_code`.
  - The email is trimmed and lower-cased, then checked in the view: at most 254 characters, then Django's `validate_email`. A missing or bad one is `400 {"error": "..."}`, before any lookup.
  - A place is matched by email, not name. An email that already has a place in this press day needs its rejoin code: `400` with `needs_rejoin_code: true`, as a taken name works today. A wrong code counts towards the lock.
  - A name another active contributor uses, under a different email, is `400`, so the room can tell people apart.
  - A removed contributor's email is `403`, from any browser.
- [x] **Facilitator.** Each console contributor carries `email`, before and after print. The sidebar shows it.
- [x] **Phone: the list.** `GET /api/phone/editions/` returns `{"editions": [{id, decision_name, edition_date, printed_at}]}`, ordered by `-printed_at`. It lists the printed press days where a contributor with this browser's email exists and wasn't removed.
  - The email comes from the contributor this browser holds, whether live or printed, and whether removed or not. Being removed from one press day hides only that one.
  - No contributor gives `404 {"error": "not joined"}`. So does a moved browser before print; after print, step 3 accepts the contributor id alone.
- [x] **Phone: one edition.** `GET /api/phone/editions/<id>/` returns `{decision_name, edition_date, printed_at, call, totals, items: [{id, title, fix, owner, sign}]}` for a press day in that list. Anything else is `404`. `votes` is not included.
- [x] **Phone UI.**
  - The join form has an Email field (`type="email"`). Rejoining asks for the email and the rejoin code, and so does the lost-connection hint.
  - A "Your editions (n)" button appears whenever the list isn't empty: in the footer on live phases, and beside "Join another press day" on a printed phone.
  - The list is fetched when the phone loads and again when its press day prints, not polled; the button's count comes from it. The button opens the list by decision name and date. Choosing one shows it in the existing `Edition` component, with Back. `Phone.tsx` adapts the reply to `Edition`'s props: `closing` becomes `{printed: true, call, totals}`, and the items get empty `pieces` and `missing`.
  - `api.ts` gains `listEditions()`, `getEdition(id)` and `email` on console contributors.
- [x] **Smoke test and tunnel tests.** `scripts/smoke.py` sends a valid email in its join probe, so it still expects `404` for an unknown code; `config/test_deploy.py` and `config/test_tunnel.py` send an email in their joins.
- [x] **Demo.** The cast joins as `<name>@example.com`. The cast list and the instructions give each member's email and rejoin code.

## Edge cases

- **Someone else's email.** Anyone who joins a live press day with another person's address can list that person's editions. This is a deliberate exception to `identifier-is-not-a-credential`, accepted for the demo (decided 11 Dec 2026) and recorded under Accepted risk in the ledger; confirming emails is deferred.
- **Same person, new browser.** Same email plus the right rejoin code takes the seat; the email alone never does.
- **Removed, then joins again.** `403` by email, even from a fresh browser.
- **No editions.** There's no button.
- **Tunnel.** Both new routes are GETs under `/api/phone/`. Like the other phone routes, they're open through the tunnel.
- **Privacy.** `email` is added to the per-surface allow-list from step 3: allowed in the console state, refused in the list, screen and phone states, and in both editions replies.

## Out of scope

- **Confirming an email.** Deferred (decided 11 Dec 2026).
- **A person table or contributor accounts.** Matching the email is enough for now.
- **Showing pieces or who voted in a past edition.** Both are deleted at print.

## Test plan

- Backend (`test_api.py`):
  - email validation, including the 254 limit;
  - matching by email, the rejoin with a wrong code counting towards the lock, the name clash, and the removed email's `403`;
  - the editions list across press days: unprinted and removed ones skipped, newest first, and a removed browser still listing its others;
  - `404` for no contributor, a moved browser before print, and an edition not in the list;
  - `email` refused outside the console.
- Backend (`test_demo.py`): the new cast-list format; its rejoin sends the email with the name and code; the demo plays through.
- Frontend:
  - `Phone.test.tsx`: the join form sends the email; rejoining asks for the email and the code; the button appears only with editions; opening, choosing and going Back; no votes shown.
  - `Console.test.tsx`: contributors show their email.
- Outside `make check`: `make demo` starts from a fresh database each run, so it can't show two editions. Instead, on `make dev`, run two short press days and join both from one browser with the same email. After the second prints, "Your editions (2)" should open both.

## Deviations

- **Unknown email with a rejoin code.** The spec doesn't say; like an unknown name before, it is `400 {"error": "Nobody here has that email"}`, and the code isn't counted against anyone.
- **The name on a rejoin.** The spec doesn't say; the place is matched by email alone and keeps the name it joined with, whatever name is typed.
- **Two joins racing for one email.** The loser gets the same `400` with `needs_rejoin_code: true`, from the unique constraint, rather than a 500.
- **Removed phones.** The editions button is specified only on live phases and the printed phone, so a removed phone shows none, though the API still lists its other editions.
- **Files the spec didn't name.** `config/test_deploy.py` makes no join of its own; it checks the smoke test's join body, which now carries the email. `pressday/test_migrations.py` joins after migrating, so it gains an email and a test that the new migration deletes every press day and browser session. `api.ts`'s `join()` takes the email. `docs/architecture.md`'s contract describes the new join and routes.
- **Outside `make check`.** Every criterion is proven by a test. The manual check on `make dev` (two press days joined from one browser, then "Your editions (2)") wasn't run in this cloud session.
