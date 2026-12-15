from datetime import UTC, datetime, timedelta
from unittest import mock

import pytest
from django.contrib.auth import get_user_model
from django.test import Client

from . import views
from .access import facilitating
from .invites import holds, is_invitee
from .models import FacilitatorInvite, PreMortem
from .test_api import PASSWORD, other_owners_pre_mortem
from .test_roles import roles
from .test_roles import save as save_roles
from .test_room import THREE, body, crowd
from .test_room import save as save_room
from .views import ALREADY_ACCEPTED, INVITE_GONE, INVITE_INVITEE, OTHER_ACCOUNT

pytestmark = pytest.mark.django_db

SAVED_AT = datetime(2026, 12, 2, 10, 0, tzinfo=UTC)
LATER = SAVED_AT + timedelta(days=15)


def url(token: str, action: str = "") -> str:
    return f"/api/invites/{token}/" + (f"{action}/" if action else "")


def accept(client: Client, token: str, **extra):
    return client.post(url(token, "accept"), content_type="application/json", **extra)


def decline(client: Client, token: str, **extra):
    return client.post(url(token, "decline"), content_type="application/json", **extra)


def account(username: str, name: str = "") -> Client:
    user = get_user_model().objects.create_user(username, password=PASSWORD, first_name=name)
    client = Client()
    client.force_login(user)
    return client


@pytest.fixture
def at():
    """Sets the clock the views read; starts at SAVED_AT."""
    with mock.patch("django.utils.timezone.now", return_value=SAVED_AT) as patched:
        yield patched


@pytest.fixture
def token(owner, pre_mortem, at) -> str:
    """Dana's room of three, Sam tagged skeptic, and Kitt invited to facilitate."""
    members = save_room(owner, pre_mortem.pk, body(THREE)).json()["members"]
    sam = next(m["id"] for m in members if m["name"].startswith("Sam"))
    assert save_roles(owner, pre_mortem.pk, roles(skeptic_id=sam)).status_code == 200
    return FacilitatorInvite.objects.get().token


@pytest.fixture
def kitt() -> Client:
    return account("kitt@example.com", "Kitt Morgan")


def stored() -> tuple:
    invite = FacilitatorInvite.objects.get()
    return invite.accepted_by_id, invite.accepted_at, invite.declined_at


# The read.


def public(state: str = "invited") -> dict:
    return {
        "name": "Usage-based pricing launch",
        "owner_first_name": "Dana",
        "sign_in": "kitt@example.com",
        "state": state,
        "expires_at": (SAVED_AT + timedelta(days=14)).isoformat(),
    }


def test_signed_out_and_other_accounts_see_only_what_the_link_shows(token):
    hidden = dict.fromkeys(INVITE_INVITEE)
    for client in (Client(), account("jo@example.com", "Jo Park")):
        response = client.get(url(token))
        assert response.status_code == 200
        assert response.json() == {**public(), **hidden}


def test_the_invitee_signed_in_sees_the_story_and_the_room(token, kitt, pre_mortem):
    assert kitt.get(url(token)).json() == {
        **public(),
        "pre_mortem_id": pre_mortem.pk,
        "facilitator_name": "Kitt Morgan",
        "decision": pre_mortem.decision,
        "success": pre_mortem.success,
        "commitment_date": "2027-01-15",
        "edition_date": "2027-04-01",
        "n": 4,
        "estimate_minutes": 47,
        "room": [m["name"] for m in THREE],
        "skeptic": "Sam Lee",
        "outsider": None,
        "pledged": False,
        "holds": [{"id": "R4", "reason": "No one outside knows billing"}],
    }


def test_the_invitee_is_matched_in_any_case_and_with_outer_spaces(owner, pre_mortem, at):
    save_room(owner, pre_mortem.pk, body(THREE))
    shouted = {"name": "Kitt Morgan", "sign_in": " KITT@Example.com "}
    save_roles(owner, pre_mortem.pk, roles(shouted))
    token = FacilitatorInvite.objects.get().token
    assert account("kitt@example.com").get(url(token)).json()["pre_mortem_id"] == pre_mortem.pk
    assert is_invitee("Kitt ", " kitt")
    assert not is_invitee("kitt2", "kitt")


def test_unknown_and_replaced_tokens_are_not_found(owner, pre_mortem, token):
    assert Client().get(url("nope")).json() == {"error": INVITE_GONE}
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    response = Client().get(url(token))
    assert (response.status_code, response.json()) == (404, {"error": INVITE_GONE})


