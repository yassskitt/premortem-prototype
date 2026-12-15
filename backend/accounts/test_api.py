import json

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.test import Client

from . import views

pytestmark = pytest.mark.django_db

PASSWORD = "correct horse battery"
WRONG = {"error": "Username or password is wrong."}


@pytest.fixture
def facilitator():
    return get_user_model().objects.create_user("editor", password=PASSWORD)


def sign_in(client: Client, payload: object, **extra):
    return client.post(
        "/api/auth/sign-in/", data=json.dumps(payload), content_type="application/json", **extra
    )


def signed_in_as(client: Client) -> str | None:
    return client.get("/api/auth/me/").json()["username"]


def test_signs_in_and_reports_who_is_signed_in(facilitator):
    client = Client()
    response = sign_in(client, {"username": "editor", "password": PASSWORD})
    assert response.status_code == 200
    assert response.json() == {"username": "editor"}
    assert signed_in_as(client) == "editor"


def test_nobody_is_signed_in_at_first():
    response = Client().get("/api/auth/me/")
    assert response.status_code == 200
    assert response.json() == {"username": None, "name": None, "facilitator": False}


def _deactivate(user):
    user.is_active = False
    user.save()


@pytest.mark.parametrize(
    ("username", "password", "prepare"),
    [
        ("editor", "not the password", None),
        ("nobody", PASSWORD, None),
        ("editor", PASSWORD, _deactivate),
        ("EDITOR", PASSWORD, None),
    ],
    ids=["wrong password", "unknown user", "inactive user", "username in another case"],
)
def test_wrong_details_all_get_the_same_401(facilitator, username, password, prepare):
    if prepare:
        prepare(facilitator)
    client = Client()
    response = sign_in(client, {"username": username, "password": password})
    assert response.status_code == 401
    assert response.json() == WRONG
    assert signed_in_as(client) is None


@pytest.mark.parametrize(
    "payload",
    [
        [],
        "editor",
        {},
        {"password": PASSWORD},
        {"username": "", "password": PASSWORD},
        {"username": 5, "password": PASSWORD},
        {"username": "e" * 151, "password": PASSWORD},
        {"username": "editor"},
        {"username": "editor", "password": ""},
        {"username": "editor", "password": ["x"]},
        {"username": "editor", "password": "p" * 1025},
    ],
)
def test_bad_input_is_refused_before_credentials_are_checked(monkeypatch, facilitator, payload):
    checked = []
    monkeypatch.setattr(views, "authenticate", lambda *args, **kwargs: checked.append(kwargs))
    response = sign_in(Client(), payload)
    assert response.status_code == 400
    assert "error" in response.json()
    assert checked == []


@pytest.mark.parametrize(
    "body",
    [b"{nope", b'{"username": "\xff"}', b"[" * 100_000],
    ids=["not JSON", "not UTF-8", "nested too deep"],
)
def test_malformed_json_is_refused(body):
    response = Client().post("/api/auth/sign-in/", data=body, content_type="application/json")
    assert response.status_code == 400


@pytest.mark.parametrize(
    ("username", "password"),
    [("e" * 150, PASSWORD), ("e", PASSWORD), ("editor", "p"), ("editor", "p" * 1024)],
    ids=["longest username", "shortest username", "shortest password", "longest password"],
)
def test_lengths_at_the_limits_are_checked(monkeypatch, username, password):
    checked = []
    monkeypatch.setattr(views, "authenticate", lambda *args, **kwargs: checked.append(kwargs))
    response = sign_in(Client(), {"username": username, "password": password})
    assert response.status_code == 401
    assert checked == [{"username": username, "password": password}]


def test_username_is_matched_the_way_it_was_stored():
    get_user_model().objects.create_user("\ufb01ona", password=PASSWORD)  # stored as "fiona"
    response = sign_in(Client(), {"username": "\ufb01ona", "password": PASSWORD})
    assert response.status_code == 200
    assert response.json() == {"username": "fiona"}


