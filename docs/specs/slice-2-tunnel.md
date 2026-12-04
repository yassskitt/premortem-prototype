# Spec: slice 2, the tunnel

**Summary.** `make tunnel ENV=staging|production` puts the app on a public `https://…trycloudflare.com` address through a Cloudflare quick tunnel, so contributors join on their own phones over Wi-Fi or mobile data. The console stays on the laptop at `http://localhost`: through the tunnel, sign-in and every facilitator endpoint are refused, so nobody on the internet can try the facilitator's password. The console shows the current public address and the shared screen shows it as a QR code with the join code. If the tunnel restarts, its address changes: the console shows the new one, the facilitator reopens the screen there, and each person scans the new QR and asks to rejoin under their name, which the facilitator confirms; they come back in the same phase with everything they had entered.

**Goal.** A facilitator on the laptop runs a press day that contributors join from their own phones, and the room can get back in if the tunnel restarts.

## Acceptance criteria

- [ ] **Tunnel.** `make tunnel ENV=staging|production` starts `cloudflared tunnel --no-autoupdate --url http://localhost:8000 --metrics 127.0.0.1:<port>` in a container named `<prefix>-<env>-tunnel`, from the `cloudflare/cloudflared` image pinned by digest, sharing the app container's network (`--network container:<prefix>-<env>`), so nothing is installed on the host and the app stays published only on the host's `127.0.0.1`. It reads the address by running Python in the app container (`podman exec <prefix>-<env> python -c …`) against the metrics endpoint, since the host can't reach it and the cloudflared image has no shell tools; it waits up to 30 seconds, prints the address, and runs the public smoke test (below) against it. `make tunnel-stop ENV=…` removes the tunnel container. Starting a tunnel while one runs for that environment replaces it.
- [ ] **Deploys and the tunnel.** Deploy, promote and rollback remove that environment's tunnel container before replacing the app container, because Podman won't remove a container whose network another one shares, and say so ("tunnel stopped; run make tunnel ENV=… again").
- [ ] **Hosts.** `DJANGO_ALLOWED_HOSTS` in `scripts/deploy.sh` gains `.trycloudflare.com`, so any quick-tunnel address is accepted without knowing it in advance. cloudflared keeps the visitor's `Host` header, so Django sees the trycloudflare host. Any other host still gets `400`.
- [ ] **HTTPS ends at Cloudflare.** `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`. Cloudflare sets `X-Forwarded-Proto` to the protocol the visitor used and overwrites any value the visitor sent, so a request that reached Cloudflare over HTTPS counts as secure and Django's CSRF origin check accepts the phone's `https://` origin with no `CSRF_TRUSTED_ORIGINS`. Requests to `localhost` carry no such header and behave as today.
- [ ] **Laptop-only console.** A middleware placed right after `SecurityMiddleware`, before WhiteNoise and the CSRF check, returns `404` for any request whose host ends in `.trycloudflare.com` to `/`, `/press-days/…`, `/api/auth/sign-in/`, `/api/auth/sign-out/` or `/api/press-days/…`. The join, phone and screen endpoints and pages (`/api/join/`, `/api/phone/…`, `/api/screen/<token>/`, `/join/`, `/screen/<token>/`), `/api/csrf/` and `/api/auth/me/` work through the tunnel.
- [ ] **Public address.** The app reads the tunnel's address from cloudflared's metrics endpoint (`GET /quicktunnel` returns `{"hostname": "<host>"}`, no scheme) at `DJANGO_TUNNEL_METRICS_URL`, which deploy sets to `http://127.0.0.1:<port>`; the containers share a network, so it's reachable from the app. The console's state carries `public_url` (`https://<hostname>`, or `null` when nothing answers within 1 second), cached for 5 seconds. The console shows it with the screen link and the phone link on that address, or "No tunnel: run make tunnel ENV=…".
- [ ] **QR.** In phase 02 the shared screen shows a QR code for `<its own origin>/join/?code=<code>` beside the join code, rendered in the browser by a QR library added to the frontend, with no request to another host. Opened at `localhost`, the screen shows the code but no QR and says "Open this screen from the console's public link".
- [ ] **Lost connection.** A phone or screen whose state requests have failed for 5 seconds shows "Lost connection. Scan the new code on the shared screen." and keeps polling; it clears when a request succeeds.
- [ ] **Rejoin by name.** This replaces slice 1's edge case that a phone which lost its session can't reclaim its name. Joining from another browser with a name an active contributor already has returns `202` instead of `400` (the same browser still gets its place back, as slice 1 built it), and the phone shows "Waiting for the facilitator to confirm it's you". The console shows a Hold, "\<name\> asks to rejoin", with Confirm and Refuse. Confirm makes that browser the contributor, with their phase and everything they had entered, and any other browser holding that contributor loses it (its phone shows the join form). Refuse, or no answer within 10 minutes, shows the join form again with "The facilitator didn't confirm this name". A second request for the same name replaces the first. A browser that was removed from the press day is still refused, as in slice 1, before any rejoin request.
- [ ] **Smoke test through the tunnel.** `scripts/smoke.py <url> --public` checks `/healthz`, that `/join/` returns the app's HTML, that sign-in returns `404`, and that `POST /api/join/` with `Origin` and `Referer` set to the URL's origin and a well-formed code no press day has returns `404`. Over HTTPS that `404` (not `403`) proves the forwarded-protocol and CSRF origin path, and it writes nothing.

