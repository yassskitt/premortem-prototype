# Architecture

Small on purpose, so the workflow around it is easy to read.

## Shape

- **Backend**: Django 5.2 serving a JSON API, with SQLite. Django's `auth` and `sessions` apps hold accounts and sign-ins. Facilitator accounts are made with `make facilitator`; an owner makes their own at `/account/` (`POST /api/owners/`), which saves their story as a `PreMortem` in the `premortems` app. There is no admin and no email. The `pressday` app holds everything else. A contributor has no account: their phone's Django session remembers which contributor it is.
- **Frontend**: React 19 + TypeScript built with Vite. In development, Vite proxies `/api` to Django so the browser sees one origin. One app serves its surfaces, chosen by the address: the owner's pitch (`/`) and how it works (`/how-it-works/`), the facilitator's console (`/console/`, `/press-days/<id>/`), the phone (`/join/`) and the room's shared screen (`/screen/<token>/`). An address the app doesn't know shows the pitch. In the deployed build Django returns `index.html` for those addresses and the owner journey's (`/story/`, `/sign-in/`, `/account/`, `/home/`, `/pre-mortems/…`), so a reload works.
- **Live updates**: each surface asks for its own state every 500 ms, so an advance shows everywhere within a second. There are no websockets, and gunicorn runs one process.
- **Contract**: routes are in `backend/config/urls.py`, and the response types the frontend expects are in `frontend/src/api.ts`. What each phase accepts and refuses is in its spec under `docs/specs/` and in its tests in `backend/pressday/`.
- **Privacy**: each surface's state (console, phone, shared screen) is built in `backend/pressday/views/projections.py`. The per-surface allow-lists that bound it are in the privacy tests: `test_no_state_endpoint_shows_another_persons_confidence_or_unshared_notes` in `backend/pressday/test_confidence.py`, `test_the_editions_replies_carry_no_more_than_their_allow_list` in `backend/pressday/test_editions.py`, and the after-print walk, `test_after_printing_no_surface_carries_more_than_its_allow_list` in `backend/pressday/test_closing.py`.
- **Views**: `backend/pressday/views/` is layered, and each layer imports only from those before it (`layers-import-one-way` in [the rubric](rubric.md)): `common.py`, `access.py`, the phase rules in `backend/pressday/views/phases/`, `projections.py`, then the handlers in `actions.py` and `lifecycle.py`, which `__init__.py` gathers for `backend/config/urls.py`.
- **Data**: `PressDay`, `Contributor` and `EditionItem` are the permanent record. `Session`, `Seat` and everything under them (notes, board, ballots, questions, replies) are the live session, deleted in one cascade when the edition prints (`lifetime-shapes-the-schema` in [the rubric](rubric.md)).
- **Look**: `frontend/src/tokens.css` holds the colour tokens for both themes, which follow the device's setting; fonts are bundled from `@fontsource-variable` packages.

## Request flow

1. The console and the phone call `/api/csrf/` when they load, which sets the `csrftoken` cookie. The shared screen only reads, so it doesn't.
2. Signing in rotates the token, so `frontend/src/api.ts` reads the cookie on every request rather than once.

## Configuration

Deployment values come from environment variables. `backend/config/settings.py` reads every one of them; `.env.example` shows the common ones. With `DJANGO_DEBUG` unset the app refuses to start without `DJANGO_SECRET_KEY`, answers only the hosts in `DJANGO_ALLOWED_HOSTS`, and turns on secure cookies, HSTS and the HTTPS redirect. `DJANGO_SSL_REDIRECT=0` turns the redirect off, as the local deploy does over plain HTTP.

## Public address

`make tunnel ENV=…` gives the app a random `https://…trycloudflare.com` address through `cloudflared`, so phones can join. Django trusts Cloudflare's `X-Forwarded-Proto` (`SECURE_PROXY_SSL_HEADER`) because the app is published only on the laptop's `127.0.0.1`; that lets the phone's `https://` origin pass the CSRF check. The console reads the current address from `DJANGO_TUNNEL_METRICS_URL`.

**The laptop-only rule:** on a `trycloudflare.com` host, `LaptopOnlyMiddleware` in `backend/config/tunnel.py` answers `404` for the console, sign-in, sign-out, owner sign-up (`/api/owners/`), every `/api/press-days/…` endpoint and the owner's pages (`/`, `/how-it-works/`, `/story/`, `/sign-in/`, `/account/`, `/home/`, `/pre-mortems/…`, `/api/pre-mortems/…`), so the facilitator and owners work on the deploy's own address. It names what is blocked, not what is allowed: a new facilitator endpoint outside `/api/press-days/` must be added to `LAPTOP_ONLY_PATHS` or `LAPTOP_ONLY_PREFIXES`.

## Deployment

On the host, with Podman: `make deploy-staging`, `make promote` and `make rollback`, described in the [README](../README.md#commands).
