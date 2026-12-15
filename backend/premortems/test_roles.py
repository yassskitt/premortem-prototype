import json
from datetime import UTC, datetime, timedelta
from unittest import mock

import pytest
from django.db import IntegrityError, transaction
from django.test import Client

from .models import FacilitatorInvite, PreMortem, RoomMember
from .roles import CONTRIBUTOR, GO_WITHOUT, OWN_PLAN, contributor, invite_state, is_owner, needed
from .test_api import NO_PROGRESS, other_owners_pre_mortem
from .test_room import THREE, body, crowd, person
from .test_room import save as save_room
from .views import SAVED_ELSEWHERE

pytestmark = pytest.mark.django_db

SAVED_AT = datetime(2026, 12, 2, 10, 0, tzinfo=UTC)
OWNER = ("Dana Ortiz", "dana@example.com")
KITT = {"name": "Kitt Morgan", "sign_in": "kitt@example.com"}


def roles_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/roles/"


def save(client: Client, pk: int, payload: object, **extra):
    data = payload if isinstance(payload, str) else json.dumps(payload)
    return client.put(roles_url(pk), data=data, content_type="application/json", **extra)


def roles(facilitator: dict = KITT, **change) -> dict:
    return {
        "facilitator": facilitator,
        "skeptic_id": None,
        "outsider_id": None,
        "skeptic_reason": "Everyone here doubts it already",
        "outsider_reason": "No one outside knows billing",
        "remove_member_id": None,
        **change,
    }


@pytest.fixture
def now():
    with mock.patch("django.utils.timezone.now", return_value=SAVED_AT) as patched:
        yield patched


@pytest.fixture
def room(owner, pre_mortem) -> dict[str, int]:
    """The room of three saved, by first name to member id."""
    members = save_room(owner, pre_mortem.pk, body(THREE)).json()["members"]
    return {m["name"].split()[0]: m["id"] for m in members}


def invites(pre_mortem: PreMortem) -> list[tuple]:
    return list(
        FacilitatorInvite.objects.filter(pre_mortem=pre_mortem).values_list(
            "name", "sign_in", "token"
        )
    )


def stored(pre_mortem: PreMortem) -> tuple:
    pre_mortem.refresh_from_db()
    return (
        invites(pre_mortem),
        sorted(pre_mortem.room.values_list("name", flat=True)),
        pre_mortem.skeptic_id,
        pre_mortem.outsider_id,
        pre_mortem.skeptic_reason,
        pre_mortem.outsider_reason,
        pre_mortem.room_hold_reason,
    )


# The rules on plain values.


@pytest.mark.parametrize(
    ("name", "sign_in", "owner"),
    [
        ("Kitt", "DANA@example.com ", True),
        (" dana ortiz", "kitt", True),
        ("DANA", "kitt", True),
        ("Dan", "kitt", False),
        ("Ortiz", "kitt", False),
        ("Kitt", "dana", False),
    ],
)
def test_r1_is_the_owners_sign_in_full_name_or_first_word(name, sign_in, owner):
    assert is_owner(name, sign_in, *OWNER) is owner


def test_r2_matches_a_whole_name_in_any_case_and_not_a_shared_first_word():
    room = ["Sam Lee", "Marcus Bell"]
    assert contributor(" marcus BELL ", room) == "Marcus Bell"
    assert contributor("Marcus", room) is None
    assert contributor("Marcus Brown", room) is None


def test_needed_lists_each_failing_check():
    assert needed("Kitt", "kitt", OWNER, ["Sam Lee"]) == []
    assert needed("Sam Lee", "dana@example.com", OWNER, ["Sam Lee"]) == ["R1", "R2"]


@pytest.mark.parametrize(
    ("accepted", "declined", "later", "state"),
    [
        (None, None, -1, "invited"),
        (None, None, 1, "expired"),
        (SAVED_AT, None, 1, "accepted"),
        (None, SAVED_AT, 1, "declined"),
        (None, SAVED_AT, -1, "declined"),
    ],
)
def test_only_an_open_invite_expires(accepted, declined, later, state):
    expires_at = SAVED_AT + timedelta(days=14)
    now = expires_at + timedelta(seconds=later)
    assert invite_state(accepted, declined, expires_at, now) == state


# Reading and saving.


def test_roles_never_saved_read_empty(owner, pre_mortem):
    response = owner.get(roles_url(pre_mortem.pk))
    assert response.status_code == 200
    assert response.json() == {
        "facilitator": None,
        "skeptic_id": None,
        "outsider_id": None,
        "skeptic_reason": "",
        "outsider_reason": "",
    }


