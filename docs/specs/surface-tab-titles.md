# Spec: tab titles that say which screen you're on

Issue: #59 · Depends on: none · Builder: agent · Status: built

**Summary.** Every tab is titled "Premortem Panel", so a facilitator with the console and the shared screen side by side can't tell them apart. Each surface now sets its own tab title: the console shows "Console · <phase> · <decision>", the shared screen "Screen · <decision>", a contributor's phone "<decision>". With no press day open, or when signed out, the title stays "Premortem Panel". Nothing on the page itself changes, and no API changes.

**Goal.** A facilitator can tell the console, the shared screen and a phone apart from the browser tab title alone.

## Assumptions

- Separator is " · ", the app's existing one (e.g. "Looking back · read-only"). Examples: "Console · Alone, in silence · Q3 pricing", "Screen · Q3 pricing".
- "Phase" is the phase's name (`phase.name`, e.g. "Alone, in silence"), not its code, since a name says more in a narrow tab.
- The console shows the **live** phase, not the one being looked back at. The title is for not acting in the wrong tab, and the live phase is what Advance acts on; looking back is local to the console and read-only.
- The console title applies only while a press day is open (`PressDayConsole`). The press-day list, the sign-in form and the signed-out state keep "Premortem Panel": there is no decision to name.
- The shared screen before its first load, or on a lost or unknown link (no state), keeps "Premortem Panel".
- The phone shows the decision's name only once joined. The join form, and the removed and moved notices, keep "Premortem Panel".
- Implemented as one small hook, `useTabTitle(title | undefined)`, with a `useEffect` that sets `document.title` and restores the title it found on first use (`index.html`'s "Premortem Panel") when the title becomes `undefined` or the component unmounts. No library is added. It is called above the early returns in `PressDayConsole` (while there is no state) and `Joined` (for the moved and removed states, which carry no decision name), passing `undefined` there.
- Titles are set as plain text through `document.title`, so a decision name with markup characters is not interpreted.

## Acceptance criteria

- [x] With a press day open, the console's `document.title` is "Console · <live phase name> · <decision name>".
- [x] When the console's live phase changes (poll or Advance), the title updates to the new phase name.
- [x] While the console is looking back at an earlier phase, the title still names the live phase.
- [x] The shared screen's `document.title` is "Screen · <decision name>" once its state has loaded.
- [x] A joined phone's `document.title` is the decision's name.
- [x] The title is "Premortem Panel" on: the sign-in form, the press-day list, signed out after Sign out, the shared screen before its state loads or on a 404, and the phone's join form, removed and moved notices.
- [x] Opening a press day then going back to "All press days" or signing out returns the title to "Premortem Panel".
- [x] No rendered page content changes; `index.html`'s `<title>` stays "Premortem Panel".
- [x] No title changes for any reason other than surface, phase and decision name (not the timer, here count, join code, or the contributor's name).

## Edge cases

- **Empty decision name.** The API requires one, but if it is ever blank, drop the empty part rather than show "Console · Phase · ".
- **Long names.** Left to the browser to truncate; the surface word comes first so it survives truncation.
- **Phone rejoin or joining another press day.** Title follows the current state's decision name; the phone remounts per press day.
- **Removed or moved while the page is open.** `Joined` stays mounted when its poll returns removed or moved, so the title returns to "Premortem Panel" because the hook's input becomes `undefined`, not through an unmount.
- **Failed refresh.** The last good state stays, so the title keeps its last values until the next successful poll.
- **Sign-out from an open press day.** The console unmounts, and the hook's cleanup restores "Premortem Panel" right after the sign-in form renders.

## Out of scope

- **Favicons per surface**: ruled out by the request.
- **Any visible change on the page**: ruled out by the request.
- **Titles reacting to anything else** (timer, counts, look-back phase, attention flags such as "Live checks"): ruled out by the request.
- **Distinct titles for the press-day list or sign-in**: the request keeps "Premortem Panel" there.
- **Backend changes**: the state endpoints already carry `decision_name` and `phase`.

## Test plan

- Backend: none; no API change.
- Frontend (jsdom never loads `index.html`, so `document.title` starts empty; tests set "Premortem Panel" in a `beforeEach`, and assert inside `waitFor` or `act` since the title is set in an effect): a hook test for setting and restoring the title; `Console.test.tsx` (title with a press day open, update on phase change, unchanged while looking back, reset on leaving), `SharedScreen.test.tsx` (loaded vs. not loaded or 404), `Phone.test.tsx` (joined vs. join form, removed, moved) and `App.test.tsx` (sign-in and signed-out stay "Premortem Panel").
- Outside `make check`: with the console and the screen open in two real tabs, the tabs read differently. Judge by eye on `make dev`.

## Deviations

- The Assumptions' example phase, "Alone, in silence", is not a phase in the app. The titles use the real phase names, e.g. "Console · Off the record · Q3 pricing".
- The spec placed the hook above the early returns in `PressDayConsole` and `Joined` only. `SharedScreen` also returns early when it has no state (before its first load, or on a 404), so it calls the hook above that return too, passing `undefined` there.
- On "No rendered page content changes": the hook renders nothing, every existing rendering test passes unchanged, and a test pins `index.html`'s `<title>`. The criterion that two real tabs read differently is still judged by eye on `make dev`; it is not covered by `make check`.
