"""The Cloudflare quick tunnel: what it may reach, and the public address it gives the app.

Through the tunnel, the console, sign-in, sign-out, owner sign-up, every /api/press-days/ endpoint
and the owner's pages (the pitch at /, how it works, the story, sign-in, account, home and every
/pre-mortems/ page and /api/pre-mortems/ endpoint) and the facilitator's invite and pages (every
/invites/, /api/invites/, /facilitating/ and /api/facilitating/ path) answer 404, so nobody on the
internet can try the facilitator's password, and owners and invited facilitators use the deploy's
own address. Every other path answers, so a new
facilitator or owner endpoint outside those prefixes must be added to LAPTOP_ONLY_PATHS or
LAPTOP_ONLY_PREFIXES.
"""

import json
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.http.request import split_domain_port
from django.utils.http import is_same_domain

# Matched the way ALLOWED_HOSTS matches ".trycloudflare.com": the domain and any subdomain.
TUNNEL_DOMAIN = ".trycloudflare.com"
LAPTOP_ONLY_PATHS = {
    "/",
    "/console/",
    "/demo/",
    "/how-it-works/",
    "/how-it-works/steps/",
    "/story/",
    "/sign-in/",
    "/account/",
    "/home/",
    "/api/auth/sign-in/",
    "/api/auth/sign-out/",
    "/api/owners/",
}
LAPTOP_ONLY_PREFIXES = (
    "/press-days/",
    "/api/press-days/",
    "/pre-mortems/",
    "/api/pre-mortems/",
    "/invites/",
    "/api/invites/",
    "/facilitating/",
    "/api/facilitating/",
    "/api/demo/",
)

METRICS_TIMEOUT_SECONDS = 1
PUBLIC_URL_CACHE_SECONDS = 5


def through_tunnel(request: HttpRequest) -> bool:
    domain, _port = split_domain_port(request.get_host())
    return is_same_domain(domain, TUNNEL_DOMAIN)


def laptop_only(path: str) -> bool:
    return path in LAPTOP_ONLY_PATHS or path.startswith(LAPTOP_ONLY_PREFIXES)


class LaptopOnlyMiddleware:
    """Answers 404 through the tunnel for the console, the owner's pages and everything only a
    facilitator uses.

    Placed before WhiteNoise, which would serve the app's page at "/", and before the CSRF
    check, so a sign-in through the tunnel is not found rather than refused for its token.
    """

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if laptop_only(request.path_info) and through_tunnel(request):
            return JsonResponse({"error": "not found"}, status=404)
        return self.get_response(request)


_cache_lock = threading.Lock()
_cached: tuple[float, str | None] | None = None


def _read_public_url() -> str | None:
    metrics = settings.TUNNEL_METRICS_URL
    if not metrics:
        return None
    try:
        # The URL comes from the deploy's environment, not from a request.
        with urllib.request.urlopen(  # noqa: S310
            metrics.rstrip("/") + "/quicktunnel", timeout=METRICS_TIMEOUT_SECONDS
        ) as response:
            hostname = json.load(response).get("hostname")
    except (OSError, ValueError):  # nothing listening, or it stopped mid-answer
        return None
    return f"https://{hostname}" if isinstance(hostname, str) and hostname else None


def public_url() -> str | None:
    """The tunnel's https:// address, or None when no tunnel answers. Cached for 5 seconds."""
    global _cached
    with _cache_lock:
        now = time.monotonic()
        if _cached is None or now - _cached[0] >= PUBLIC_URL_CACHE_SECONDS:
            _cached = (now, _read_public_url())
        return _cached[1]
