# Architecture

Small on purpose, so the workflow around it is easy to read.

## Shape

- **Backend**: Django 5.2 serving a JSON API. SQLite for the demo. Django's `auth` and `sessions` apps hold facilitator accounts and sign-ins; there is no admin, sign-up page or email. Accounts are made with `make facilitator`, which runs `createsuperuser`.
- **Frontend**: React 19 + TypeScript built with Vite. In development, Vite proxies `/api` to Django so the browser sees one origin.
- **Contract**: `GET /api/csrf/` sets the CSRF cookie. `GET /api/auth/me/` returns `{"username": ...}`, `null` when signed out. `POST /api/auth/sign-in/` takes `{"username", "password"}` and returns `401` for wrong details, the same for every cause. `POST /api/auth/sign-out/` ends the session. `GET/POST /api/tasks/` lists and creates. `PATCH /api/tasks/<id>/` toggles `done`. `GET /healthz` reports liveness.
- **Look**: `frontend/src/tokens.css` holds the colour tokens for both themes, which follow the device's setting; fonts are bundled from `@fontsource-variable` packages.

## Request flow

1. The app loads and calls `/api/csrf/`, which sets the `csrftoken` cookie.
2. Every request sends the cookie value back as `X-CSRFToken`.
3. Django's CSRF middleware rejects any write without a matching token. Signing in rotates the token, which is why the app reads the cookie on every request rather than once.
4. Views validate input and return `400 {"error": "..."}` on bad input, so malformed data never reaches the model.

## Configuration

All deployment values come from environment variables (`.env.example` lists them). With `DJANGO_DEBUG` unset the app refuses to start without `DJANGO_SECRET_KEY`, enables secure cookies, HTTPS redirect and HSTS, and requires `DJANGO_ALLOWED_HOSTS`.

## Deployment

Not included. The demo stops at a green `make check` and a production frontend build, because a deploy target would add credentials the agent workflow is designed not to have. When you add one, keep deploy credentials out of the agent job and in a separate, human-triggered workflow.
