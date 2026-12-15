"""The owner of a pre-mortem on its press day: recognised when they join with their account's
email, welcomed on their phone with the room's order, and kept off the press day's progress on
their laptop, where the story and its prep stay as they were when the press day was opened."""

from unittest import mock

import pytest
from django.test import Client

from pressday.conftest import advance_to, let_in, post, printed
from pressday.models import Contributor, PressDay

from . import views
from .models import PreMortem
from .test_api import EDITED, update
from .test_proofs import open_room, ready  # noqa: F401
from .test_roles import roles
from .test_roles import save as save_roles
from .test_room import THREE
from .test_room import save as save_room
from .test_schedule import LOCK, accepted, confirmed, lock  # noqa: F401
from .views import STORY_LOCKED

pytestmark = pytest.mark.django_db

DANA = "dana@example.com"


@pytest.fixture
def opened(ready, pre_mortem) -> dict:  # noqa: F811
    """The press day Kitt opened from Dana's pre-mortem, as the console shows it."""
    press_day = open_room(ready, pre_mortem.pk).json()["press_day"]
    return ready.get(f"/api/press-days/{press_day}/").json()


def joins(press_day: dict, name: str, email: str) -> Client:
    phone = Client()
    payload = {"code": press_day["join_code"], "name": name, "email": email}
    assert post(phone, "/api/join/", payload).status_code == 201
    return phone


def owner_of(press_day: dict) -> str | None:
    owner = PressDay.objects.get(pk=press_day["id"]).owner
    return None if owner is None else owner.name


def mark(console: Client, press_day: dict, name: str):
    contributor = Contributor.objects.get(press_day_id=press_day["id"], name=name)
    return post(
        console, f"/api/press-days/{press_day['id']}/owner/", {"contributor": contributor.id}
    )


# Recognised on join.


def test_the_owner_joining_with_their_account_email_is_marked_at_once(opened):
    joins(opened, "Sam", "sam@example.com")
    joins(opened, "Dana", "  Dana@Example.COM ")
    assert owner_of(opened) == "Dana"


def test_another_email_is_not_marked(opened):
    joins(opened, "Dana", "dana.ortiz@example.com")
    assert owner_of(opened) is None


def test_a_press_day_not_opened_from_a_pre_mortem_marks_no_one(ready, pre_mortem):  # noqa: F811
    by_hand = {"decision_name": "Launch", "edition_date": "2027-04-01", "story": "We ship."}
    press_day = post(ready, "/api/press-days/", by_hand).json()
    joins(press_day, "Dana", DANA)
    assert owner_of(press_day) is None


def test_an_owner_the_facilitator_marked_stays_marked(ready, opened):  # noqa: F811
    joins(opened, "Sam", "sam@example.com")
    assert mark(ready, opened, "Sam").status_code == 200
    joins(opened, "Dana", DANA)
    assert owner_of(opened) == "Sam"


def test_the_facilitator_can_still_mark_someone_else(ready, opened):  # noqa: F811
    joins(opened, "Dana", DANA)
    joins(opened, "Sam", "sam@example.com")
    assert mark(ready, opened, "Sam").status_code == 200
    assert owner_of(opened) == "Sam"


def test_a_rejoin_keeps_the_marking(opened):
    rejoin_code = joins(opened, "Dana", DANA).get("/api/phone/").json()["rejoin_code"]
    payload = {"code": opened["join_code"], "name": "Dana", "email": DANA}
    assert post(Client(), "/api/join/", {**payload, "rejoin_code": rejoin_code}).status_code == 200
    assert owner_of(opened) == "Dana"


def test_a_late_owner_is_marked_once_let_in(ready, opened):  # noqa: F811
    joins(opened, "Sam", "sam@example.com")
    advance_to(ready, opened, "03")
    joins(opened, "Dana", DANA)
    assert owner_of(opened) is None
    let_in(ready, opened, "Dana")
    assert owner_of(opened) == "Dana"


def test_an_owner_let_in_after_someone_else_was_marked_is_not(ready, opened):  # noqa: F811
    joins(opened, "Sam", "sam@example.com")
    advance_to(ready, opened, "03")
    joins(opened, "Dana", DANA)
    assert mark(ready, opened, "Sam").status_code == 200
    let_in(ready, opened, "Dana")
    assert owner_of(opened) == "Sam"


def test_an_owner_joining_after_04_is_an_ordinary_contributor(ready, opened):  # noqa: F811
    joins(opened, "Sam", "sam@example.com")
    advance_to(ready, opened, "05")
    joins(opened, "Dana", DANA)
    let_in(ready, opened, "Dana")
    assert owner_of(opened) == "Sam"


def recognised(console: Client, press_day: dict) -> str | None:
    state = console.get(f"/api/press-days/{press_day['id']}/").json()
    names = {c["id"]: c["name"] for c in state["contributors"]}
    return names.get(state["recognised_owner"])


def test_the_console_names_who_was_recognised_even_once_someone_else_is_marked(
    ready,  # noqa: F811
    opened,
):
    joins(opened, "Sam", "sam@example.com")
    assert recognised(ready, opened) is None
    joins(opened, "Dana", DANA)
    assert recognised(ready, opened) == "Dana"
    assert mark(ready, opened, "Sam").status_code == 200
    assert recognised(ready, opened) == "Dana"


