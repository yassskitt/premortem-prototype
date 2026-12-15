"""Tests for what the deployed image relies on: settings from the environment, the frontend
served by Django, and scripts/smoke.py run against a real server."""

import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.http import JsonResponse
from django.test import Client
from django.urls import path
from pytest_django.live_server_helper import LiveServer

from accounts import views as accounts_views
from config import tunnel
from config.urls import urlpatterns as app_urlpatterns
from pressday.models import Contributor

BACKEND_DIR = Path(__file__).resolve().parent.parent
SMOKE_PATH = BACKEND_DIR.parent / "scripts" / "smoke.py"

_spec = importlib.util.spec_from_file_location("smoke", SMOKE_PATH)
smoke = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(smoke)

# A urlconf whose /healthz reports a broken app, for the smoke test's failure path.
urlpatterns = [
    path("healthz", lambda _request: JsonResponse({"status": "down"})),
    *[p for p in app_urlpatterns if str(p.pattern) != "healthz"],
]


_PRINT_SETTINGS = (
    "import json; from django.conf import settings; "
    "print(json.dumps({'db': str(settings.DATABASES['default']['NAME']), "
    "'root': getattr(settings, 'WHITENOISE_ROOT', None), "
    "'index': getattr(settings, 'WHITENOISE_INDEX_FILE', False), "
    "'writing': settings.WRITING_SECONDS}))"
)