## What a stranger with the address can do

| They have | They can |
| --- | --- |
| The address alone | See `/join/` and the health check. Guess join codes: 32⁶ (about a billion) codes, so a guess has no realistic chance. |
| The address and a join code | Join under a new name until the press day reaches 10. The console lists every name, and the facilitator removes anyone unexpected. Ask to rejoin under an existing name, which only the facilitator can confirm. |
| The screen link | Read what the shared screen shows: the story, the join code in 02, and from later slices the pieces shared on the record and room totals. The link works as an invitation, so the facilitator doesn't post it beyond the room. |

They can't sign in, read the console or reach any facilitator endpoint. The facilitator's remove, and confirm on rejoin, are the only gates on joining; for a demo with no real data that's accepted. Join-code throttling, which slice 1 left to this slice, isn't needed for that reason, and sign-in isn't reachable to throttle.

## Edge cases

- `cloudflared` can't reach Cloudflare (no internet): `make tunnel` fails after 30 seconds and says so; the laptop-only setup still works.
- The facilitator confirms a rejoin for someone who wasn't that person: the real one asks again and the facilitator confirms them, which takes the contributor back.
- A rejoin request for a removed contributor's name: they're not active, so the name is free and the join succeeds as a new contributor.
- Quick tunnels allow at most 200 requests in flight, then return `429`; a room of six plus a screen polling twice a second stays far below.

## Out of scope

- **A named tunnel on a domain**: the plan keeps the quick tunnel for the demo.
- **Join and sign-in throttling**: see above.
- **A real tunnel in `make verify-deploy`**: it needs internet access and Cloudflare, which would make the scenarios flaky. The tunnel itself is proven by hand on the host.

## Ledger and docs

The stage line becomes "Deployed to local Podman environments on 127.0.0.1, reachable from the internet through a Cloudflare quick tunnel while one runs". New Deferred item: "Cloudflare reads press-day traffic at its edge; trigger: real data". The plan's slice 2 items close here, join-code throttling included. README's deploy section adds `make tunnel` and says the console stays on `localhost` in Chrome or Firefox; phones use the tunnel, where Safari works because it's HTTPS. `docs/architecture.md` adds the public address and the laptop-only rule.

## Test plan

- **Backend (pytest):** with `ALLOWED_HOSTS` overridden to include `.trycloudflare.com`, a trycloudflare host is allowed and others refused; with `X-Forwarded-Proto: https` and a matching `https://` `Origin`, a join passes the CSRF check, and with that header but no `Origin` or `Referer` it's `403`; every blocked path `404`s on a trycloudflare host, including `/` and a sign-in without a CSRF token, and works on `localhost`; `public_url` from a stubbed metrics server, `null` when it's down; rejoin: `202`, confirm moves the contributor and drops the old browser, refuse, expiry, replacement, a removed browser refused; `smoke.py --public` against `live_server`, which is plain HTTP, so it checks the steps and the `Origin` it sends, while the HTTPS path is proven through the tunnel.
- **Frontend (Vitest):** QR shown on a public origin and not on `localhost`; the lost-connection message after 5 seconds of failures and gone after a success; the rejoin waiting and refused states; console Confirm and Refuse.
- **Host (`make verify-deploy`):** a new scenario starts a stand-in container with `--network container:<prefix>-staging` and checks that a deploy removes it and prints the message; `cleanup()` removes tunnel containers first.
- **By hand, on the host:** `make deploy-staging`, `make tunnel ENV=staging` and its smoke test; two real phones, one on Wi-Fi and one on mobile data, one an iPhone in Safari, join by QR; a write sending `X-Forwarded-Proto: https` over plain `http://` through the tunnel, to confirm Cloudflare overwrites it; `make tunnel ENV=staging` again mid-session, then every phone rejoins at the new address in the same phase; phones at 360 px with 44 px touch targets.

## Deviations

- (none yet)
