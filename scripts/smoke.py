#!/usr/bin/env python3
"""Smoke-test a running deployment of the app.

Usage: scripts/smoke.py <base-url> [--read-only] [--public]

Exits 0 when every step passes. Otherwise prints the step that failed and exits 1.
--read-only skips the step that posts, so production only ever gets GET requests. That step
signs in as an unknown user and expects a refusal, so it writes nothing either way.
--public tests the app through its tunnel: the phone's page loads and sign-in is not found. Its
post is a join with a code no press day can have, so it writes nothing either.

Standard library only: this runs on the host, outside the project's virtualenv.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import json
import secrets
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.cookies import SimpleCookie

# "0" isn't in the join-code alphabet, so no press day has this code.
NO_SUCH_JOIN_CODE = "000000"


class SmokeFailure(Exception):
    def __init__(self, step: str, detail: str) -> None:
        super().__init__(f"{step}: {detail}")
        self.step = step


def _request(
    base: str,
    path: str,
    step: str,
    *,
    method: str = "GET",
    body=None,
    headers=None,
    expect: int | None = None,
) -> tuple[int, dict, bytes]:
    """Make one request. An error status fails the step unless it is the `expect`ed one."""
    # The scheme is checked in run(), so only http(s) URLs reach urlopen.
    request = urllib.request.Request(  # noqa: S310
        base.rstrip("/") + path,
        method=method,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json", **(headers or {})},
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310
            return response.status, dict(response.headers.items()), response.read()
    except urllib.error.HTTPError as error:
        if error.code == expect:
            return error.code, dict(error.headers.items()), error.read()
        raise SmokeFailure(step, f"{method} {path} returned {error.code}") from error
    except (urllib.error.URLError, OSError) as error:
        raise SmokeFailure(step, f"{method} {path} failed: {error}") from error


def _json(raw: bytes, step: str) -> object:
    try:
        return json.loads(raw)
    except ValueError as error:
        raise SmokeFailure(step, "response is not JSON") from error


def check_health(base: str) -> None:
    _, _, raw = _request(base, "/healthz", "health")
    if _json(raw, "health") != {"status": "ok"}:
        raise SmokeFailure("health", f"unexpected body {raw[:200]!r}")


def check_page(base: str, path: str, step: str) -> None:
    _, headers, raw = _request(base, path, step)
    if "text/html" not in headers.get("Content-Type", "") or b'<div id="root">' not in raw:
        raise SmokeFailure(step, f"{path} did not return the app's HTML")


def check_me(base: str) -> None:
    _, _, raw = _request(base, "/api/auth/me/", "me")
    data = _json(raw, "me")
    if not isinstance(data, dict) or "username" not in data:
        raise SmokeFailure("me", "expected {'username': ...}")


def _csrf_headers(base: str) -> dict:
    """The CSRF cookie and the header echoing it, as the app sends them on a write."""
    # The CSRF cookie is Secure, and Python's cookie jar won't send a Secure cookie over plain
    # HTTP, so the token is read from Set-Cookie and echoed by hand, as the browser would.
    _, headers, _ = _request(base, "/api/csrf/", "csrf")
    cookie = SimpleCookie(headers.get("Set-Cookie", ""))
    if "csrftoken" not in cookie:
        raise SmokeFailure("csrf", "no csrftoken cookie was set")
    token = cookie["csrftoken"].value
    return {"Cookie": f"csrftoken={token}", "X-CSRFToken": token}


def check_unknown_user_is_refused(base: str) -> None:
    """A CSRF-protected write through the real cookie path, the database and the auth check."""
    stranger = {"username": f"smoke-{secrets.token_hex(8)}", "password": secrets.token_hex(16)}
    status, _, _ = _request(
        base,
        "/api/auth/sign-in/",
        "sign-in",
        method="POST",
        body=stranger,
        headers=_csrf_headers(base),
        expect=401,
    )
    if status != 401:
        raise SmokeFailure("sign-in", f"an unknown user got {status}, not 401")


def _expect_not_found(base: str, path: str, step: str, method: str = "GET", **request) -> None:
    status, _, _ = _request(base, path, step, method=method, expect=404, **request)
    if status != 404:
        raise SmokeFailure(step, f"{method} {path} returned {status}, not 404")


def check_sign_in_is_not_found(base: str) -> None:
    """Through the tunnel the console is laptop-only. Without that block this is a 405."""
    _expect_not_found(base, "/api/auth/sign-in/", "sign-in")


def check_join_passes_csrf(base: str) -> None:
    """Over HTTPS, a 404 (not a 403) shows the forwarded protocol and the CSRF origin check work."""
    parts = urllib.parse.urlsplit(base)
    origin = f"{parts.scheme}://{parts.netloc}"
    _expect_not_found(
        base,
        "/api/join/",
        "join",
        method="POST",
        # A valid name and email, since the view checks them before it looks the code up.
        body={"code": NO_SUCH_JOIN_CODE, "name": "Smoke test", "email": "smoke-test@example.com"},
        headers={**_csrf_headers(base), "Origin": origin, "Referer": f"{origin}/join/"},
    )


def run(base: str, read_only: bool, public: bool = False) -> None:
    if not base.startswith(("http://", "https://")):
        raise SmokeFailure("url", f"{base!r} is not an http(s) URL")
    check_health(base)
    if public:
        check_page(base, "/join/", "join page")
        check_sign_in_is_not_found(base)
        if not read_only:
            check_join_passes_csrf(base)
        return
    check_page(base, "/", "index")
    check_me(base)
    if not read_only:
        check_unknown_user_is_refused(base)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("base_url")
    parser.add_argument("--read-only", action="store_true", help="skip steps that write data")
    parser.add_argument("--public", action="store_true", help="test through the tunnel")
    args = parser.parse_args(argv)
    try:
        run(args.base_url, args.read_only, args.public)
    except SmokeFailure as failure:
        print(f"smoke test failed at {failure}", file=sys.stderr)
        return 1
    mode = ("public, " if args.public else "") + ("read-only" if args.read_only else "full")
    print(f"smoke test passed ({mode}): {args.base_url}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