def _load_settings(**env: str) -> subprocess.CompletedProcess:
    """Import the settings module in a fresh interpreter with the given environment."""
    return subprocess.run(  # noqa: S603
        [sys.executable, "-c", _PRINT_SETTINGS],
        cwd=BACKEND_DIR,
        env={**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings", "DJANGO_DEBUG": "1", **env},
        capture_output=True,
        text=True,
        check=False,
    )


def _settings_from_env(**env: str) -> dict:
    result = _load_settings(**env)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_db_path_and_frontend_dir_come_from_the_environment(tmp_path):
    loaded = _settings_from_env(
        DJANGO_DB_PATH=str(tmp_path / "data.sqlite3"), DJANGO_FRONTEND_DIR=str(tmp_path)
    )
    assert loaded == {
        "db": str(tmp_path / "data.sqlite3"),
        "root": str(tmp_path),
        "index": True,
        "writing": 300,
    }


def test_defaults_keep_the_development_database_and_serve_no_frontend():
    loaded = _settings_from_env(DJANGO_DB_PATH="", DJANGO_FRONTEND_DIR="")
    assert loaded == {
        "db": str(BACKEND_DIR / "db.sqlite3"),
        "root": None,
        "index": False,
        "writing": 300,
    }


@pytest.mark.parametrize(("value", "seconds"), [("", 300), ("60", 60), ("10", 10), ("3600", 3600)])
def test_writing_time_comes_from_the_environment(value, seconds):
    assert _settings_from_env(DJANGO_WRITING_SECONDS=value)["writing"] == seconds


@pytest.mark.parametrize("value", ["abc", "0", "-5", "9", "3601", "60.5", " 60"])
def test_a_bad_writing_time_stops_startup(value):
    result = _load_settings(DJANGO_WRITING_SECONDS=value)
    assert result.returncode != 0
    assert "ImproperlyConfigured: DJANGO_WRITING_SECONDS" in result.stderr


def test_frontend_is_served_beside_the_api(frontend, db):
    client = Client()  # Created after the settings change, so whitenoise sees the new root.

    index = client.get("/")
    assert index.status_code == 200
    assert b'<div id="root">' in b"".join(index.streaming_content)
    assert client.get("/assets/app.js").status_code == 200
    assert client.get("/healthz").json() == {"status": "ok"}
    assert client.get("/api/auth/me/").json() == {
        "username": None,
        "name": None,
        "facilitator": False,
    }


@pytest.mark.parametrize(
    "page",
    [
        "/join/",
        "/screen/any-token/",
        "/press-days/7/",
        "/console/",
        "/how-it-works/",
        "/how-it-works/steps/",
        "/story/",
        "/sign-in/",
        "/account/",
        "/home/",
        "/pre-mortems/",
        "/pre-mortems/3/",
        "/pre-mortems/3/crew/",
    ],
)
def test_pages_the_app_routes_itself_serve_its_html(frontend, page):
    response = Client().get(page)
    assert response.status_code == 200
    assert response["Content-Type"] == "text/html"
    assert b'<div id="root">' in b"".join(response.streaming_content)


def test_app_pages_are_not_found_when_vite_serves_the_frontend(settings):
    settings.WHITENOISE_ROOT = None
    assert Client().get("/join/").status_code == 404


@pytest.fixture
def server(frontend, settings, transactional_db):
    # Production cookie settings, which `make check` (DJANGO_DEBUG=1) otherwise never turns on.
    settings.CSRF_COOKIE_SECURE = True
    settings.SESSION_COOKIE_SECURE = True
    live = LiveServer("localhost")  # Started after the settings change, unlike `live_server`.
    yield live.url
    live.stop()


@pytest.mark.parametrize("mode", [[], ["--read-only"]], ids=["full", "read-only"])
def test_smoke_passes_and_writes_nothing(server, mode):
    assert smoke.main([server, *mode]) == 0
    assert Session.objects.count() == 0
    assert get_user_model().objects.count() == 0


def test_smoke_fails_when_an_unknown_user_can_sign_in(server, monkeypatch, capsys):
    anyone = get_user_model().objects.create_user("anyone", password="any password at all")
    monkeypatch.setattr(accounts_views, "authenticate", lambda *args, **kwargs: anyone)
    assert smoke.main([server]) == 1
    assert "sign-in" in capsys.readouterr().err


def test_smoke_fails_and_names_the_step_when_health_is_broken(server, settings, capsys):
    settings.ROOT_URLCONF = __name__
    assert smoke.main([server, "--read-only"]) == 1
    assert "health" in capsys.readouterr().err


@pytest.fixture
def through_tunnel(monkeypatch):
    """Treat the live server's localhost as a tunnel host, as abc.trycloudflare.com would be."""
    monkeypatch.setattr(tunnel, "TUNNEL_DOMAIN", "localhost")


@pytest.mark.parametrize("mode", [[], ["--read-only"]], ids=["full", "read-only"])
def test_public_smoke_passes_through_the_tunnel_and_writes_nothing(server, through_tunnel, mode):
    assert smoke.main([server, "--public", *mode]) == 0
    assert Session.objects.count() == 0
    assert Contributor.objects.count() == 0


def test_public_smoke_fails_when_sign_in_is_reachable(server, capsys):
    # Without the tunnel host, sign-in answers GET with 405, as it would without the block.
    assert smoke.main([server, "--public", "--read-only"]) == 1
    assert "sign-in" in capsys.readouterr().err


def test_public_smoke_posts_a_join_with_its_csrf_token_and_origin(
    server, through_tunnel, monkeypatch
):
    sent = []
    real_urlopen = smoke.urllib.request.urlopen

    def recording_urlopen(request, **kwargs):
        sent.append(request)
        return real_urlopen(request, **kwargs)

    monkeypatch.setattr(smoke.urllib.request, "urlopen", recording_urlopen)
    assert smoke.main([server, "--public"]) == 0

    posts = [r for r in sent if r.get_method() == "POST"]
    assert [r.full_url for r in posts] == [f"{server}/api/join/"]
    post = posts[0]
    assert json.loads(post.data) == {
        "code": "000000",
        "name": "Smoke test",
        "email": "smoke-test@example.com",
    }
    assert post.get_header("Origin") == server
    assert post.get_header("Referer") == f"{server}/join/"
    token = post.get_header("X-csrftoken")
    assert token
    assert post.get_header("Cookie") == f"csrftoken={token}"
    assert "/api/auth/sign-in/" in [r.full_url.removeprefix(server) for r in sent]


def test_public_smoke_fails_when_the_join_is_refused_its_csrf_check(
    server, through_tunnel, monkeypatch, capsys
):
    monkeypatch.setattr(smoke, "_csrf_headers", lambda _base: {})
    assert smoke.main([server, "--public"]) == 1
    assert "join" in capsys.readouterr().err


def test_public_smoke_fails_when_the_join_page_is_not_the_app(
    server, through_tunnel, settings, capsys
):
    settings.WHITENOISE_ROOT = None  # /join/ is then a 404
    assert smoke.main([server, "--public", "--read-only"]) == 1
    assert "join page" in capsys.readouterr().err
