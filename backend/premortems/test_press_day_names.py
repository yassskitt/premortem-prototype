"""Who owns the plan and who runs the session, named on the shared screen and the phones of a press
day opened from a pre-mortem; and anyone who joined without being on the owner's room list,
flagged on the console until the facilitator admits them."""

import pytest
from django.test import Client
from django.utils import timezone

from pressday.conftest import advance_to, facilitator_client, post, printed
from pressday.models import Contributor
from pressday.views.joining import is_listed

from .models import PreMortem
from .test_press_day_owner import DANA, joins, mark, opened  # noqa: F401
from .test_proofs import ready  # noqa: F401
from .test_schedule import LOCK, accepted, confirmed, lock  # noqa: F401

pytestmark = pytest.mark.django_db

BY_HAND = {"decision_name": "Launch", "edition_date": "2027-04-01", "story": "We ship."}


def screen(press_day: dict) -> dict:
    return Client().get(f"/api{press_day['screen_url']}").json()


def console(client: Client, press_day: dict) -> dict:
    return client.get(f"/api/press-days/{press_day['id']}/").json()


def unlisted(client: Client, press_day: dict) -> list[str]:
    return [c["name"] for c in console(client, press_day)["contributors"] if c["unlisted"]]


def admit(client: Client, press_day: dict, contributor_id: int):
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/admit/"
    return post(client, url)


def seat_of(press_day: dict, name: str) -> int:
    return Contributor.objects.get(press_day_id=press_day["id"], name=name).id


# The names on the screen and the phones.


def test_the_screen_and_phones_name_the_plans_owner_and_the_facilitator(opened):  # noqa: F811
    sam = joins(opened, "Sam", "sam@example.com")
    assert screen(opened)["plan_owner_name"] == "Dana Ortiz"
    assert screen(opened)["facilitator_name"] == "Kitt Morgan"
    phone = sam.get("/api/phone/").json()
    assert (phone["plan_owner_name"], phone["facilitator_name"]) == ("Dana Ortiz", "Kitt Morgan")


def test_the_phone_says_whether_the_owner_agreed_to_the_pledge(opened):  # noqa: F811
    sam = joins(opened, "Sam", "sam@example.com")
    assert sam.get("/api/phone/").json()["owner_pledged"] is False
    PreMortem.objects.update(pledged_at=timezone.now())
    assert sam.get("/api/phone/").json()["owner_pledged"] is True


def test_a_press_day_made_by_hand_names_no_one(ready):  # noqa: F811
    press_day = post(ready, "/api/press-days/", BY_HAND).json()
    phone = joins(press_day, "Sam", "sam@example.com").get("/api/phone/").json()
    names = {"plan_owner_name": None, "facilitator_name": None}
    assert {k: screen(press_day)[k] for k in names} == names
    assert {k: phone[k] for k in names} == names
    assert phone["owner_pledged"] is False


@pytest.mark.parametrize("phase", ["02", "03", "04"])
def test_the_screen_names_only_the_plans_owner_whoever_is_here(ready, opened, phase):  # noqa: F811
    joins(opened, "Dana", DANA)
    joins(opened, "Sam", "sam@example.com")
    advance_to(ready, opened, phase)
    response = Client().get(f"/api{opened['screen_url']}")
    state = response.json()
    assert state["plan_owner_name"] == "Dana Ortiz"
    assert b"Sam" not in response.content
    assert response.content.count(b"Dana") == 1


# Matching joiners against the room list.


@pytest.mark.parametrize(
    ("name", "listed"),
    [
        ("Sam Lee", True),
        ("sam lee", True),
        ("  SAM  ", True),
        ("Priya", True),
        ("Priya K.", True),
        ("Marcus Bellamy", True),
        ("Chris W.", False),
        ("Lee", False),
        ("Samuel", False),
    ],
)
def test_a_joiner_is_listed_by_full_name_or_first_word(name, listed):
    assert is_listed(name, ["Sam Lee", "Priya Raman", "Marcus Bell"]) is listed


# The console's arrivals.


def test_the_console_flags_only_who_is_not_on_the_room_list(ready, opened):  # noqa: F811
    joins(opened, "Sam", "sam@example.com")
    joins(opened, "priya", "priya@example.com")
    joins(opened, "Chris W.", "chris@example.com")
    assert unlisted(ready, opened) == ["Chris W."]


def test_the_owner_is_never_flagged(ready, opened):  # noqa: F811
    joins(opened, "D. Ortiz", DANA)
    joins(opened, "Jo", "jo@example.com")
    assert unlisted(ready, opened) == ["Jo"]
    assert mark(ready, opened, "Jo").status_code == 200
    assert unlisted(ready, opened) == []


def test_a_press_day_made_by_hand_flags_no_one(ready):  # noqa: F811
    press_day = post(ready, "/api/press-days/", BY_HAND).json()
    joins(press_day, "Chris W.", "chris@example.com")
    assert unlisted(ready, press_day) == []


def test_admitting_clears_the_flag(ready, opened):  # noqa: F811
    joins(opened, "Chris W.", "chris@example.com")
    joins(opened, "Ann", "ann@example.com")
    response = admit(ready, opened, seat_of(opened, "Chris W."))
    assert response.status_code == 200
    assert [c["name"] for c in response.json()["contributors"] if c["unlisted"]] == ["Ann"]
    assert unlisted(ready, opened) == ["Ann"]


def test_admitting_another_press_days_contributor_is_not_found(ready, opened):  # noqa: F811
    other = post(ready, "/api/press-days/", BY_HAND).json()
    joins(other, "Chris W.", "chris@example.com")
    response = admit(ready, opened, seat_of(other, "Chris W."))
    assert (response.status_code, response.json()) == (404, {"error": "not found"})
    stranger = facilitator_client("stranger")
    assert admit(stranger, opened, seat_of(other, "Chris W.")).status_code == 404


def test_admitting_after_print_is_refused(ready, opened):  # noqa: F811
    joins(opened, "Chris W.", "chris@example.com")
    chris = seat_of(opened, "Chris W.")
    printed(opened)
    assert admit(ready, opened, chris).status_code == 409
    assert unlisted(ready, opened) == []
