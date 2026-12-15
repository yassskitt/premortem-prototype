import json
from datetime import UTC, date, datetime, timedelta
from unittest import mock

import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import Client

from accounts.test_api import sign_in

from .models import PreMortem
from .views import AGREE_TO_BOTH, ALREADY_SIGNED_IN, EMAIL_TAKEN, pre_mortem_json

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
NO_PROGRESS = {"room": None, "roles": None, "invite": None, "schedule": None}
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
            "progress": NO_PROGRESS,
        },
    }
    assert me(client) == {
        "username": "dana@example.com",
        "name": "Dana Ortiz",
        "facilitator": False,
    }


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
    assert me(client) == {"username": "editor", "name": None, "facilitator": False}


ACCOUNT = {k: v for k, v in VALID.items() if k != "story"}


def story_body(**change) -> dict:
    return {"story": {**STORY, **change}}


# What sign-up alone refuses: the account's own fields.
INVALID_ACCOUNT = [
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
]

# What sign-up, create and update all refuse: the body and the story in it.
INVALID_STORY = [
    ([], "body must be a JSON object"),
    ({"story": "a story"}, "story must be a JSON object"),
    ({}, "story must be a JSON object"),
    (story_body(name=None), "story.name must be 1-40 characters"),
    (story_body(name="  "), "story.name must be 1-40 characters"),
    (story_body(name="n" * 41), "story.name must be 1-40 characters"),
    (story_body(decision=7), "story.decision must be 1-300 characters"),
    (story_body(decision="d" * 301), "story.decision must be 1-300 characters"),
    (story_body(success=""), "story.success must be 1-500 characters"),
    (story_body(success="s" * 501), "story.success must be 1-500 characters"),
    (story_body(commitment_date="15/01/2027"), "story.commitment_date must be a date"),
    (story_body(commitment_date="2027-02-30"), "story.commitment_date must be a date"),
    (story_body(commitment_date="20270115"), "story.commitment_date must be a date"),
    (story_body(edition_date=20270401), "story.edition_date must be a date"),
    (story_body(status="shipped"), "story.status must be one of"),
    (story_body(status=None), "story.status must be one of"),
    (story_body(committed_reason=None), "story.committed_reason must be text"),
    (story_body(committed_reason="r" * 501), "story.committed_reason must be text"),
    (story_body(commitment_date="2026-12-01"), "The commitment date must be after today."),
    (
        story_body(commitment_date="2027-04-01"),
        "The edition date must be after the commitment date.",
    ),
    (
        story_body(edition_date="2027-01-14"),
        "The edition date must be after the commitment date.",
    ),
    (
        story_body(status="committed", committed_reason=" ok "),
        "A committed decision needs a reason of at least 3 characters.",
    ),
]


def with_account(body: object) -> object:
    return {**ACCOUNT, **body} if isinstance(body, dict) else body


@pytest.mark.parametrize(
    ("payload", "error"),
    INVALID_ACCOUNT + [(with_account(b), e) for b, e in INVALID_STORY],
    ids=[e for _, e in INVALID_ACCOUNT + INVALID_STORY],
)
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


AGREE = {"go_last": True, "no_rebuttal": True}
AGREED_AT = datetime(2026, 12, 1, 9, 30, tzinfo=UTC)
LATER = datetime(2026, 12, 2, 10, 0, tzinfo=UTC)


@pytest.fixture
def owner() -> Client:
    client = Client()
    assert sign_up(client, VALID).status_code == 201
    return client


@pytest.fixture
def pre_mortem(owner) -> PreMortem:
    return PreMortem.objects.get()


def other_owners_pre_mortem() -> PreMortem:
    """Another account's, created first so its id never matches the signed-in owner's by chance."""
    other = get_user_model().objects.create_user("lee@example.com", password=PASSWORD)
    return PreMortem.objects.create(
        owner=other, **{**STORY, "commitment_date": TODAY, "edition_date": TODAY}
    )