def test_a_console_made_press_day_recognises_no_one(ready, pre_mortem):  # noqa: F811
    by_hand = {"decision_name": "Launch", "edition_date": "2027-04-01", "story": "We ship."}
    press_day = post(ready, "/api/press-days/", by_hand).json()
    joins(press_day, "Dana", DANA)
    assert recognised(ready, press_day) is None


# The order on the owner's phone.


def test_only_the_owners_phone_gets_the_rooms_order_and_only_in_02(ready, opened):  # noqa: F811
    sam = joins(opened, "Sam", "sam@example.com")
    dana = joins(opened, "Dana", DANA)
    assert dana.get("/api/phone/").json()["owner_order"] == [m["name"] for m in THREE]
    assert sam.get("/api/phone/").json()["owner_order"] is None
    advance_to(ready, opened, "03")
    assert dana.get("/api/phone/").json()["owner_order"] is None


def test_the_order_follows_the_room_list(opened, pre_mortem):
    pre_mortem.room.filter(name="Sam Lee").update(position=9)
    dana = joins(opened, "Dana", DANA)
    assert dana.get("/api/phone/").json()["owner_order"] == [
        "Priya Raman",
        "Marcus Bell",
        "Sam Lee",
    ]


def test_a_press_day_without_a_pre_mortem_has_no_order(ready, pre_mortem):  # noqa: F811
    by_hand = {"decision_name": "Launch", "edition_date": "2027-04-01", "story": "We ship."}
    press_day = post(ready, "/api/press-days/", by_hand).json()
    dana = joins(press_day, "Dana", DANA)
    assert mark(ready, press_day, "Dana").status_code == 200
    assert dana.get("/api/phone/").json()["owner_order"] is None


# The owner's laptop.


def press_day_of(owner: Client, pk: int) -> object:
    detail = owner.get(f"/api/pre-mortems/{pk}/").json()["pre_mortem"]["press_day"]
    listed = owner.get("/api/pre-mortems/").json()["pre_mortems"][0]["press_day"]
    assert listed == detail
    return detail


def test_the_owner_sees_only_that_the_press_day_exists_and_whether_it_printed(
    owner,
    pre_mortem,
    ready,  # noqa: F811
    opened,
):
    joins(opened, "Dana", DANA)
    joins(opened, "Sam", "sam@example.com")
    advance_to(ready, opened, "04")
    assert press_day_of(owner, pre_mortem.pk) == {
        "printed": False,
        "follow_ups": None,
        "check_ins": None,
    }
    printed(opened)
    assert press_day_of(owner, pre_mortem.pk) == {
        "printed": True,
        "follow_ups": {"sent_at": None, "late": False, "follow_up_edition": "2026-12-17"},
        "check_ins": {
            "follow_up_edition": "2026-12-17",
            "follow_up_saved_at": None,
            "go_no_go": "2027-01-01",
            "gonogo_saved_at": None,
            "gonogo_call": None,
            "gonogo_late": False,
            "edition_day": "2027-04-01",
            "closed_at": None,
        },
    }


def test_before_the_press_day_there_is_none(owner, pre_mortem, ready):  # noqa: F811
    assert press_day_of(owner, pre_mortem.pk) is None


def saves(owner: Client, pk: int) -> dict:
    room = owner.get(f"/api/pre-mortems/{pk}/room/").json()
    kept = {"hold_reason": "", "members": room["members"]}
    return {
        "story": update(owner, pk, {"story": EDITED}),
        "room": save_room(owner, pk, kept),
        "roles": save_roles(owner, pk, roles()),
        "schedule": lock(owner, pk, {**LOCK, "start": "11:00"}),
    }


def test_the_story_and_its_prep_lock_when_the_press_day_is_opened(owner, pre_mortem, opened):
    before = PreMortem.objects.values().get(pk=pre_mortem.pk)
    for name, response in saves(owner, pre_mortem.pk).items():
        assert (name, response.status_code, response.json()) == (
            name,
            409,
            {"error": STORY_LOCKED},
        )
    assert PreMortem.objects.values().get(pk=pre_mortem.pk) == before
    assert [m.name for m in pre_mortem.room.all()] == [m["name"] for m in THREE]


def test_the_story_stays_locked_after_print(owner, pre_mortem, opened):
    printed(opened)
    assert {r.status_code for r in saves(owner, pre_mortem.pk).values()} == {409}


def test_before_the_press_day_the_same_saves_go_through(owner, pre_mortem, ready):  # noqa: F811
    assert {r.status_code for r in saves(owner, pre_mortem.pk).values()} == {200}


def test_a_press_day_opened_while_a_story_save_waits_is_seen_and_refused(
    owner,
    pre_mortem,
    ready,  # noqa: F811
):
    real = views._story_from_body

    def opened_meanwhile(request):
        story = real(request)
        assert open_room(ready, pre_mortem.pk).status_code == 201
        return story

    with mock.patch.object(views, "_story_from_body", opened_meanwhile):
        response = update(owner, pre_mortem.pk, {"story": EDITED})
    assert (response.status_code, response.json()) == (409, {"error": STORY_LOCKED})
    assert PreMortem.objects.get(pk=pre_mortem.pk).name == pre_mortem.name
