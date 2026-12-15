import json
from datetime import UTC, datetime
from unittest import mock

import pytest
from django.test import Client

from .models import PreMortem, RoomMember
from .room import HOLD_NEEDS_REASON, OWNERS_NAME, estimate, is_hold, people, too_few
from .test_api import NO_PROGRESS, other_owners_pre_mortem
from .views import NOT_IN_ROOM

pytestmark = pytest.mark.django_db

SAVED_AT = datetime(2026, 12, 2, 10, 0, tzinfo=UTC)


def person(name: str, relationship: str = "other", team: str = "", **extra) -> dict:
    return {"name": name, "team": team, "relationship": relationship, **extra}


THREE = [
    person("Sam Lee", "reports", "Sales Ops"),
    person("Priya Raman", "peer", "Billing Eng"),
    person("Marcus Bell", team="Finance"),
]


def crowd(k: int) -> list[dict]:
    return [person(f"Person {i}") for i in range(k)]


def room_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/room/"


def save(client: Client, pk: int, payload: object, **extra):
    body = payload if isinstance(payload, str) else json.dumps(payload)
    return client.put(room_url(pk), data=body, content_type="application/json", **extra)


def body(members: list[dict], hold_reason: str = "") -> dict:
    return {"members": members, "hold_reason": hold_reason}


def stored(pre_mortem: PreMortem) -> tuple:
    pre_mortem.refresh_from_db()
    members = pre_mortem.room.order_by("position")
    return (
        [(m.pk, m.name, m.team, m.relationship, m.position) for m in members],
        pre_mortem.room_saved_at,
        pre_mortem.room_hold_reason,
    )


@pytest.fixture
def now():
    with mock.patch("django.utils.timezone.now", return_value=SAVED_AT) as patched:
        yield patched


# The rules on plain values.


def test_the_owner_counts_as_one_of_the_people():
    assert people(5) == 6


@pytest.mark.parametrize(("n", "minutes"), [(4, 47), (6, 55), (10, 71)])
def test_the_estimate_is_31_minutes_and_4_for_each_person(n, minutes):
    assert estimate(n) == minutes


@pytest.mark.parametrize(
    ("n", "refused"),
    [
        (1, "Totals need 4 or more answers. Add 3 more."),
        (3, "Totals need 4 or more answers. Add 1 more."),
        (4, None),
    ],
)
def test_c1_refuses_under_four_people(n, refused):
    assert too_few(n) == refused


@pytest.mark.parametrize(("n", "hold"), [(8, False), (9, True)])
def test_c3_holds_from_nine_people(n, hold):
    assert is_hold(n) is hold


# Reading and saving.


def test_a_room_never_saved_is_empty(owner, pre_mortem):
    response = owner.get(room_url(pre_mortem.pk))
    assert response.status_code == 200
    assert response.json() == {"members": [], "hold_reason": "", "saved_at": None}


def test_saving_stores_the_list_in_order_and_returns_it(owner, pre_mortem, now):
    sent = [{**THREE[0], "name": "  Sam Lee ", "team": " Sales Ops "}, *THREE[1:]]
    response = save(owner, pre_mortem.pk, body(sent))
    assert response.status_code == 200
    members, saved_at, reason = stored(pre_mortem)
    assert [m[1:] for m in members] == [
        ("Sam Lee", "Sales Ops", "reports", 0),
        ("Priya Raman", "Billing Eng", "peer", 1),
        ("Marcus Bell", "Finance", "other", 2),
    ]
    assert (saved_at, reason) == (SAVED_AT, "")
    assert response.json() == {
        "members": [
            {"id": pk, "name": name, "team": team, "relationship": rel}
            for pk, name, team, rel, _ in members
        ],
        "hold_reason": "",
        "saved_at": SAVED_AT.isoformat(),
    }
    assert owner.get(room_url(pre_mortem.pk)).json() == response.json()


def test_a_resave_keeps_the_ids_it_sends_creates_the_new_and_drops_the_rest(owner, pre_mortem):
    first = save(owner, pre_mortem.pk, body(THREE)).json()["members"]
    sam, priya, marcus = first
    sent = [
        {**marcus, "relationship": "peer"},
        person("Ana Ruiz"),
        {**sam, "name": "Sam Lee-Park"},
        person("Jo Kim"),
    ]
    again = save(owner, pre_mortem.pk, body(sent)).json()["members"]
    assert [m["name"] for m in again] == ["Marcus Bell", "Ana Ruiz", "Sam Lee-Park", "Jo Kim"]
    assert again[0] == {**marcus, "relationship": "peer"}
    assert again[2]["id"] == sam["id"]
    assert not RoomMember.objects.filter(pk=priya["id"]).exists()
    assert len({m["id"] for m in again}) == 4
    assert [m[4] for m in stored(pre_mortem)[0]] == [0, 1, 2, 3]


