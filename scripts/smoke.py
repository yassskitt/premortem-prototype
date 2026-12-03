#!/usr/bin/env python3
"""Smoke-test a running deployment of the app.

Usage: scripts/smoke.py <base-url> [--read-only]

Exits 0 when every step passes. Otherwise prints the step that failed and exits 1.
--read-only skips the steps that write, so production data never gets test tasks.

Standard library only: this runs on the host, outside the project's virtualenv.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from http.cookies import SimpleCookie


class SmokeFailure(Exception):
    def __init__(self, step: str, detail: str) -> None:
        super().__init__(f"{step}: {detail}")
        self.step = step


def _request(
    base: str, path: str, step: str, *, method: str = "GET", body=None, headers=None
) -> tuple[int, dict, bytes]:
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


def check_index(base: str) -> None:
    _, headers, raw = _request(base, "/", "index")
    if "text/html" not in headers.get("Content-Type", "") or b'<div id="root">' not in raw:
        raise SmokeFailure("index", "/ did not return the app's HTML")


def list_titles(base: str) -> list[str]:
    _, _, raw = _request(base, "/api/tasks/", "list")
    data = _json(raw, "list")
    if not isinstance(data, dict) or not isinstance(data.get("tasks"), list):
        raise SmokeFailure("list", "expected {'tasks': [...]}")
    return [task.get("title") for task in data["tasks"]]


def create_and_read_back(base: str) -> None:
    # The CSRF cookie is Secure, and Python's cookie jar won't send a Secure cookie over plain
    # HTTP, so the token is read from Set-Cookie and echoed by hand, as the browser would.
    _, headers, _ = _request(base, "/api/csrf/", "csrf")
    cookie = SimpleCookie(headers.get("Set-Cookie", ""))
    if "csrftoken" not in cookie:
        raise SmokeFailure("csrf", "no csrftoken cookie was set")
    token = cookie["csrftoken"].value

    title = f"smoke test {int(time.time())}"
    _request(
        base,
        "/api/tasks/",
        "create",
        method="POST",
        body={"title": title},
        headers={"Cookie": f"csrftoken={token}", "X-CSRFToken": token},
    )
    if title not in list_titles(base):
        raise SmokeFailure("read back", f"created task {title!r} is not in the list")


def run(base: str, read_only: bool) -> None:
    if not base.startswith(("http://", "https://")):
        raise SmokeFailure("url", f"{base!r} is not an http(s) URL")
    check_health(base)
    check_index(base)
    list_titles(base)
    if not read_only:
        create_and_read_back(base)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("base_url")
    parser.add_argument("--read-only", action="store_true", help="skip steps that write data")
    args = parser.parse_args(argv)
    try:
        run(args.base_url, args.read_only)
    except SmokeFailure as failure:
        print(f"smoke test failed at {failure}", file=sys.stderr)
        return 1
    print(f"smoke test passed ({'read-only' if args.read_only else 'full'}): {args.base_url}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