def pledge(client: Client, pk: int, payload: object = AGREE, **extra):
    body = payload if isinstance(payload, str) else json.dumps(payload)
    return client.post(
        f"/api/pre-mortems/{pk}/pledge/", data=body, content_type="application/json", **extra
    )


def test_reads_the_owners_own_pre_mortem(owner, pre_mortem):
    response = owner.get(f"/api/pre-mortems/{pre_mortem.pk}/")
    assert response.status_code == 200
    assert response.json() == {"pre_mortem": pre_mortem_json(pre_mortem)}
    assert response.json()["pre_mortem"]["name"] == STORY["name"]


def test_another_accounts_or_a_missing_pre_mortem_is_not_found():
    theirs = other_owners_pre_mortem()
    client = Client()
    assert sign_up(client, VALID).status_code == 201
    mine = PreMortem.objects.get(owner__username="dana@example.com")
    assert theirs.pk != mine.pk
    for pk in (theirs.pk, mine.pk + 100):
        response = client.get(f"/api/pre-mortems/{pk}/")
        assert response.status_code == 404
        assert response.json() == {"error": "not found"}


def test_reading_signed_out_asks_to_sign_in(pre_mortem):
    response = Client().get(f"/api/pre-mortems/{pre_mortem.pk}/")
    assert response.status_code == 401
    assert response.json() == {"error": "sign in first"}


def test_agreeing_records_the_time_once(owner, pre_mortem):
    with mock.patch("django.utils.timezone.now", return_value=AGREED_AT):
        first = pledge(owner, pre_mortem.pk)
    assert first.status_code == 200
    assert first.json()["pre_mortem"]["pledged_at"] == AGREED_AT.isoformat()
    with mock.patch("django.utils.timezone.now", return_value=LATER):
        second = pledge(owner, pre_mortem.pk)
    assert second.status_code == 200
    assert second.json()["pre_mortem"]["pledged_at"] == AGREED_AT.isoformat()
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at == AGREED_AT
    assert second.json() == {"pre_mortem": pre_mortem_json(pre_mortem)}


@pytest.mark.parametrize(
    "payload",
    [
        "not json",
        "[true, true]",
        {},
        {"go_last": True},
        {"no_rebuttal": True},
        {"go_last": True, "no_rebuttal": False},
        {"go_last": "yes", "no_rebuttal": True},
        {"go_last": True, "no_rebuttal": 1},
    ],
)
def test_anything_but_both_promises_is_refused(owner, pre_mortem, payload):
    response = pledge(owner, pre_mortem.pk, payload)
    assert response.status_code == 400
    assert response.json() == {"error": AGREE_TO_BOTH}
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at is None


def test_agreeing_signed_out_asks_to_sign_in(pre_mortem):
    response = pledge(Client(), pre_mortem.pk)
    assert response.status_code == 401
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at is None


def test_agreeing_for_another_accounts_pre_mortem_is_not_found_and_changes_nothing():
    theirs = other_owners_pre_mortem()
    client = Client()
    assert sign_up(client, VALID).status_code == 201
    response = pledge(client, theirs.pk)
    assert response.status_code == 404
    assert response.json() == {"error": "not found"}
    theirs.refresh_from_db()
    assert theirs.pledged_at is None


def test_agreeing_without_a_csrf_token_is_refused(pre_mortem):
    client = Client(enforce_csrf_checks=True)
    client.force_login(pre_mortem.owner)
    assert pledge(client, pre_mortem.pk).status_code == 403
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at is None


def test_agreeing_with_a_csrf_token_is_recorded(pre_mortem):
    client = Client(enforce_csrf_checks=True)
    client.force_login(pre_mortem.owner)
    client.get("/api/csrf/")
    response = pledge(client, pre_mortem.pk, HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)
    assert response.status_code == 200
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at is not None


