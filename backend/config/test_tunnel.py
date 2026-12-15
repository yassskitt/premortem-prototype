"""Tests for running behind the Cloudflare quick tunnel: which hosts are accepted, HTTPS ending at
Cloudflare, the console kept to the laptop, and the public address read from cloudflared."""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

import pytest
from django.contrib.auth import get_user_model
from django.test import Client

from config import tunnel
from premortems.views import INVITE_GONE
from pressday.models import PressDay, Session

pytestmark = pytest.mark.django_db

TUNNEL_HOST = "abc-def.trycloudflare.com"
PASSWORD = "correct horse battery"
VALID = {"decision_name": "Launch in April", "edition_date": "2027-04-01", "story": "We ship."}


@pytest.fixture(autouse=True)
def hosts(settings):
    settings.ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver", ".trycloudflare.com"]


@pytest.fixture
def console() -> Client:
    get_user_model().objects.create_user("editor", password=PASSWORD)
    client = Client()
    client.login(username="editor", password=PASSWORD)
    return client


@pytest.fixture
def press_day(console) -> dict:
    return console.post("/api/press-days/", VALID, content_type="application/json").json()


def through(client: Client, method: str, path: str, host: str = TUNNEL_HOST, **extra):
    """A request as cloudflared delivers it: the visitor's Host, and HTTPS forwarded."""
    return getattr(client, method)(
        path,
        data="{}" if method == "post" else None,
        content_type="application/json",
        HTTP_HOST=host,
        HTTP_X_FORWARDED_PROTO="https",
        **extra,
    )


# Hosts


def test_any_trycloudflare_host_is_accepted_and_others_refused():
    assert Client().get("/healthz", HTTP_HOST=TUNNEL_HOST).status_code == 200
    assert Client().get("/healthz", HTTP_HOST="other.trycloudflare.com").status_code == 200
    assert Client().get("/healthz", HTTP_HOST="trycloudflare.com.evil.test").status_code == 400
    assert Client().get("/healthz", HTTP_HOST="example.com").status_code == 400


# HTTPS ends at Cloudflare


def strict_client() -> tuple[Client, str]:
    client = Client(enforce_csrf_checks=True)
    through(client, "get", "/api/csrf/")
    return client, client.cookies["csrftoken"].value


def join_through_tunnel(press_day: dict, **headers):
    client, token = strict_client()
    payload = json.dumps(
        {"code": press_day["join_code"], "name": "Ana", "email": "ana@example.com"}
    )
    return client.post(
        "/api/join/",
        data=payload,
        content_type="application/json",
        HTTP_HOST=TUNNEL_HOST,
        HTTP_X_FORWARDED_PROTO="https",
        HTTP_X_CSRFTOKEN=token,
        **headers,
    )


def test_a_forwarded_https_request_counts_as_secure():
    request = Client().get("/healthz", HTTP_HOST=TUNNEL_HOST, HTTP_X_FORWARDED_PROTO="https")
    assert request.wsgi_request.is_secure()
    assert not Client().get("/healthz").wsgi_request.is_secure()


def test_a_join_from_the_phones_https_origin_passes_the_csrf_check(press_day):
    response = join_through_tunnel(press_day, HTTP_ORIGIN=f"https://{TUNNEL_HOST}")
    assert response.status_code == 201


def test_over_https_a_join_without_origin_or_referer_is_refused(press_day):
    assert join_through_tunnel(press_day).status_code == 403


def test_over_https_a_join_from_another_origin_is_refused(press_day):
    response = join_through_tunnel(press_day, HTTP_ORIGIN="https://other.trycloudflare.com")
    assert response.status_code == 403


# Laptop-only console


