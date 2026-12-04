# Spec: slice 0, facilitator sign-in and The Advance Edition look

**Summary.** The facilitator signs in to the console with a username and password, and signs out. Accounts are made from the command line with `make facilitator`; there is no sign-up page and no email. The app takes on The Advance Edition look: the brief's colour tokens in a light and a dark theme that follow the device's setting, and Fraunces and Public Sans served by the app itself. Signed in, the console shows the masthead and, until slice 1 replaces it, the Tasks list as it is today.

**Goal.** A facilitator with an account signs in to a console in The Advance Edition look; anyone else sees only the sign-in page.

## Acceptance criteria

- [x] **Accounts.** Django's `auth` and `sessions` apps and their middleware are installed; their tables come from Django's own migrations, which the container already runs on start. A facilitator is any active user. `make facilitator ENV=staging|production` runs Django's `createsuperuser` in that environment's container with a terminal attached (`podman exec -it`), because without one it skips silently and still exits 0. It asks for a username, an email (left blank) and a password. Settings add Django's minimum-length (8) and common-password validators; `createsuperuser` lets the person running it override them, which is their call. *Apps, middleware and validators are proven by tests. On the host, 2026-12-04: `make facilitator ENV=staging` created an account in the staging container, which shows the container's secret key reaches the command, and that account signed in at `http://localhost:8081` in Chrome.*
- [x] **Sign in.** `POST /api/auth/sign-in/` with `{"username": ..., "password": ...}` signs in and returns `200 {"username": ...}`. A wrong password, an unknown user and an inactive user all return the same `401 {"error": "Username or password is wrong."}`.
- [x] **Input.** A body that isn't a JSON object, or a username (1–150 characters) or password (1–1024) that isn't a string of that length, returns `400 {"error": "..."}` without checking credentials.
- [x] **Who is signed in.** `GET /api/auth/me/` returns `200 {"username": "<name>"}` when signed in and `200 {"username": null}` when not.
- [x] **Sign out.** `POST /api/auth/sign-out/` ends the session and returns `200 {"username": null}`, signed in or not.
- [x] **CSRF.** Sign-in and sign-out without a CSRF token return `403` and change nothing. Django rotates the CSRF token at sign-in; the app reads the token from the cookie on every request, so a write after sign-in still passes.
- [x] **Signed out, the page** shows the masthead and a sign-in form: Username, Password and one "Sign in" button, the page's only accent element.
- [x] **Signing in** with correct details shows the console: masthead, "Signed in as \<name\>", a "Sign out" button and the Tasks list. Wrong details show the API's error, keep the username and clear the password.
- [x] **Reloading while signed in** opens the console directly; **signing out** returns to the sign-in form.
- [x] **Colour tokens.** `frontend/src/tokens.css` defines the brief's nine tokens (`bg`, `paper`, `ink`, `ink2`, `dim`, `rule`, `rule2`, `accent`, `onAccent`) as CSS custom properties with the light values, and the dark values under `prefers-color-scheme: dark`. A test reads the file and fails if a value differs from the brief, or if ink, ink2 or dim on bg or paper, or onAccent on accent, falls below 4.5:1 contrast in either theme.
- [x] **Type.** Fraunces (upright and italic) and Public Sans come from `@fontsource-variable` packages bundled into the build, so no page requests another host. Public Sans 16 px for body text and 15 px for UI; Fraunces 800 for the masthead and screen titles. Kickers are 12–13 px uppercase with 0.14em tracking, in `ink2`: the brief's author decided on Dec 4 that kickers don't use accent, and `ink2` is this spec's proposal. *The production build bundles nine `.woff2` files and its CSS and HTML name no other host; sizes are set in `styles.css`. On staging in Chrome, 2026-12-04, the network panel showed every asset served from `localhost`.*
- [x] **Components, only those this slice shows:** the masthead under a 3 px ink rule; underline fields; the accent-filled pill (56 px tall) for the one next action; the ink-outline pill for a secondary action. Transitions take 150 ms and are off under `prefers-reduced-motion`. *jsdom applies no CSS, so these rest on reading `styles.css`: the masthead rule, underline fields, both pills, the 150 ms transitions and the reduced-motion override. By hand on staging in Chrome, 2026-12-04: both themes followed the system appearance, and with reduce-motion on, button changes looked instant. Nothing in this slice animates a button except a theme switch, so that check can't tell 0 ms from 150 ms.*

## Edge cases

- Signing in as someone else while signed in replaces the first session (Django's `login`).
- Usernames are case-sensitive, as Django stores them.
- A `GET` on sign-in or sign-out returns `405`. A write to `me` without a CSRF token gets `403` from the CSRF check before the method check, and `405` with one.
- In Safari on `http://localhost`, sign-in will most likely fail with `403`, for the reason the README gives for adding a task failing there; the README already says to use Chrome or Firefox.
- Two tabs: signing out in one leaves the other showing the console until it reloads. Nothing in this slice acts on that.

## Out of scope

- **Sign-up, password reset, email.** The brief rules out email; accounts come from the command line, and `manage.py changepassword` already resets a password.
- **Sign-in throttling.** The app is reachable only from the laptop until slice 2, whose "what the public address exposes" item takes it on.
- **Requiring sign-in on any endpoint.** Nothing yet belongs to a facilitator. Slice 1's session endpoints are the first to require it, and the Tasks API, open as today, goes in slice 1.
- **A theme switch.** Themes follow the device; the brief doesn't mention a switch.
- **Components no screen here uses** (check chips, AI cards, columns, paper boxes): each comes with the slice that first shows it.

## Ledger and docs

"Authentication and per-user data" narrows to per-user data (a facilitator's sessions are theirs), which slice 1 fires. "Host commands run code the agent can edit" gains `make facilitator`. The ledger's stage line notes that facilitator accounts now exist. `docs/architecture.md` replaces "No admin, sessions or auth apps" with the auth apps and endpoints. The plan's slice 2 item gains sign-in throttling.

## Test plan

- **Backend (pytest):** sign-in success; the three identical `401`s; each `400` case, parametrised, with credentials never checked; `me` signed in and out; sign-out; `403` without a token on sign-in and sign-out, and success with one; a common password refused by the configured validators.
- **Frontend (Vitest):** signed-out form only; successful sign-in shows the console with the name and Tasks; wrong details show the error and clear the password; loading while signed in shows the console; sign-out returns to the form; the tokens test above, which reads `tokens.css` through Vite's `?raw` import so the frontend needs no Node types.
- **Outside `make check`, by hand, recorded in the PR:** `make facilitator ENV=staging` and a sign-in on staging in Chrome; the browser's network panel shows fonts from the app's own address only; both themes by switching the system appearance; reduced motion turns transitions off.

## Deviations

- **The sign-in form has a kicker ("Facilitator console") and a title ("Sign in"), and the console has the same kicker above "Signed in as"**, beyond what the two criteria list. The Type criterion needs a kicker somewhere this slice shows, and a form without a heading leaves screen readers without a landmark.
- **The Tasks list is restyled, not left exactly as it is today.** It sits inside the signed-in console, uses the underline field and takes the ink-outline pill for "Add", so the console has no unstyled controls. Its behaviour and tests are unchanged.
- **Vitest is told to process `tokens.css`** (`css.include` in `vite.config.ts`). By default it blanks every CSS file, including a `?raw` import, so the tokens test would read an empty string.