def test_agreeing_is_not_found_through_the_tunnel(settings, owner, pre_mortem):
    settings.ALLOWED_HOSTS = ["testserver", ".trycloudflare.com"]
    response = pledge(
        owner, pre_mortem.pk, HTTP_HOST="abc.trycloudflare.com", HTTP_X_FORWARDED_PROTO="https"
    )
    assert response.status_code == 404
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at is None


def test_listing_signed_out_asks_to_sign_in():
    response = Client().get("/api/pre-mortems/")
    assert response.status_code == 401
    assert response.json() == {"error": "sign in first"}


def test_listing_refuses_other_methods(owner):
    assert owner.delete("/api/pre-mortems/").status_code == 405
    assert owner.patch("/api/pre-mortems/").status_code == 405


def test_lists_only_the_accounts_own_newest_first(owner):
    other_owners_pre_mortem()
    first = PreMortem.objects.get(owner__username="dana@example.com")
    same_instant = PreMortem.objects.create(
        owner=first.owner, **{**STORY, "commitment_date": TODAY, "edition_date": TODAY}
    )
    newest = PreMortem.objects.create(
        owner=first.owner, **{**STORY, "commitment_date": TODAY, "edition_date": TODAY}
    )
    PreMortem.objects.filter(pk=same_instant.pk).update(created_at=first.created_at)
    PreMortem.objects.filter(pk=newest.pk).update(created_at=first.created_at + timedelta(hours=1))
    response = owner.get("/api/pre-mortems/")
    assert response.status_code == 200
    ids = [p["id"] for p in response.json()["pre_mortems"]]
    assert ids == [newest.pk, same_instant.pk, first.pk]


def test_listed_pre_mortems_have_the_same_keys_as_sign_ups():
    client = Client()
    signed_up = sign_up(client, VALID).json()["pre_mortem"]
    assert client.get("/api/pre-mortems/").json() == {"pre_mortems": [signed_up]}


def test_an_owner_signs_in_with_their_email_lowercased_and_trimmed():
    assert sign_up(Client(), {**VALID, "email": " Dana@Example.com "}).status_code == 201
    raw = {"username": " Dana@Example.com ", "password": PASSWORD}
    assert sign_in(Client(), raw).status_code == 401
    client = Client()
    as_the_page_sends = {**raw, "username": raw["username"].strip().lower()}
    assert sign_in(client, as_the_page_sends).status_code == 200
    assert me(client)["username"] == "dana@example.com"


EDITED = {
    **STORY,
    "name": "Pricing, take two",
    "status": "committed",
    "committed_reason": "Board signed off",
}


def create(client: Client, payload: object, **extra):
    body = payload if isinstance(payload, str) else json.dumps(payload)
    return client.post("/api/pre-mortems/", data=body, content_type="application/json", **extra)


def update(client: Client, pk: int, payload: object, **extra):
    body = payload if isinstance(payload, str) else json.dumps(payload)
    return client.put(
        f"/api/pre-mortems/{pk}/", data=body, content_type="application/json", **extra
    )


def stored(pre_mortem: PreMortem) -> dict:
    return pre_mortem_json(PreMortem.objects.get(pk=pre_mortem.pk))


def test_a_signed_in_owner_creates_another_pre_mortem(owner, pre_mortem):
    response = create(owner, {"story": {**STORY, "name": " Second one "}})
    assert response.status_code == 201
    created = PreMortem.objects.exclude(pk=pre_mortem.pk).get()
    assert created.owner == pre_mortem.owner
    assert created.name == "Second one"
    assert response.json() == {"pre_mortem": pre_mortem_json(created)}
    assert created.pledged_at is None


@pytest.mark.parametrize(("payload", "error"), INVALID_STORY, ids=[e for _, e in INVALID_STORY])
def test_creating_with_an_invalid_story_is_refused_and_creates_nothing(
    owner, pre_mortem, payload, error
):
    response = create(owner, payload)
    assert response.status_code == 400
    assert response.json()["error"].startswith(error)
    assert list(PreMortem.objects.all()) == [pre_mortem]


