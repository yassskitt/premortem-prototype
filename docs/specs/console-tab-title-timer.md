# Spec: the console's tab title shows the time left

Issue: #62 · Depends on: surface-tab-titles · Builder: agent · Status: built

**Summary.** A facilitator presenting the shared screen can't see the console's clock, because it sits in another tab. While Off the record (the only phase with a time budget) is running, the console's tab title starts with the time left, e.g. "4:32 · Console · Off the record · Q3 pricing", and counts down as the clock does. When time runs out it starts "Time's up · ". In every other phase the title is exactly what the tab titles spec gives. Only the console's tab title changes; no API changes.

**Goal.** A facilitator on the shared-screen tab can read the time left in the phase from the console tab's title.

## Assumptions

- **Only Off the record (04) has a budget.** The API sends `seconds_left` only in 04 and `null` elsewhere (`views.py` `_seconds_left`). The request's example names "05 On the record", which has no clock; I read it as an illustration of the format and add no budget to other phases ("changing the timer itself" is out of scope).
- **Phase text follows the tab titles spec**: the phase's name, not its code ("Off the record", not "04 Off the record"). That spec is the base this builds on.
- **Format**: `<m:ss> · Console · <phase name> · <decision>`, using `formatCountdown`, the same function as the on-page timer, so the two always agree. At zero: `Time's up · Console · <phase name> · <decision>`.
- **Same source as the clock**: the title reads `state.seconds_left`, which the console polls every 500 ms (`POLL_MS`). No second timer is added.
- **Live phase only**, as in the tab titles spec: looking back at an earlier phase doesn't change the title, so the countdown stays in the title even while the page's own timer is hidden by the look-back.
- **The title is built in one place** (the console's title call from the tab titles spec), as a prefix on that title, not a separate hook.

## Acceptance criteria

- [x] In phase 04 with `seconds_left` 272, the console's `document.title` is "4:32 · Console · Off the record · <decision>".
- [x] When a new poll brings a lower `seconds_left`, the title updates to match it, and equals the on-page timer's text.
- [x] In phase 04 with `seconds_left` 0, the title is "Time's up · Console · Off the record · <decision>".
- [x] In every other phase (`seconds_left` null) the title has no prefix: "Console · <phase name> · <decision>".
- [x] After Advance out of 04, the prefix disappears on the next state.
- [x] While looking back at another phase during 04, the title still has the countdown.
- [x] The press-day list, sign-in, signed-out, shared screen and phone titles are unchanged from the tab titles spec. (Their existing tests in `App.test.tsx`, `SharedScreen.test.tsx` and `Phone.test.tsx` pass unchanged; only the console's title call changed.)
- [x] No page content changes, and no new timers or intervals are created.

## Edge cases

- **Long budgets**: the writing time is configurable up to 60 minutes, so the title can read "60:00"; `formatCountdown` never shows hours, as on the page.
- **Failed refresh**: the last good state stays, so the title freezes at its last time until the next successful poll (the page's timer does the same).
- **Empty decision name**: dropped as in the tab titles spec; the prefix is kept.
- **Tab in the background**: browsers throttle timers in hidden tabs, so updates may be late. The title is exact whenever the next poll lands, and the server computes the value, so it never drifts.
- **Concurrent Advance from another console**: the next poll removes the prefix.

## Out of scope

- **Shared screen and phone titles**: ruled out by the request.
- **Sounds or notifications at time up**: ruled out by the request.
- **Changing the timer** (budgets for other phases, a smoother local tick, starting or pausing it): ruled out by the request.
- **Over-time warnings in the title** (`over_time`, the "L3" overrun): a different signal from the budget countdown, and not requested.
- **Backend changes**: `seconds_left` is already in the console state.

## Test plan

- Backend: none; no API change.
- Frontend, in `Console.test.tsx`: countdown prefix in 04 and its update on a new poll, "Time's up" at zero, no prefix in other phases and after Advance, prefix kept while looking back. These tests use fake timers (`useFakePolling`), so advance with its `wait()`, which flushes effects inside `act`, and assert after it rather than in `waitFor`.
- Outside `make check`: with the console and shared screen in two real tabs during a real writing phase, watch the console tab's title count down from the shared-screen tab. Judge by eye on `make dev`.

## Deviations

- **The tab titles spec said the console's title ignores the timer.** Its test "the tab follows another tab's advance, and nothing else that changes" ran in 04 and asserted that a new `seconds_left` left the title as it was. This spec replaces that rule, so the test now runs in 02, where the title still ignores everything but surface, phase and decision. The countdown has tests of its own.
- **"Equals the on-page timer's text" holds above zero only.** At `seconds_left` 0 the page timer shows "0:00" and the title says "Time's up", as the third criterion asks. The test compares the two at 1:01.
- **"No new timers" is proven with fake timers**: after the first poll, exactly one timeout is pending (the next poll), and `setInterval` is never called.