def test_an_unanswered_invite_runs_out_and_an_answered_one_keeps_answering(token, kitt, at):
    at.return_value = SAVED_AT + timedelta(days=14)
    assert Client().get(url(token)).status_code == 200
    at.return_value = LATER
    assert Client().get(url(token)).status_code == 404
    at.return_value = SAVED_AT
    assert accept(kitt, token).status_code == 200
    at.return_value = LATER
    assert Client().get(url(token)).json()["state"] == "accepted"


def test_a_declined_invite_keeps_answering_after_it_would_have_run_out(token, at):
    decline(Client(), token)
    at.return_value = LATER
    assert Client().get(url(token)).json()["state"] == "declined"


def test_holds_list_each_kept_hold_with_its_reason():
    assert holds("Board signed off", "Every lead", None, "All doubt", None, "Nobody") == [
        {"id": "D6", "reason": "Board signed off"},
        {"id": "C3", "reason": "Every lead"},
        {"id": "R3", "reason": "All doubt"},
        {"id": "R4", "reason": "Nobody"},
    ]
    assert holds(None, "", "Sam", "", "Ade", "") == []


def test_the_read_lists_a_committed_decisions_hold_and_a_big_rooms(owner, pre_mortem, at, kitt):
    PreMortem.objects.filter(pk=pre_mortem.pk).update(
        status="committed", committed_reason="Board signed off"
    )
    save_room(owner, pre_mortem.pk, body(crowd(8), hold_reason="Every lead"))
    save_roles(owner, pre_mortem.pk, roles())
    read = kitt.get(url(FacilitatorInvite.objects.get().token)).json()
    assert (read["n"], read["estimate_minutes"]) == (9, 67)
    assert [h["id"] for h in read["holds"]] == ["D6", "C3", "R3", "R4"]


# Accept.


def test_the_invitee_accepts_and_gets_the_read(token, kitt):
    response = accept(kitt, token)
    assert response.status_code == 200
    assert response.json() == {**kitt.get(url(token)).json(), "state": "accepted"}
    user = get_user_model().objects.get(username="kitt@example.com")
    assert stored() == (user.pk, SAVED_AT, None)


def test_accepting_twice_changes_nothing(token, kitt, at):
    accept(kitt, token)
    at.return_value = SAVED_AT + timedelta(hours=1)
    assert accept(kitt, token).status_code == 200
    assert stored()[1] == SAVED_AT


def test_signed_out_asks_to_sign_in_and_another_account_is_refused(token):
    assert accept(Client(), token).status_code == 401
    response = accept(account("jo@example.com"), token)
    assert (response.status_code, response.json()) == (403, {"error": OTHER_ACCOUNT})
    assert stored() == (None, None, None)


def test_once_accepted_the_invite_is_only_for_the_account_that_accepted(token, kitt):
    accept(kitt, token)
    twin = account("KITT@example.com")
    assert accept(twin, token).status_code == 403
    assert twin.get(url(token)).json()["pre_mortem_id"] is None


def test_expired_declined_or_replaced_cant_be_accepted(owner, pre_mortem, token, kitt, at):
    at.return_value = LATER
    assert accept(kitt, token).json() == {"error": INVITE_GONE}
    at.return_value = SAVED_AT
    decline(Client(), token)
    assert accept(kitt, token).status_code == 404
    save_roles(owner, pre_mortem.pk, roles())
    fresh = FacilitatorInvite.objects.get().token
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    assert accept(kitt, fresh).status_code == 404
    assert accept(Client(), fresh).status_code == 404


def test_a_decline_landing_between_the_read_and_the_write_wins(token, kitt):
    real = views._live_invite
    calls = []

    def read_then_decline(given: str):
        found = real(given)
        if not calls:
            FacilitatorInvite.objects.filter(token=given).update(declined_at=SAVED_AT)
        calls.append(given)
        return found

    with mock.patch.object(views, "_live_invite", side_effect=read_then_decline):
        response = accept(kitt, token)
    assert len(calls) == 2
    assert (response.status_code, response.json()) == (404, {"error": INVITE_GONE})
    assert stored() == (None, None, SAVED_AT)