def laptop_only_requests(press_day: dict) -> list[tuple[str, str]]:
    base = f"/api/press-days/{press_day['id']}"
    return [
        ("get", "/"),
        ("get", "/console/"),
        ("get", "/how-it-works/"),
        ("get", "/how-it-works/steps/"),
        ("get", "/story/"),
        ("get", "/sign-in/"),
        ("get", "/account/"),
        ("get", "/home/"),
        ("get", "/pre-mortems/3/"),
        ("get", "/pre-mortems/3/crew/"),
        ("get", f"/press-days/{press_day['id']}/"),
        ("post", "/api/auth/sign-in/"),
        ("get", "/api/auth/sign-in/"),
        ("post", "/api/auth/sign-out/"),
        ("get", "/api/press-days/"),
        ("post", "/api/press-days/"),
        ("get", f"{base}/"),
        ("post", f"{base}/advance/"),
        ("post", f"{base}/contributors/1/remove/"),
        ("post", f"{base}/contributors/1/acknowledge/"),
        ("post", f"{base}/contributors/1/rejoin-code/"),
    ]


@pytest.mark.parametrize(
    "host", [TUNNEL_HOST, "ABC.TryCloudflare.com", "abc.trycloudflare.com:443"]
)
def test_the_console_and_facilitator_endpoints_are_not_found_through_the_tunnel(
    frontend, console, press_day, host
):
    # Signed in, and without a CSRF token, so only the block can explain a 404.
    for client in (console, Client(enforce_csrf_checks=True)):
        for method, path in laptop_only_requests(press_day):
            response = through(client, method, path, host=host)
            assert response.status_code == 404, (method, path)
    assert Session.objects.get().phase == "02"
    assert PressDay.objects.count() == 1


def test_the_same_requests_reach_the_app_on_the_laptop(frontend, console, press_day):
    for method, path in laptop_only_requests(press_day):
        assert console.generic(method.upper(), path, "{}").status_code != 404, (method, path)
    assert Client().get("/").status_code == 200
    assert Client().get(f"/press-days/{press_day['id']}/").status_code == 200


@pytest.mark.parametrize("path", ["/api/pre-mortems/", "/api/pre-mortems/3/"])
def test_owner_endpoints_are_not_found_through_the_tunnel(path):
    assert tunnel.laptop_only(path)
    assert through(Client(), "post", path).status_code == 404
    assert tunnel.laptop_only("/api/pre-mortemsx/") is False


INVITE_PATHS = [
    "/invites/abc/",
    "/api/invites/abc/",
    "/api/invites/abc/accept/",
    "/api/invites/abc/decline/",
    "/facilitating/3/practice/",
    "/api/facilitating/3/",
    "/api/facilitating/3/confirm/",
    "/api/pre-mortems/3/schedule/",
]


@pytest.mark.parametrize("path", INVITE_PATHS)
def test_invite_and_facilitator_paths_are_not_found_through_the_tunnel(path):
    assert tunnel.laptop_only(path)
    for method in ("get", "post"):
        assert through(Client(), method, path).status_code == 404


def test_the_invite_and_facilitator_pages_load_on_the_laptop(frontend):
    assert Client().get("/invites/abc/").status_code == 200
    assert Client().get("/facilitating/3/practice/").status_code == 200
    assert Client().get("/api/invites/abc/").json() == {"error": INVITE_GONE}


def test_owner_sign_up_is_not_found_through_the_tunnel():
    # A sign-up the laptop would accept, so only the block can explain a 404.
    payload = {
        "name": "Dana",
        "email": "dana@example.com",
        "password": PASSWORD,
        "story": {
            "name": "Pricing",
            "decision": "Move to usage pricing",
            "success": "Churn flat",
            "commitment_date": "2999-01-15",
            "edition_date": "2999-04-01",
            "status": "approved",
            "committed_reason": "",
        },
    }
    response = Client().post(
        "/api/owners/",
        data=payload,
        content_type="application/json",
        HTTP_HOST=TUNNEL_HOST,
        HTTP_X_FORWARDED_PROTO="https",
    )
    assert response.status_code == 404
    assert not get_user_model().objects.exists()
    assert (
        Client().post("/api/owners/", data=payload, content_type="application/json").status_code
        == 201
    )