def test_sign_out_ends_the_session(facilitator):
    client = Client()
    sign_in(client, {"username": "editor", "password": PASSWORD})
    response = client.post("/api/auth/sign-out/")
    assert response.status_code == 200
    assert response.json() == {"username": None}
    assert signed_in_as(client) is None


def test_sign_out_when_nobody_is_signed_in():
    response = Client().post("/api/auth/sign-out/")
    assert response.status_code == 200
    assert response.json() == {"username": None}


def test_signing_in_as_someone_else_replaces_the_session(facilitator):
    get_user_model().objects.create_user("subeditor", password=PASSWORD)
    client = Client()
    sign_in(client, {"username": "editor", "password": PASSWORD})
    sign_in(client, {"username": "subeditor", "password": PASSWORD})
    assert signed_in_as(client) == "subeditor"


@pytest.mark.parametrize("url", ["/api/auth/sign-in/", "/api/auth/sign-out/"])
def test_reading_a_write_endpoint_is_not_allowed(url):
    assert Client().get(url).status_code == 405


def test_sign_in_requires_a_csrf_token(facilitator):
    strict = Client(enforce_csrf_checks=True)
    refused = sign_in(strict, {"username": "editor", "password": PASSWORD})
    assert refused.status_code == 403
    assert signed_in_as(strict) is None

    strict.get("/api/csrf/")
    token = strict.cookies["csrftoken"].value
    accepted = sign_in(strict, {"username": "editor", "password": PASSWORD}, HTTP_X_CSRFTOKEN=token)
    assert accepted.status_code == 200
    assert signed_in_as(strict) == "editor"


def test_sign_out_requires_a_csrf_token_and_a_write_after_sign_in_passes(facilitator):
    strict = Client(enforce_csrf_checks=True)
    strict.get("/api/csrf/")
    before = strict.cookies["csrftoken"].value
    sign_in(strict, {"username": "editor", "password": PASSWORD}, HTTP_X_CSRFTOKEN=before)

    assert strict.post("/api/auth/sign-out/").status_code == 403
    assert signed_in_as(strict) == "editor"

    after = strict.cookies["csrftoken"].value
    assert after != before
    assert strict.post("/api/auth/sign-out/", HTTP_X_CSRFTOKEN=after).status_code == 200
    assert signed_in_as(strict) is None


@pytest.mark.parametrize("password", ["password1", "short"])
def test_weak_passwords_are_refused(password):
    with pytest.raises(ValidationError):
        validate_password(password)


@pytest.mark.parametrize(("host", "status"), [("localhost:5173", 200), ("localhost:8000", 403)])
def test_sign_in_through_the_dev_server_needs_its_host_kept(facilitator, host, status):
    # In development the browser is on Vite's localhost:5173, which forwards /api here. Django
    # trusts only an Origin that matches the Host it receives, so the proxy must not rewrite it.
    strict = Client(enforce_csrf_checks=True, HTTP_HOST=host)
    strict.get("/api/csrf/")
    response = sign_in(
        strict,
        {"username": "editor", "password": PASSWORD},
        HTTP_ORIGIN="http://localhost:5173",
        HTTP_X_CSRFTOKEN=strict.cookies["csrftoken"].value,
    )
    assert response.status_code == status


def facilitator_flag(client: Client) -> bool:
    return client.get("/api/auth/me/").json()["facilitator"]


def test_a_staff_account_is_a_facilitator():
    user = get_user_model().objects.create_user("staff", password=PASSWORD, is_staff=True)
    client = Client()
    client.force_login(user)
    assert facilitator_flag(client) is True


def test_an_account_becomes_a_facilitator_by_creating_a_press_day(facilitator):
    client = Client()
    client.force_login(facilitator)
    assert facilitator_flag(client) is False
    press_day = {"decision_name": "Launch in April", "edition_date": "2027-04-01", "story": "Go."}
    created = client.post(
        "/api/press-days/", data=json.dumps(press_day), content_type="application/json"
    )
    assert created.status_code == 201
    assert facilitator_flag(client) is True
    assert facilitator_flag(Client()) is False
