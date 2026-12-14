import json
from datetime import date
from unittest import mock

import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import Client

from .models import PreMortem
from .views import ALREADY_SIGNED_IN, EMAIL_TAKEN

pytestmark = pytest.mark.django_db

TODAY = date(2026, 12, 1)
PASSWORD = "correct horse battery"
STORY = {
    "name": "Usage-based pricing launch",
    "decision": "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
    "success": "Usage-based pricing live, with churn at or below today's levels.",
    "commitment_date": "2027-01-15",
    "edition_date": "2027-04-01",
    "status": "approved",
    "committed_reason": "",
}
VALID = {"name": "Dana Ortiz", "email": "dana@example.com", "password": PASSWORD, "story": STORY}


@pytest.fixture(autouse=True)
def today():
    with mock.patch("django.utils.timezone.localdate", return_value=TODAY) as patched:
        yield patched


def sign_up(client: Client, payload: object):
    return client.post("/api/owners/", data=json.dumps(payload), content_type="application/json")


def me(client: Client) -> dict:
    return client.get("/api/auth/me/").json()


def with_story(**change) -> dict:
    return {**VALID, "story": {**STORY, **change}}


def nothing_created() -> bool:
    return not get_user_model().objects.exists() and not PreMortem.objects.exists()


def test_creates_the_account_and_the_story_and_signs_in():
    client = Client()
    response = sign_up(client, {**VALID, "name": "  Dana Ortiz ", "email": " Dana@Example.com "})
    assert response.status_code == 201
    body = response.json()
    pre_mortem = PreMortem.objects.get()
    user = get_user_model().objects.get()
    assert (user.username, user.first_name, user.email) == (
        "dana@example.com",
        "Dana Ortiz",
        "dana@example.com",
    )
    assert user.check_password(PASSWORD)
    assert pre_mortem.owner == user
    assert body == {
        "username": "dana@example.com",
        "name": "Dana Ortiz",
        "pre_mortem": {
            "id": pre_mortem.pk,
            **STORY,
            "pledged_at": None,
            "created_at": pre_mortem.created_at.isoformat(),
        },
    }
    assert me(client) == {"username": "dana@example.com", "name": "Dana Ortiz"}


def test_story_text_is_saved_trimmed_and_a_committed_reason_kept():
    story = {
        "name": " Pricing ",
        "decision": " Roll out pricing ",
        "success": " Churn flat ",
        "status": "committed",
        "committed_reason": "  Testing the rollout ",
    }
    response = sign_up(Client(), with_story(**story))
    assert response.status_code == 201
    saved = response.json()["pre_mortem"]
    assert {k: saved[k] for k in story} == {
        "name": "Pricing",
        "decision": "Roll out pricing",
        "success": "Churn flat",
        "status": "committed",
        "committed_reason": "Testing the rollout",
    }


def test_me_names_nobody_for_an_account_without_a_name():
    get_user_model().objects.create_user("editor", password=PASSWORD)
    client = Client()
    client.login(username="editor", password=PASSWORD)
    assert me(client) == {"username": "editor", "name": None}