def test_sign_in_on_the_laptop_still_needs_its_csrf_token():
    response = Client(enforce_csrf_checks=True).post(
        "/api/auth/sign-in/", data="{}", content_type="application/json"
    )
    assert response.status_code == 403


def test_contributors_and_the_screen_work_through_the_tunnel(frontend, press_day):
    assert join_through_tunnel(press_day, HTTP_ORIGIN=f"https://{TUNNEL_HOST}").status_code == 201
    assert through(Client(), "get", f"/api{press_day['screen_url']}").status_code == 200
    assert through(Client(), "get", "/api/auth/me/").json() == {
        "username": None,
        "name": None,
        "facilitator": False,
    }
    for page in ("/join/", press_day["screen_url"], "/assets/app.js", "/healthz", "/api/csrf/"):
        assert through(Client(), "get", page).status_code == 200, page


def test_a_phone_through_the_tunnel_reads_its_place(press_day):
    phone, token = strict_client()
    payload = json.dumps(
        {"code": press_day["join_code"], "name": "Ana", "email": "ana@example.com"}
    )
    phone.post(
        "/api/join/",
        data=payload,
        content_type="application/json",
        HTTP_HOST=TUNNEL_HOST,
        HTTP_X_FORWARDED_PROTO="https",
        HTTP_ORIGIN=f"https://{TUNNEL_HOST}",
        HTTP_X_CSRFTOKEN=token,
    )
    assert through(phone, "get", "/api/phone/").json()["name"] == "Ana"


# Public address


class Metrics(BaseHTTPRequestHandler):
    """cloudflared's metrics endpoint, answering /quicktunnel with `hostname`."""

    hostname = "abc-def.trycloudflare.com"
    delay = 0.0

    def do_GET(self):  # noqa: N802
        time.sleep(self.delay)
        body = json.dumps({"hostname": self.hostname}).encode()
        status = 200 if self.path == "/quicktunnel" else 404
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


@pytest.fixture
def metrics(settings):
    handler = type("StubMetrics", (Metrics,), {})
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    settings.TUNNEL_METRICS_URL = f"http://127.0.0.1:{server.server_port}"
    yield handler
    server.shutdown()
    server.server_close()


def public_url(console: Client, press_day: dict) -> str | None:
    return console.get(f"/api/press-days/{press_day['id']}/").json()["public_url"]


@pytest.fixture
def forget_address(monkeypatch):
    """Clear the cache, which creating the press day has filled; call just before asking."""
    return lambda: monkeypatch.setattr(tunnel, "_cached", None)


def test_the_console_shows_the_tunnels_address(metrics, forget_address, console, press_day):
    forget_address()
    assert public_url(console, press_day) == "https://abc-def.trycloudflare.com"


def test_no_address_when_no_tunnel_answers(settings, forget_address, console, press_day):
    settings.TUNNEL_METRICS_URL = "http://127.0.0.1:9"
    forget_address()
    assert public_url(console, press_day) is None


def test_no_address_when_no_metrics_url_is_set(settings, forget_address, console, press_day):
    settings.TUNNEL_METRICS_URL = ""
    forget_address()
    assert public_url(console, press_day) is None


def test_no_address_when_the_tunnel_takes_over_a_second(
    metrics, forget_address, console, press_day
):
    metrics.delay = 1.5
    forget_address()
    started = time.monotonic()
    assert public_url(console, press_day) is None
    assert time.monotonic() - started < 1.4


def test_the_address_is_cached_for_five_seconds(
    metrics, forget_address, monkeypatch, console, press_day
):
    clock = [1000.0]
    monkeypatch.setattr(tunnel, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    forget_address()
    assert public_url(console, press_day) == "https://abc-def.trycloudflare.com"

    metrics.hostname = "restarted.trycloudflare.com"
    clock[0] += 4.9
    assert public_url(console, press_day) == "https://abc-def.trycloudflare.com"
    clock[0] += 0.2
    assert public_url(console, press_day) == "https://restarted.trycloudflare.com"