def test_saving_makes_an_invite_for_14_days_and_returns_the_read(owner, pre_mortem, room, now):
    sent = roles(
        {"name": " Kitt Morgan ", "sign_in": " Kitt@Example.com "},
        skeptic_id=room["Sam"],
        outsider_id=room["Sam"],
        skeptic_reason="ignored once named",
    )
    response = save(owner, pre_mortem.pk, sent)
    assert response.status_code == 200
    (invite,) = FacilitatorInvite.objects.all()
    assert len(invite.token) >= 32
    assert response.json() == {
        "facilitator": {
            "name": "Kitt Morgan",
            "sign_in": "Kitt@Example.com",
            "state": "invited",
            "invite_url": f"/invites/{invite.token}/",
            "created_at": SAVED_AT.isoformat(),
            "expires_at": (SAVED_AT + timedelta(days=14)).isoformat(),
            "accepted_at": None,
        },
        "skeptic_id": room["Sam"],
        "outsider_id": room["Sam"],
        "skeptic_reason": "",
        "outsider_reason": "",
    }
    assert owner.get(roles_url(pre_mortem.pk)).json() == response.json()


def test_an_accepted_invite_reads_its_time(owner, pre_mortem, room, now):
    save(owner, pre_mortem.pk, roles())
    accepted = SAVED_AT + timedelta(days=20)
    FacilitatorInvite.objects.update(accepted_at=accepted, accepted_by=pre_mortem.owner)
    facilitator = owner.get(roles_url(pre_mortem.pk)).json()["facilitator"]
    assert (facilitator["state"], facilitator["accepted_at"]) == ("accepted", accepted.isoformat())


def test_resaving_the_same_facilitator_keeps_the_invite(owner, pre_mortem, room):
    save(owner, pre_mortem.pk, roles())
    before = invites(pre_mortem)
    same = {"name": "KITT morgan", "sign_in": "kitt@EXAMPLE.com"}
    assert save(owner, pre_mortem.pk, roles(same, skeptic_id=room["Priya"])).status_code == 200
    assert invites(pre_mortem) == before
    FacilitatorInvite.objects.update(accepted_at=SAVED_AT)
    save(owner, pre_mortem.pk, roles())
    assert invites(pre_mortem) == before


@pytest.mark.parametrize(
    "change", [{"name": "Kit Morgan"}, {"sign_in": "kitt@example.org"}], ids=["name", "sign-in"]
)
def test_a_changed_facilitator_replaces_the_invite_and_its_token(owner, pre_mortem, room, change):
    save(owner, pre_mortem.pk, roles())
    ((_, _, old),) = invites(pre_mortem)
    save(owner, pre_mortem.pk, roles({**KITT, **change}))
    ((name, sign_in, token),) = invites(pre_mortem)
    assert token != old
    assert (name, sign_in) == (
        change.get("name", KITT["name"]),
        change.get("sign_in", KITT["sign_in"]),
    )
    assert not FacilitatorInvite.objects.filter(token=old).exists()


@pytest.mark.parametrize(
    "ended",
    [{"declined_at": SAVED_AT}, {"expires_at": SAVED_AT - timedelta(days=1)}],
    ids=["declined", "expired"],
)
def test_the_same_facilitator_gets_a_fresh_link_after_a_decline_or_expiry(
    owner, pre_mortem, room, ended
):
    save(owner, pre_mortem.pk, roles())
    ((_, _, old),) = invites(pre_mortem)
    FacilitatorInvite.objects.update(**ended)
    facilitator = save(owner, pre_mortem.pk, roles()).json()["facilitator"]
    ((_, _, token),) = invites(pre_mortem)
    assert token != old
    assert facilitator["state"] == "invited"


def test_a_second_live_invite_is_refused_by_the_database(owner, pre_mortem, room):
    save(owner, pre_mortem.pk, roles())
    with pytest.raises(IntegrityError), transaction.atomic():
        FacilitatorInvite.objects.create(
            pre_mortem=pre_mortem, name="X", sign_in="x", created_at=SAVED_AT, expires_at=SAVED_AT
        )
    FacilitatorInvite.objects.update(declined_at=SAVED_AT)
    FacilitatorInvite.objects.create(
        pre_mortem=pre_mortem, name="X", sign_in="x", created_at=SAVED_AT, expires_at=SAVED_AT
    )
    assert FacilitatorInvite.objects.count() == 2


def test_losing_a_race_for_the_invite_is_refused(owner, pre_mortem, room):
    with mock.patch.object(FacilitatorInvite.objects, "create", side_effect=IntegrityError):
        response = save(owner, pre_mortem.pk, roles())
    assert response.json() == {"error": SAVED_ELSEWHERE}