INVALID = [
    ([], "body must be a JSON object"),
    ({**VALID, "name": "   "}, "name must be 1-150 characters"),
    ({**VALID, "name": "n" * 151}, "name must be 1-150 characters"),
    ({**VALID, "name": 5}, "name must be 1-150 characters"),
    ({**VALID, "email": "not an email"}, "email must be an email address"),
    ({**VALID, "email": "a" * 139 + "@example.com"}, "email must be an email address"),
    ({**VALID, "email": None}, "email must be an email address"),
    ({**VALID, "password": ""}, "password must be 1-1024 characters"),
    ({**VALID, "password": "p" * 1025}, "password must be 1-1024 characters"),
    ({**VALID, "password": 12345678}, "password must be 1-1024 characters"),
    ({**VALID, "password": "short"}, "This password is too short."),
    ({**VALID, "password": "password"}, "This password is too common."),
    ({**VALID, "story": "a story"}, "story must be a JSON object"),
    ({k: v for k, v in VALID.items() if k != "story"}, "story must be a JSON object"),
    (with_story(name=None), "story.name must be 1-40 characters"),
    (with_story(name="  "), "story.name must be 1-40 characters"),
    (with_story(name="n" * 41), "story.name must be 1-40 characters"),
    (with_story(decision=7), "story.decision must be 1-300 characters"),
    (with_story(decision="d" * 301), "story.decision must be 1-300 characters"),
    (with_story(success=""), "story.success must be 1-500 characters"),
    (with_story(success="s" * 501), "story.success must be 1-500 characters"),
    (with_story(commitment_date="15/01/2027"), "story.commitment_date must be a date"),
    (with_story(commitment_date="2027-02-30"), "story.commitment_date must be a date"),
    (with_story(commitment_date="20270115"), "story.commitment_date must be a date"),
    (with_story(edition_date=20270401), "story.edition_date must be a date"),
    (with_story(status="shipped"), "story.status must be one of"),
    (with_story(status=None), "story.status must be one of"),
    (with_story(committed_reason=None), "story.committed_reason must be text"),
    (with_story(committed_reason="r" * 501), "story.committed_reason must be text"),
    (with_story(commitment_date="2026-12-01"), "The commitment date must be after today."),
    (
        with_story(commitment_date="2027-04-01"),
        "The edition date must be after the commitment date.",
    ),
    (
        with_story(edition_date="2027-01-14"),
        "The edition date must be after the commitment date.",
    ),
    (
        with_story(status="committed", committed_reason=" ok "),
        "A committed decision needs a reason of at least 3 characters.",
    ),
]


@pytest.mark.parametrize(("payload", "error"), INVALID, ids=[e for _, e in INVALID])
def test_invalid_input_is_refused_and_creates_nothing(payload, error):
    response = sign_up(Client(), payload)
    assert response.status_code == 400
    assert response.json()["error"].startswith(error)
    assert nothing_created()


def test_the_commitment_date_is_judged_against_the_servers_today(today):
    today.return_value = date(2027, 1, 15)
    response = sign_up(Client(), VALID)
    assert response.json() == {"error": "The commitment date must be after today."}
    today.return_value = date(2027, 1, 14)
    assert sign_up(Client(), VALID).status_code == 201


@pytest.mark.parametrize("existing", ["dana@example.com", "Dana@Example.COM"])
def test_a_taken_email_is_refused_whatever_its_case(existing):
    get_user_model().objects.create_user(existing, password=PASSWORD)
    response = sign_up(Client(), {**VALID, "email": "DANA@example.com"})
    assert response.status_code == 400
    assert response.json() == {"error": EMAIL_TAKEN}
    assert get_user_model().objects.count() == 1
    assert not PreMortem.objects.exists()


def test_losing_a_race_for_the_email_gets_the_same_answer():
    with mock.patch(
        "django.contrib.auth.models.UserManager.create_user", side_effect=IntegrityError
    ):
        response = sign_up(Client(), VALID)
    assert response.status_code == 400
    assert response.json() == {"error": EMAIL_TAKEN}


def test_already_signed_in_is_refused():
    client = Client()
    assert sign_up(client, VALID).status_code == 201
    response = sign_up(client, {**VALID, "email": "other@example.com"})
    assert response.status_code == 400
    assert response.json() == {"error": ALREADY_SIGNED_IN}
    assert get_user_model().objects.count() == 1


def test_a_failure_after_the_user_is_created_rolls_both_back():
    client = Client(raise_request_exception=False)
    with mock.patch.object(PreMortem.objects, "create", side_effect=RuntimeError("disk full")):
        response = sign_up(client, VALID)
    assert response.status_code == 500
    assert nothing_created()
    assert me(client)["username"] is None


def test_without_a_csrf_token_nothing_is_created():
    response = sign_up(Client(enforce_csrf_checks=True), VALID)
    assert response.status_code == 403
    assert nothing_created()


def test_with_a_csrf_token_the_account_is_created():
    client = Client(enforce_csrf_checks=True)
    client.get("/api/csrf/")
    token = client.cookies["csrftoken"].value
    response = client.post(
        "/api/owners/",
        data=json.dumps(VALID),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert response.status_code == 201