def test_a_room_of_nine_keeps_its_reason_and_one_under_nine_clears_it(owner, pre_mortem):
    reply = save(owner, pre_mortem.pk, body(crowd(8), "  Keep 10, book 90 minutes "))
    assert reply.json()["hold_reason"] == "Keep 10, book 90 minutes"
    kept = save(owner, pre_mortem.pk, body(reply.json()["members"], "Still everyone"))
    assert kept.json()["hold_reason"] == "Still everyone"
    smaller = save(owner, pre_mortem.pk, body(kept.json()["members"][:7], "Still everyone"))
    assert smaller.status_code == 200
    assert smaller.json()["hold_reason"] == ""
    assert stored(pre_mortem)[2] == ""


@pytest.mark.parametrize(("members", "saved"), [(2, False), (3, True), (7, True)])
def test_c1_at_its_boundary(owner, pre_mortem, members, saved):
    response = save(owner, pre_mortem.pk, body(crowd(members)))
    assert (response.status_code == 200) is saved
    if not saved:
        assert response.json() == {"error": "Totals need 4 or more answers. Add 1 more."}


@pytest.mark.parametrize(("reason", "saved"), [("ok", False), ("  ok  ", False), ("why", True)])
def test_c3_at_eight_members_needs_a_reason_of_three_characters(owner, pre_mortem, reason, saved):
    response = save(owner, pre_mortem.pk, body(crowd(8), reason))
    assert (response.status_code == 200) is saved
    if not saved:
        assert response.json() == {"error": HOLD_NEEDS_REASON.format(n=9)}


def test_seven_members_need_no_reason_and_any_sent_is_dropped(owner, pre_mortem):
    response = save(owner, pre_mortem.pk, body(crowd(7), "a reason"))
    assert response.status_code == 200
    assert response.json()["hold_reason"] == ""


def test_the_room_can_be_saved_before_the_pledge(owner, pre_mortem):
    assert pre_mortem.pledged_at is None
    assert save(owner, pre_mortem.pk, body(THREE)).status_code == 200


# Refusals.

INVALID = [
    ([], "body must be a JSON object"),
    ("not json", "body must be a JSON object"),
    ({"hold_reason": ""}, "members must be a list of at most 30"),
    (body("Sam"), "members must be a list of at most 30"),  # type: ignore[arg-type]
    (body(crowd(31)), "members must be a list of at most 30"),
    (body([*THREE[:2], "Marcus"]), "each member must be a JSON object"),  # type: ignore[list-item]
    (body([*THREE[:2], person("   ")]), "each member's name must be 1-40 characters"),
    (body([*THREE[:2], person("n" * 41)]), "each member's name must be 1-40 characters"),
    (body([*THREE[:2], {**THREE[2], "name": 5}]), "each member's name must be 1-40 characters"),
    (body([*THREE[:2], person("Marcus", team="t" * 61)]), "each member's team must be text"),
    (body([*THREE[:2], {**THREE[2], "team": None}]), "each member's team must be text"),
    (body([*THREE[:2], person("Marcus", "boss")]), "each member's relationship must be one of"),
    (body([*THREE[:2], person("Marcus", id="7")]), "each member's id must be an integer"),
    (body([*THREE[:2], person("Marcus", id=True)]), "each member's id must be an integer"),
    (body([*THREE[:2], person(" sam LEE ")]), "sam LEE is in the room twice."),
    (body([*THREE[:2], person("dana ortiz ")]), OWNERS_NAME),
    (body(THREE, None), "hold_reason must be text of at most 500 characters"),  # type: ignore[arg-type]
    (body(THREE, "r" * 501), "hold_reason must be text of at most 500 characters"),
    (body(crowd(8), "r" * 501), "hold_reason must be text of at most 500 characters"),
    (body(THREE[:2]), "Totals need 4 or more answers. Add 1 more."),
]


@pytest.mark.parametrize(("payload", "error"), INVALID, ids=[e for _, e in INVALID])
def test_invalid_input_is_refused_and_changes_nothing(owner, pre_mortem, payload, error):
    save(owner, pre_mortem.pk, body(THREE))
    before = stored(pre_mortem)
    response = save(owner, pre_mortem.pk, payload)
    assert response.status_code == 400
    assert response.json()["error"].startswith(error)
    assert stored(pre_mortem) == before


def test_the_same_id_twice_is_refused_and_changes_nothing(owner, pre_mortem):
    sam, priya, _ = save(owner, pre_mortem.pk, body(THREE)).json()["members"]
    before = stored(pre_mortem)
    response = save(owner, pre_mortem.pk, body([sam, priya, {**sam, "name": "Sam Again"}]))
    assert response.json() == {"error": "each member's id may appear only once"}
    assert stored(pre_mortem) == before


