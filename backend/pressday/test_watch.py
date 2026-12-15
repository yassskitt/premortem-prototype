"""The watch list: the voted items ranked after the top items, each watched for a sign but given
no fix and no owner."""

import json

import pytest

from .models import Ballot, BoardItem, EditionItem, Session, Vote
from .test_correction import Correcting
from .test_round import base
from .test_vote import Tally
from .views.actions import CORRECTION_ERROR, WATCH_ERROR

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


@pytest.fixture
def tally(console, press_day):
    return lambda totals: Tally(console, press_day, totals)


def vote_state(room: Tally) -> dict:
    return room.console.get(f"{base(room.press_day)}/").json()["vote"]


def watched(vote: dict) -> list[tuple[str, int]]:
    return [(w["title"], w["rank"]) for w in vote["watch"]]


def in_08(tally, totals: list[int]) -> Tally:
    room = tally(totals)
    room.reveal()
    Session.objects.update(phase="08")
    return room


def save(room: Tally, name: str, payload: object):
    return room.console.patch(
        f"{base(room.press_day)}/correction/{room.ids[name]}/",
        data=json.dumps(payload),
        content_type="application/json",
    )


def with_x(room: Correcting) -> int:
    """Adds an item X on the board with Ana's one vote, after the top items were settled."""
    session = Session.objects.get(press_day_id=room.press_day["id"])
    x = BoardItem.objects.create(session=session, title="X")
    Vote.objects.create(ballot=Ballot.objects.get(seat__contributor__name="Ana"), item=x, count=1)
    return x.id


# Which items


@pytest.mark.parametrize(
    ("totals", "expected"),
    [
        ([], []),
        ([5], []),
        ([5, 3, 1], []),
        ([5, 3, 2, 1], [("d", 4)]),
        ([5, 4, 3, 2, 1], [("d", 4), ("e", 5)]),
        ([6, 5, 4, 3, 2, 1], [("d", 4), ("e", 5)]),
        ([5, 4, 3, 0, 1], [("e", 4)]),
        ([5, 4, 3, 1, 2], [("e", 4), ("d", 5)]),
        ([5, 4, 3, 1, 1, 1], [("d", 4), ("e", 5)]),
    ],
)
def test_the_watch_list_is_the_next_two_voted_items_after_the_top_items(tally, totals, expected):
    assert watched(tally(totals).reveal()) == expected


def test_there_is_no_watch_list_until_the_top_items_are_settled(tally):
    room = tally([5, 5, 3, 1])
    assert vote_state(room)["watch"] == []
    assert room.reveal()["watch"] == []
    assert room.tie_break(room.top("bac")).status_code == 200
    assert watched(vote_state(room)) == [("d", 4)]


def test_after_carrying_both_the_watch_list_starts_at_rank_5(tally, console, press_day):
    room = tally([5, 3, 2, 2, 1, 1, 1])
    room.reveal()
    assert room.console.post(f"{base(press_day)}/carry/").status_code == 200
    assert watched(vote_state(room)) == [("e", 5), ("f", 6)]


# Saving a sign


def test_a_watch_list_item_saves_a_sign_and_every_surface_shows_it(correcting):
    x = with_x(correcting)
    response = correcting.console.patch(
        f"{base(correcting.press_day)}/correction/{x}/",
        data=json.dumps({"sign": "  Churn over 5%  "}),
        content_type="application/json",
    )
    assert response.status_code == 200
    watch = {"id": x, "rank": 4, "title": "X", "sign": "Churn over 5%"}
    assert response.json()["correction"]["watch"] == [watch | {"votes": 1}]
    assert correcting.screen()["correction"]["watch"] == [watch]
    assert correcting.cy.get("/api/phone/").json()["correction"]["watch"] == [watch]
    listed = {"id": x, "rank": 4, "title": "X"}
    assert correcting.vote_state()["watch"] == [listed]
    assert correcting.screen()["vote"]["watch"] == [listed]
    assert correcting.phone_vote(correcting.cy)["watch"] == [listed]


@pytest.mark.parametrize("payload", [{"fix": "Fix"}, {"accepted": True}, {"owner_name": "Dana"}])
def test_a_watch_list_item_takes_only_a_sign(tally, payload):
    room = in_08(tally, [5, 4, 3, 2])
    response = save(room, "d", payload)
    assert response.status_code == 400
    assert response.json() == {"error": WATCH_ERROR}
    item = BoardItem.objects.get(pk=room.ids["d"])
    assert (item.fix, item.accepted, item.fix_owner_name) == ("", False, "")


@pytest.mark.parametrize("payload", [{"sign": ""}, {"sign": "x" * 281}, {"sign": None}])
def test_a_watch_list_sign_is_checked_as_a_top_items_is(tally, payload):
    room = in_08(tally, [5, 4, 3, 2])
    assert save(room, "d", payload).json() == {"error": CORRECTION_ERROR}
    assert BoardItem.objects.get(pk=room.ids["d"]).sign == ""


@pytest.mark.parametrize("name", ["f", "g"])
def test_an_item_on_neither_list_is_not_found(tally, name):
    room = in_08(tally, [5, 4, 3, 2, 1, 1, 0])
    assert save(room, name, {"sign": "Sign"}).status_code == 404


@pytest.mark.parametrize("phase", ["07", "10"])
def test_a_watch_list_sign_saves_only_in_08(tally, phase):
    room = in_08(tally, [5, 4, 3, 2])
    Session.objects.update(phase=phase)
    assert save(room, "d", {"sign": "Sign"}).status_code == 409
    assert BoardItem.objects.get(pk=room.ids["d"]).sign == ""


def test_the_print_gate_ignores_the_watch_list(correcting):
    with_x(correcting)
    correcting.complete()
    assert all(item["missing"] == [] for item in correcting.correction()["items"])
    assert correcting.advance_from("08").status_code == 200


# Kept at print


def test_printing_keeps_the_watch_list_after_the_top_items(closing):
    x = with_x(closing)
    BoardItem.objects.filter(pk=x).update(sign="Churn over 5%")
    assert closing.print().status_code == 200
    rows = EditionItem.objects.values_list(
        "rank", "title", "fix", "owner_name", "sign", "votes", "watch"
    )
    assert list(rows) == [
        (1, "B1", "Fix B1", "Ben", "Sign B1", 5, False),
        (2, "A1", "Fix A1", "Ben", "Sign A1", 3, False),
        (3, "A2", "Fix A2", "Ben", "Sign A2", 1, False),
        (4, "X", "", "", "Churn over 5%", 1, True),
    ]
    printed = EditionItem.objects.get(watch=True).id
    correction = closing.correction()
    assert [i["title"] for i in correction["items"]] == ["B1", "A1", "A2"]
    watch = {"id": printed, "rank": 4, "title": "X", "sign": "Churn over 5%"}
    assert correction["watch"] == [watch | {"votes": 1}]
    assert closing.screen()["correction"]["watch"] == [watch]
    assert closing.cy.get("/api/phone/").json()["correction"]["watch"] == [watch]
    edition = closing.cy.get(f"/api/phone/editions/{closing.press_day['id']}/").json()
    assert [i["title"] for i in edition["items"]] == ["B1", "A1", "A2"]
