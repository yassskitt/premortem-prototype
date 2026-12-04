# Spec: a short writing time on staging

**Summary.** Off the record's writing time is 5 minutes everywhere, which makes walking through it by hand on staging slow. Staging gets 60 seconds instead, set by the deploy script; production and development keep 5 minutes. The prompt about "we" appears at half the writing time, so 2:30 left on 5 minutes and 0:30 left on staging, and it can be tested there too. Nothing changes for a room on production.

**Goal.** A person testing on staging goes through Off the record, prompt included, in a minute.

## Acceptance criteria

- [x] **Setting.** `config/settings.py` reads `WRITING_SECONDS` from `DJANGO_WRITING_SECONDS`, defaulting to `300` when it is unset or empty. A value that isn't a whole number from 10 to 3600 raises `ImproperlyConfigured` at startup, naming the variable, so a bad deploy fails its smoke test rather than running with a broken timer.
- [x] **Prompt at half.** `PROMPT_AT_SECONDS_LEFT` is `WRITING_SECONDS // 2` (150 by default, 30 at 60). The constants `WRITING_SECONDS` and `PROMPT_AT_SECONDS_LEFT` leave `pressday/models.py`; `views.py` and `test_api.py` (which imports `WRITING_SECONDS` from `.models`) read `settings.WRITING_SECONDS` at call time, so tests can change it with the `settings` fixture.
- [x] **API.** The console state (`_console_state`) and the phone state (`_phone_state`) carry `prompt_at_seconds_left`, an integer, in every phase; a phone that was removed or moved (`{"removed": true}`, `{"moved": true}`) doesn't, as it carries nothing else. The screen state doesn't, since the screen doesn't show the prompt. `seconds_left` is unchanged: counted from `writing_started_at` with the configured length.
- [x] **Frontend.** `Console.tsx` and `Phone.tsx` show the prompt when `seconds_left <= state.prompt_at_seconds_left`, and the hardcoded `PROMPT_AT_SECONDS_LEFT` in `frontend/src/headline.ts` is removed. The field goes on `ConsoleState` and `JoinedPhoneState` in `api.ts`, and on the fixtures that build them: `consoleData` in `testApi.ts`, and `JOINED` and `WRITING` in `Phone.test.tsx`.
- [ ] **Staging only.** `start()` in `scripts/deploy.sh` passes `-e DJANGO_WRITING_SECONDS=60` when the environment is staging, and nothing for production, so promote and production rollback run 300. Staging's own rollback also runs 60.
  *Not provable in `make check`: it needs Podman. Proven on the host by `make deploy-staging`, then a press day on staging whose timer starts at 1:00 and shows the prompt at 0:30.*

## Edge cases

- `DJANGO_WRITING_SECONDS` is `abc`, `0`, `-5`, `9`, `3601` or `60.5`: startup fails with `ImproperlyConfigured`.
- Writing is under way when staging is redeployed with a different length: `seconds_left` is recomputed from `writing_started_at` with the new length; it may jump or close at once. Accepted on staging.
- Migration `0002` hardcodes 300 for press days already in 04 when it ran. It is applied and stays as it is.

## Out of scope

- Changing the length from the console: the request is about staging for manual testing, not a facilitator control.
- A short time for local development: `DJANGO_WRITING_SECONDS` works there too, but nothing sets it by default.

## Test plan

- Backend (`config/test_deploy.py`): `_settings_from_env` also reports `WRITING_SECONDS`, and a sibling helper runs the same import without `check=True` and returns its `stderr`. Default 300 when unset and when empty; `60` read as 60; each bad value from the edge cases fails, with the variable's name in `stderr`.
- Backend (`pressday/test_api.py`): with `settings.WRITING_SECONDS = 60`, `seconds_left` counts down from 60 and writing closes at 60; console and phone states carry `prompt_at_seconds_left` 150 by default and 30 at 60. Existing tests keep passing with the default.
- Frontend (`Phone.test.tsx`, `Console.test.tsx`): the existing prompt tests, which flip from 151 to 150 seconds left (`Console.test.tsx` around line 251, and `Phone.test.tsx`'s "from two and a half minutes left"), are rewritten to take the threshold from the state, using a value other than 150: the prompt shows at `prompt_at_seconds_left` and not one second above it. Tests that assume 300 or 5:00 still pass at the default and stay as they are.
- Outside `make check`: the `deploy.sh` flag. Proven on the host by `make deploy-staging`, then starting a press day on staging and seeing the timer start at 1:00 and the prompt at 0:30.

## Deviations

- (none yet)