def test_an_id_from_another_room_is_refused_and_changes_nothing(owner, pre_mortem):
    # Another account's room is made first, so its member ids never match this room's by chance.
    theirs = other_owners_pre_mortem()
    stranger = RoomMember.objects.create(
        pre_mortem=theirs, name="Stranger", relationship="peer", position=0
    )
    save(owner, pre_mortem.pk, body(THREE))
    before = stored(pre_mortem)
    sent = [*THREE[:2], person("Stranger", id=stranger.pk)]
    response = save(owner, pre_mortem.pk, body(sent))
    assert response.json() == {"error": NOT_IN_ROOM}
    assert stored(pre_mortem) == before
    stranger.refresh_from_db()
    assert (stranger.name, stranger.pre_mortem_id) == ("Stranger", theirs.pk)


def test_a_member_deleted_elsewhere_is_refused_so_the_stale_list_reloads(owner, pre_mortem):
    stale = save(owner, pre_mortem.pk, body([*THREE, person("Jo Kim")])).json()["members"]
    save(owner, pre_mortem.pk, body(stale[:3]))
    response = save(owner, pre_mortem.pk, body(stale))
    assert response.json() == {"error": NOT_IN_ROOM}
    assert [m[1] for m in stored(pre_mortem)[0]] == ["Sam Lee", "Priya Raman", "Marcus Bell"]


def test_a_failure_mid_save_keeps_the_old_list(owner, pre_mortem):
    save(owner, pre_mortem.pk, body(THREE))
    before = stored(pre_mortem)
    client = owner
    client.raise_request_exception = False
    with mock.patch.object(RoomMember.objects, "create", side_effect=RuntimeError("disk full")):
        response = save(client, pre_mortem.pk, body([person("Jo Kim"), *THREE[1:]]))
    assert response.status_code == 500
    assert stored(pre_mortem) == before


def test_the_save_locks_the_pre_mortem_row(owner, pre_mortem):
    with mock.patch.object(
        PreMortem.objects, "select_for_update", wraps=PreMortem.objects.select_for_update
    ) as locked:
        assert save(owner, pre_mortem.pk, body(THREE)).status_code == 200
    locked.assert_called_once_with()


# Who may read and save.


def test_signed_out_asks_to_sign_in(pre_mortem):
    assert Client().get(room_url(pre_mortem.pk)).status_code == 401
    response = save(Client(), pre_mortem.pk, body(THREE))
    assert response.status_code == 401
    assert stored(pre_mortem)[0] == []


def test_another_accounts_room_is_not_found_and_changes_nothing(owner):
    theirs = other_owners_pre_mortem()
    assert owner.get(room_url(theirs.pk)).status_code == 404
    assert save(owner, theirs.pk, body(THREE)).status_code == 404
    assert stored(theirs) == ([], None, "")


def test_saving_without_a_csrf_token_is_refused_and_with_one_is_saved(pre_mortem):
    client = Client(enforce_csrf_checks=True)
    client.force_login(pre_mortem.owner)
    assert save(client, pre_mortem.pk, body(THREE)).status_code == 403
    assert stored(pre_mortem)[0] == []
    client.get("/api/csrf/")
    token = client.cookies["csrftoken"].value
    assert save(client, pre_mortem.pk, body(THREE), HTTP_X_CSRFTOKEN=token).status_code == 200


# Progress.


def test_progress_room_is_null_until_the_first_save_then_counts_the_owner(owner, pre_mortem, now):
    def progress() -> dict:
        return owner.get(f"/api/pre-mortems/{pre_mortem.pk}/").json()["pre_mortem"]["progress"]

    assert progress() == NO_PROGRESS
    save(owner, pre_mortem.pk, body(crowd(9), "Keep 10, book 90 minutes"))
    assert progress() == {
        **NO_PROGRESS,
        "room": {
            "n": 10,
            "saved_at": SAVED_AT.isoformat(),
            "hold_reason": "Keep 10, book 90 minutes",
        },
    }
    listed = owner.get("/api/pre-mortems/").json()["pre_mortems"][0]["progress"]
    assert listed["room"]["n"] == 10


def test_a_member_deleted_while_the_save_waits_for_the_lock_is_refused(owner, pre_mortem):
    sam, priya, marcus = save(owner, pre_mortem.pk, body(THREE)).json()["members"]
    lock = PreMortem.objects.select_for_update

    def delete_then_lock(*args, **kwargs):
        # Another tab's save removes Priya after this request was checked, before its lock.
        RoomMember.objects.filter(pk=priya["id"]).delete()
        return lock(*args, **kwargs)

    with mock.patch.object(PreMortem.objects, "select_for_update", side_effect=delete_then_lock):
        response = save(owner, pre_mortem.pk, body([sam, priya, marcus]))
    assert response.json() == {"error": NOT_IN_ROOM}
    assert [m[1] for m in stored(pre_mortem)[0]] == ["Sam Lee", "Marcus Bell"]