def test_the_save_locks_the_pre_mortem_row(owner, pre_mortem, room):
    with mock.patch.object(
        PreMortem.objects, "select_for_update", wraps=PreMortem.objects.select_for_update
    ) as locked:
        assert save(owner, pre_mortem.pk, roles()).status_code == 200
    locked.assert_called_once_with()


def test_a_failure_mid_save_keeps_everything(owner, pre_mortem):
    members = save_room(owner, pre_mortem.pk, body([*THREE, person("Jo Kim")])).json()["members"]
    room = {m["name"].split()[0]: m["id"] for m in members}
    save(owner, pre_mortem.pk, roles())
    before = stored(pre_mortem)
    owner.raise_request_exception = False
    with mock.patch.object(FacilitatorInvite.objects, "create", side_effect=RuntimeError("full")):
        response = save(
            owner,
            pre_mortem.pk,
            roles({**KITT, "name": "Jo"}, skeptic_id=room["Sam"], remove_member_id=room["Priya"]),
        )
    assert response.status_code == 500
    assert stored(pre_mortem) == before


# Removing a contributor.


def test_removing_a_member_lets_their_name_facilitate(owner, pre_mortem):
    save_room(owner, pre_mortem.pk, body([*THREE, person("Jo Kim")]))
    marcus = RoomMember.objects.get(name="Marcus Bell").pk
    response = save(owner, pre_mortem.pk, roles({**KITT, "name": "Marcus Bell"}))
    assert response.json() == {"error": CONTRIBUTOR.format(name="Marcus Bell")}
    sent = roles({**KITT, "name": "marcus bell"}, remove_member_id=marcus)
    assert save(owner, pre_mortem.pk, sent).status_code == 200
    assert not RoomMember.objects.filter(pk=marcus).exists()
    assert invites(pre_mortem)[0][0] == "marcus bell"


def test_removing_below_four_people_is_refused(owner, pre_mortem, room):
    before = stored(pre_mortem)
    response = save(owner, pre_mortem.pk, roles(remove_member_id=room["Marcus"]))
    assert response.json()["error"].startswith(
        "Removing Marcus Bell would leave the room too small."
    )
    assert stored(pre_mortem) == before


def test_removing_below_nine_clears_the_rooms_hold_reason(owner, pre_mortem):
    members = save_room(owner, pre_mortem.pk, body(crowd(8), "Keep 9")).json()["members"]
    save(owner, pre_mortem.pk, roles(remove_member_id=members[0]["id"]))
    assert stored(pre_mortem)[-1] == ""


def test_removing_at_nine_or_more_keeps_the_rooms_hold_reason(owner, pre_mortem):
    members = save_room(owner, pre_mortem.pk, body(crowd(9), "Keep 10")).json()["members"]
    save(owner, pre_mortem.pk, roles(remove_member_id=members[0]["id"]))
    assert stored(pre_mortem)[-1] == "Keep 10"


def test_removing_the_skeptic_from_the_room_reopens_r3(owner, pre_mortem, room):
    save(owner, pre_mortem.pk, roles(skeptic_id=room["Sam"], outsider_id=room["Priya"]))
    kept = owner.get(f"/api/pre-mortems/{pre_mortem.pk}/room/").json()["members"][1:]
    save_room(owner, pre_mortem.pk, body([*kept, person("Jo Kim")]))
    read = owner.get(roles_url(pre_mortem.pk)).json()
    assert (read["skeptic_id"], read["outsider_id"]) == (None, room["Priya"])


# Refusals.

INVALID = [
    ([], "body must be a JSON object"),
    (roles("Kitt"), "facilitator must be a JSON object"),
    (roles({**KITT, "name": "  "}), "the facilitator's name must be 1-150 characters"),
    (roles({**KITT, "name": "n" * 151}), "the facilitator's name must be 1-150 characters"),
    (roles({"sign_in": "kitt"}), "the facilitator's name must be 1-150 characters"),
    (roles({**KITT, "sign_in": ""}), "the facilitator's sign-in must be 1-150 characters"),
    (roles({**KITT, "sign_in": "s" * 151}), "the facilitator's sign-in must be 1-150 characters"),
    (roles({**KITT, "sign_in": 7}), "the facilitator's sign-in must be 1-150 characters"),
    (roles(skeptic_id="1"), "skeptic_id must be an integer or null"),
    (roles(outsider_id=True), "outsider_id must be an integer or null"),
    (roles(remove_member_id=1.5), "remove_member_id must be an integer or null"),
    (roles(skeptic_reason=None), "skeptic_reason must be text of at most 500 characters"),
    (roles(outsider_reason="r" * 501), "outsider_reason must be text of at most 500 characters"),
    (roles(skeptic_reason="no"), GO_WITHOUT.format(role="skeptic")),
    (roles(outsider_reason="  ok  "), GO_WITHOUT.format(role="outsider")),
    (roles({**KITT, "sign_in": "DANA@example.com"}), OWN_PLAN),
    (roles({**KITT, "name": "dana"}), OWN_PLAN),
    (roles({**KITT, "name": "PRIYA raman "}), CONTRIBUTOR.format(name="Priya Raman")),
]