def test_creating_signed_out_asks_to_sign_in():
    response = create(Client(), {"story": STORY})
    assert response.status_code == 401
    assert response.json() == {"error": "sign in first"}
    assert not PreMortem.objects.exists()


def test_creating_without_a_csrf_token_is_refused_and_with_one_is_made(pre_mortem):
    client = Client(enforce_csrf_checks=True)
    client.force_login(pre_mortem.owner)
    assert create(client, {"story": STORY}).status_code == 403
    assert PreMortem.objects.count() == 1
    client.get("/api/csrf/")
    token = client.cookies["csrftoken"].value
    assert create(client, {"story": STORY}, HTTP_X_CSRFTOKEN=token).status_code == 201
    assert PreMortem.objects.count() == 2


def test_updating_replaces_the_story_and_keeps_when_it_was_pledged_and_made(owner, pre_mortem):
    PreMortem.objects.filter(pk=pre_mortem.pk).update(pledged_at=AGREED_AT)
    before = stored(pre_mortem)
    response = update(owner, pre_mortem.pk, {"story": {**EDITED, "name": " Pricing, take two "}})
    assert response.status_code == 200
    after = stored(pre_mortem)
    assert response.json() == {"pre_mortem": after}
    assert after == {**before, **EDITED}
    assert after["pledged_at"] == AGREED_AT.isoformat()
    assert after["created_at"] == before["created_at"]


@pytest.mark.parametrize(("payload", "error"), INVALID_STORY, ids=[e for _, e in INVALID_STORY])
def test_updating_with_an_invalid_story_is_refused_and_changes_nothing(
    owner, pre_mortem, payload, error
):
    before = stored(pre_mortem)
    response = update(owner, pre_mortem.pk, payload)
    assert response.status_code == 400
    assert response.json()["error"].startswith(error)
    assert stored(pre_mortem) == before


def test_updating_signed_out_asks_to_sign_in(pre_mortem):
    before = stored(pre_mortem)
    response = update(Client(), pre_mortem.pk, {"story": EDITED})
    assert response.status_code == 401
    assert stored(pre_mortem) == before


def test_updating_another_accounts_pre_mortem_is_not_found_and_changes_nothing():
    theirs = other_owners_pre_mortem()
    before = stored(theirs)
    client = Client()
    assert sign_up(client, VALID).status_code == 201
    response = update(client, theirs.pk, {"story": EDITED})
    assert response.status_code == 404
    assert response.json() == {"error": "not found"}
    assert stored(theirs) == before


def test_updating_without_a_csrf_token_is_refused_and_with_one_is_saved(pre_mortem):
    before = stored(pre_mortem)
    client = Client(enforce_csrf_checks=True)
    client.force_login(pre_mortem.owner)
    assert update(client, pre_mortem.pk, {"story": EDITED}).status_code == 403
    assert stored(pre_mortem) == before
    client.get("/api/csrf/")
    token = client.cookies["csrftoken"].value
    response = update(client, pre_mortem.pk, {"story": EDITED}, HTTP_X_CSRFTOKEN=token)
    assert response.status_code == 200
    assert stored(pre_mortem)["name"] == EDITED["name"]


def test_every_reply_with_a_pre_mortem_carries_progress_all_null(owner, pre_mortem):
    replies = [
        owner.get(f"/api/pre-mortems/{pre_mortem.pk}/").json()["pre_mortem"],
        pledge(owner, pre_mortem.pk).json()["pre_mortem"],
        create(owner, {"story": STORY}).json()["pre_mortem"],
        update(owner, pre_mortem.pk, {"story": EDITED}).json()["pre_mortem"],
        *owner.get("/api/pre-mortems/").json()["pre_mortems"],
    ]
    assert [reply["progress"] for reply in replies] == [NO_PROGRESS] * 6