def test_an_invite_running_out_between_the_read_and_the_write_is_gone(token, kitt):
    real = views._live_invite
    calls = []

    def read_then_run_out(given: str):
        found = real(given)
        if not calls:
            past = SAVED_AT - timedelta(seconds=1)
            FacilitatorInvite.objects.filter(token=given).update(expires_at=past)
        calls.append(given)
        return found

    with mock.patch.object(views, "_live_invite", side_effect=read_then_run_out):
        response = accept(kitt, token)
    assert len(calls) == 2
    assert (response.status_code, response.json()) == (404, {"error": INVITE_GONE})
    assert stored() == (None, None, None)


def test_the_owners_sign_in_in_full_width_letters_is_still_the_owners(owner, pre_mortem, at):
    save_room(owner, pre_mortem.pk, body(THREE))
    response = save_roles(
        owner, pre_mortem.pk, roles({"name": "Kitt", "sign_in": "ｄａｎａ@example.com"})
    )
    assert response.status_code == 400
    assert FacilitatorInvite.objects.count() == 0


def test_accepting_without_a_csrf_token_is_refused(token):
    client = Client(enforce_csrf_checks=True)
    client.force_login(get_user_model().objects.create_user("kitt@example.com"))
    assert accept(client, token).status_code == 403
    assert decline(client, token).status_code == 403
    assert stored() == (None, None, None)
    client.get("/api/csrf/")
    csrf = client.cookies["csrftoken"].value
    assert accept(client, token, HTTP_X_CSRFTOKEN=csrf).status_code == 200


# Decline.


def test_anyone_holding_the_link_can_decline(token):
    response = decline(Client(), token)
    assert response.status_code == 200
    assert response.json() == {**public("declined"), **dict.fromkeys(INVITE_INVITEE)}
    assert stored() == (None, None, SAVED_AT)


def test_declining_an_accepted_invite_is_a_conflict(token, kitt):
    accept(kitt, token)
    response = decline(Client(), token)
    assert (response.status_code, response.json()) == (409, {"error": ALREADY_ACCEPTED})
    assert stored()[2] is None


def test_an_expired_or_declined_invite_cant_be_declined(token, at):
    assert decline(Client(), "nope").status_code == 404
    decline(Client(), token)
    assert decline(Client(), token).json() == {"error": INVITE_GONE}
    other = other_owners_pre_mortem()
    FacilitatorInvite.objects.create(
        pre_mortem=other,
        name="Ade",
        sign_in="ade@example.com",
        token="old",
        created_at=SAVED_AT,
        expires_at=SAVED_AT,
    )
    at.return_value = LATER
    assert decline(Client(), "old").status_code == 404
    assert FacilitatorInvite.objects.get(token="old").declined_at is None


def test_an_accept_landing_between_the_read_and_the_decline_wins(token, kitt):
    real = views._live_invite
    calls = []
    user = get_user_model().objects.get(username="kitt@example.com")

    def read_then_accept(given: str):
        found = real(given)
        if not calls:
            FacilitatorInvite.objects.filter(token=given).update(
                accepted_by=user, accepted_at=SAVED_AT
            )
        calls.append(given)
        return found

    with mock.patch.object(views, "_live_invite", side_effect=read_then_accept):
        response = decline(Client(), token)
    assert len(calls) == 2
    assert response.status_code == 409
    assert stored() == (user.pk, SAVED_AT, None)


# Progress and access.


def progress(client: Client, pk: int) -> dict:
    return client.get(f"/api/pre-mortems/{pk}/").json()["pre_mortem"]["progress"]["invite"]


def test_progress_reaches_accepted_and_declined(owner, pre_mortem, token, kitt):
    accept(kitt, token)
    assert progress(owner, pre_mortem.pk)["state"] == "accepted"
    assert progress(owner, pre_mortem.pk)["accepted_at"] == SAVED_AT.isoformat()
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    decline(Client(), FacilitatorInvite.objects.get().token)
    assert progress(owner, pre_mortem.pk)["state"] == "declined"


def test_access_follows_the_accepted_invite_and_drops_once_replaced(owner, pre_mortem, token, kitt):
    user = get_user_model().objects.get(username="kitt@example.com")
    assert list(facilitating(user)) == []
    accept(kitt, token)
    assert list(facilitating(user)) == [pre_mortem]
    assert list(facilitating(pre_mortem.owner)) == []
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    assert list(facilitating(user)) == []
    assert kitt.get(url(token)).status_code == 404