@pytest.mark.parametrize(("payload", "error"), INVALID, ids=[e for _, e in INVALID])
def test_invalid_input_is_refused_and_changes_nothing(owner, pre_mortem, room, payload, error):
    save(owner, pre_mortem.pk, roles())
    before = stored(pre_mortem)
    response = save(owner, pre_mortem.pk, payload)
    assert response.status_code == 400
    assert response.json() == {"error": error}
    assert stored(pre_mortem) == before


@pytest.mark.parametrize("field", ["skeptic_id", "outsider_id", "remove_member_id"])
def test_a_member_of_another_room_is_refused(owner, pre_mortem, room, field):
    stranger = RoomMember.objects.create(
        pre_mortem=other_owners_pre_mortem(), name="Stranger", relationship="peer", position=0
    )
    before = stored(pre_mortem)
    response = save(owner, pre_mortem.pk, roles(**{field: stranger.pk}))
    assert response.status_code == 400
    assert "must be someone in this room" in response.json()["error"]
    assert stored(pre_mortem) == before
    assert RoomMember.objects.filter(pk=stranger.pk).exists()


@pytest.mark.parametrize("role", ["skeptic", "outsider"])
def test_the_tagged_member_cant_be_removed(owner, pre_mortem, role):
    save_room(owner, pre_mortem.pk, body([*THREE, person("Jo Kim")]))
    sam = RoomMember.objects.get(name="Sam Lee").pk
    response = save(owner, pre_mortem.pk, roles(**{f"{role}_id": sam, "remove_member_id": sam}))
    assert response.json() == {
        "error": f"Sam Lee is tagged as the {role}. Untag them before removing them."
    }
    assert RoomMember.objects.filter(pk=sam).exists()


# Who may read and save.


def test_signed_out_asks_to_sign_in(pre_mortem):
    assert Client().get(roles_url(pre_mortem.pk)).status_code == 401
    assert save(Client(), pre_mortem.pk, roles()).status_code == 401
    assert invites(pre_mortem) == []


def test_another_accounts_roles_are_not_found(owner):
    theirs = other_owners_pre_mortem()
    assert owner.get(roles_url(theirs.pk)).status_code == 404
    assert save(owner, theirs.pk, roles()).status_code == 404
    assert invites(theirs) == []


def test_saving_without_a_csrf_token_is_refused_and_with_one_is_saved(pre_mortem):
    client = Client(enforce_csrf_checks=True)
    client.force_login(pre_mortem.owner)
    assert save(client, pre_mortem.pk, roles()).status_code == 403
    assert invites(pre_mortem) == []
    client.get("/api/csrf/")
    token = client.cookies["csrftoken"].value
    assert save(client, pre_mortem.pk, roles(), HTTP_X_CSRFTOKEN=token).status_code == 200


# Progress.


def progress(client: Client, pk: int) -> dict:
    return client.get(f"/api/pre-mortems/{pk}/").json()["pre_mortem"]["progress"]


def test_progress_roles_and_invite_are_null_until_the_first_save(owner, pre_mortem, room, now):
    assert {k: progress(owner, pre_mortem.pk)[k] for k in ("roles", "invite")} == {
        k: NO_PROGRESS[k] for k in ("roles", "invite")
    }
    save(owner, pre_mortem.pk, roles(skeptic_id=room["Sam"]))
    after = progress(owner, pre_mortem.pk)
    assert after["roles"] == {
        "facilitator": "Kitt Morgan",
        "skeptic": "Sam Lee",
        "outsider": None,
        "skeptic_reason": "",
        "outsider_reason": "No one outside knows billing",
        "needed": [],
    }
    assert after["invite"] == {
        "state": "invited",
        "created_at": SAVED_AT.isoformat(),
        "accepted_at": None,
        "expires_at": (SAVED_AT + timedelta(days=14)).isoformat(),
    }


def test_a_contributor_with_the_facilitators_name_makes_r2_needed_again(owner, pre_mortem, room):
    save(owner, pre_mortem.pk, roles())
    save_room(owner, pre_mortem.pk, body([*THREE, person("kitt morgan")]))
    assert progress(owner, pre_mortem.pk)["roles"]["needed"] == ["R2"]
