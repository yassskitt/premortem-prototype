"""Django settings.

Secrets and deployment-specific values come from the environment, never from
this file. See ../.env.example for the full list.
"""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if not DEBUG:
        # Fail closed: a production process must never fall back to a known key.
        raise ImproperlyConfigured("DJANGO_SECRET_KEY is required when DJANGO_DEBUG is not 1")
    SECRET_KEY = "insecure-local-development-key-do-not-deploy"  # noqa: S105

ALLOWED_HOSTS = [h for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "").split(",") if h]
if DEBUG and not ALLOWED_HOSTS:
    ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver"]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.staticfiles",
    "accounts",
    "pressday",
    "premortems",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.tunnel.LaptopOnlyMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "pressday.demo_panels.DemoPanelMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        # Each deployed environment keeps its database in its own volume.
        "NAME": os.environ.get("DJANGO_DB_PATH") or BASE_DIR / "db.sqlite3",
    }
}

# Facilitator accounts are made with `createsuperuser`, which checks passwords against these.
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
TIME_ZONE = "UTC"
STATIC_URL = "static/"

# The built frontend (index.html at "/", its assets under "/assets/"), served by the same
# process as the API so the browser stays same-origin. Unset in development, where Vite serves it.
FRONTEND_DIR = os.environ.get("DJANGO_FRONTEND_DIR", "")
if FRONTEND_DIR:
    WHITENOISE_ROOT = FRONTEND_DIR
    WHITENOISE_INDEX_FILE = True

# Cloudflare's tunnel ends HTTPS and sets X-Forwarded-Proto to the protocol the visitor used,
# replacing any value the visitor sent. The app is published only on the host's 127.0.0.1, so
# every request that carries the header came through Cloudflare.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# cloudflared's metrics endpoint, where the app reads the tunnel's public address. Unset, the
# console shows no public address.
TUNNEL_METRICS_URL = os.environ.get("DJANGO_TUNNEL_METRICS_URL", "")

# Off the record: how long the room writes. Staging runs a short time so it can be tested by hand.
_writing_seconds = os.environ.get("DJANGO_WRITING_SECONDS") or "300"
if not _writing_seconds.isdecimal() or not 10 <= int(_writing_seconds) <= 3600:
    raise ImproperlyConfigured("DJANGO_WRITING_SECONDS must be a whole number from 10 to 3600")
WRITING_SECONDS = int(_writing_seconds)

if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = os.environ.get("DJANGO_SSL_REDIRECT", "1") == "1"
    SECURE_HSTS_SECONDS = 31536000
