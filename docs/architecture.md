# Architecture

Small on purpose, so the workflow around it is easy to read.

## Shape

- **Backend**: Django 5.2 serving a JSON API. SQLite for the demo. Django's `auth` and `sessions` apps hold facilitator accounts and sign-ins; there is no admin, sign-up page or email. Accounts are made with `make facilitator`, which runs `createsuperuser`. The `pressday` app holds press days, each owned by one facilitator, their contributors, each contributor's confidence answer and their off-the-record notes. A contributor has no account: the phone's Django session remembers which contributor it is, the rejoin code it last saw, and which press days it was removed from. A contributor's rejoin code, shown only on their own phone, lets another browser take their place (after a tunnel restart, say); it changes on every use, which cuts off the browser that held the place.
- **Frontend**: React 19 + TypeScript built with Vite. In development, Vite proxies `/api` to Django so the browser sees one origin. One app serves three surfaces, chosen by the address: the facilitator's console (`/`, `/press-days/<id>/`), the phone (`/join/`) and the room's shared screen (`/screen/<token>/`). In the deployed build Django returns `index.html` for those addresses, so a reload works.
- **Live updates**: each surface asks for its own state every 500 ms, so an advance shows everywhere within a second. There are no websockets, and gunicorn runs one process.
- **Contract**: `GET /api/csrf/` sets the CSRF cookie. `GET /api/auth/me/` returns `{"username": ...}`, `null` when signed out. `POST /api/auth/sign-in/` takes `{"username", "password"}` and returns `401` for wrong details, the same for every cause. `POST /api/auth/sign-out/` ends the session. Signed in: `GET/POST /api/press-days/` lists your own and creates one; `GET /api/press-days/<id>/` is the console's state; `POST /api/press-days/<id>/advance/` takes `{"phase"}`, the phase the console is showing, and returns `409` if the press day has moved on; `POST /api/press-days/<id>/contributors/<id>/remove/`, `.../acknowledge/` and `.../rejoin-code/`, which issues a new rejoin code and returns it once, in that reply. The console's state carries `public_url`, the tunnel's address or `null`. Anyone else's press day is `404`. Without an account: `POST /api/join/` takes `{"code", "name"}` and an optional `rejoin_code`, needed to take a name that is already in the room; `GET /api/phone/` is this browser's place, or `{"moved": true}` once another browser has taken it; `POST /api/phone/confidence/` takes `{"confidence"}`, an integer 1–5, once, in phase 02; `POST /api/phone/notes/` takes `{"text"}` and `PATCH`/`DELETE /api/phone/notes/<id>/` change or remove one of this contributor's own notes, only while 04's five minutes of writing are open (`409` otherwise, `404` for a browser without an active contributor, including one cut off by a rejoin, or someone else's note); `GET /api/screen/<token>/` is the shared screen's state, which never includes a name. Every state endpoint carries `seconds_left`, the writing time left in 04 and `null` in other phases; advancing from 04 is refused until it reaches 0. `GET /healthz` reports liveness.
- **Privacy**: no state endpoint but the author's own phone carries the text of an unshared note, and none carries anyone's confidence number: the console gets counts (answers sealed, notes per contributor) and the author's phone gets only whether its answer is sealed. `test_no_state_endpoint_shows_another_persons_confidence_or_notes` checks every state endpoint in 02–04.
- **Look**: `frontend/src/tokens.css` holds the colour tokens for both themes, which follow the device's setting; fonts are bundled from `@fontsource-variable` packages.

## Request flow

1. The console and the phone call `/api/csrf/` when they load, which sets the `csrftoken` cookie. The shared screen only reads, so it doesn't.
2. Every request sends the cookie value back as `X-CSRFToken`.
3. Django's CSRF middleware rejects any write without a matching token. Signing in rotates the token, which is why the app reads the cookie on every request rather than once.
4. Views validate input and return `400 {"error": "..."}` on bad input, so malformed data never reaches the model.

## Configuration

All deployment values come from environment variables (`.env.example` lists them). With `DJANGO_DEBUG` unset the app refuses to start without `DJANGO_SECRET_KEY`, enables secure cookies, HTTPS redirect and HSTS, and requires `DJANGO_ALLOWED_HOSTS`.

## Public address

`make tunnel ENV=…` runs `cloudflared` in a container sharing the app container's network and gives the app a random `https://…trycloudflare.com` address. Cloudflare ends HTTPS and sets `X-Forwarded-Proto`, which Django trusts (`SECURE_PROXY_SSL_HEADER`) because the app is published only on the laptop's `127.0.0.1`; that is what lets the phone's `https://` origin pass the CSRF check. The app reads the current address from cloudflared's metrics endpoint (`DJANGO_TUNNEL_METRICS_URL`) for the console.

**The laptop-only rule:** on a `trycloudflare.com` host, `config.tunnel.LaptopOnlyMiddleware` answers `404` for the console (`/`, `/press-days/…`), sign-in, sign-out and every `/api/press-days/…` endpoint, before WhiteNoise and the CSRF check. Every other path answers through the tunnel, including the phone, the shared screen, `/api/csrf/`, `/api/auth/me/`, `/healthz` and the frontend's assets, so the facilitator works on `http://localhost`. The list names what is blocked, not what is allowed: a new facilitator endpoint outside `/api/press-days/` must be added to `LAPTOP_ONLY_PATHS` or `LAPTOP_ONLY_PREFIXES`.

## Deployment

Not included. The demo stops at a green `make check` and a production frontend build, because a deploy target would add credentials the agent workflow is designed not to have. When you add one, keep deploy credentials out of the agent job and in a separate, human-triggered workflow.
