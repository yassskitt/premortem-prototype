"""The owner's private debrief: the printed edition with who raised each top item, the room's
totals and counts, and the next editions' dates; and that no other surface carries the authors."""

import json

import pytest
from django.test import Client

from pressday.conftest import advance_to, post, printed
from pressday.models import Contributor, EditionItem, PressDay

from .test_api import VALID, sign_up
from .test_press_day_owner import DANA, joins, opened  # noqa: F401
from .test_proofs import open_room, ready  # noqa: F401
from .test_schedule import accepted, confirmed  # noqa: F401
from .views import NOT_PRINTED

pytestmark = pytest.mark.django_db

TOTALS = {
    "confidence": {"before": "71", "after": "52", "scale": 100, "of": 4, "shift": -19},
    "said_everything": None,
}


def debrief_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/debrief/"


def person(press_day: dict, name: str) -> Contributor:
    return Contributor.objects.get(press_day_id=press_day["id"], name=name)


@pytest.fixture
def phones(ready, opened) -> dict[str, Client]:  # noqa: F811
    """Dana, the owner, Sam and Lee joined, and the room moved on to 04."""
    joined = {
        "Dana": joins(opened, "Dana", DANA),
        "Sam": joins(opened, "Sam", "sam@example.com"),
        "Lee": joins(opened, "Lee", "lee@example.com"),
    }
    advance_to(ready, opened, "04")
    return joined


@pytest.fixture
def print_it(opened, phones) -> None:  # noqa: F811
    """Prints the edition as the close leaves it: the call, the totals, the counts, and the lead
    raised by Sam and Lee, a second item by Dana that Dana owns, and a watch-list item."""
    printed(opened)
    PressDay.objects.filter(pk=opened["id"]).update(
        owners_call="modify",
        totals=TOTALS,
        metrics={
            "notes": {"shared": 5, "deleted_unshared": 4, "already_said": 1, "after_prompt": 6},
            "new_voices": {"raised": 4, "of": 5},
        },
    )
    sam, lee, dana = (person(opened, n).id for n in ["Sam", "Lee", "Dana"])
    rows = [
        (1, "Date held over pilot evidence", "Check on Dec 15", False, "Sam", [sam, lee], False),
        (2, "Bill shock", "We accept it", True, "dana", [dana], False),
        (3, "Metering accuracy", "", False, "", [], True),
    ]
    for rank, title, fix, risk_accepted, owner, raised, watch in rows:
        EditionItem.objects.create(
            press_day_id=opened["id"],
            rank=rank,
            title=title,
            fix=fix,
            accepted=risk_accepted,
            sign="A sign" if title != "Metering accuracy" else "Drift",
            owner_name=owner,
            votes=3,
            raised_by=raised,
            watch=watch,
        )


def test_the_owner_reads_the_debrief_once_printed(owner, pre_mortem, opened, print_it):  # noqa: F811
    response = owner.get(debrief_url(pre_mortem.pk))
    assert response.status_code == 200
    sam, lee, dana = (person(opened, n).id for n in ["Sam", "Lee", "Dana"])
    items = EditionItem.objects.order_by("rank")
    assert response.json() == {
        "decision_name": "Usage-based pricing launch",
        "commitment_date": "2027-01-15",
        "press_date": "2026-12-03",
        "owner_name": "Dana",
        "call": "modify",
        "items": [
            {
                "id": items[0].id,
                "rank": 1,
                "title": "Date held over pilot evidence",
                "fix": "Check on Dec 15",
                "accepted": False,
                "sign": "A sign",
                "owner_name": "Sam",
                "watch": False,
                "raised_by": [{"id": sam, "name": "Sam"}, {"id": lee, "name": "Lee"}],
            },
            {
                "id": items[1].id,
                "rank": 2,
                "title": "Bill shock",
                "fix": "We accept it",
                "accepted": True,
                "sign": "A sign",
                "owner_name": "dana",
                "watch": False,
                "raised_by": [{"id": dana, "name": "Dana"}],
            },
            {
                "id": items[2].id,
                "rank": 3,
                "title": "Metering accuracy",
                "fix": "",
                "accepted": False,
                "sign": "Drift",
                "owner_name": "",
                "watch": True,
                "raised_by": [],
            },
        ],
        "totals": TOTALS,
        "off_the_record": 4,
        "shared": 5,
        "contributors": 3,
        "measures": {
            "after_prompt": 6,
            "new_voices": {"raised": 4, "of": 5},
            "plan_changes": 1,
        },
        "dates": {
            "follow_ups": "2026-12-04",
            "follow_up_edition": "2026-12-17",
            "go_no_go": "2027-01-01",
            "edition_day": "2027-04-01",
        },
        "follow_ups": {"sent_at": None, "late": False, "follow_up_edition": "2026-12-17"},
        "check_ins": {
            "follow_up": {"saved_at": None, "fixes": {}},
            "gonogo": {"saved_at": None, "call": None, "note": "", "signs": {}, "fixes": {}},
        },
        "edition_day": {
            "closed_at": None,
            "signs": {},
            "unpredicted": [],
            "summary": "",
            "people": [],
        },
    }


def test_two_people_with_the_same_name_are_two_entries(owner, pre_mortem, opened, print_it):  # noqa: F811
    Contributor.objects.filter(press_day_id=opened["id"], name="Lee").update(name="Sam")
    lead = owner.get(debrief_url(pre_mortem.pk)).json()["items"][0]
    assert [p["name"] for p in lead["raised_by"]] == ["Sam", "Sam"]
    assert len({p["id"] for p in lead["raised_by"]}) == 2


def test_with_the_owner_unmarked_the_account_name_stands_in(owner, pre_mortem, opened, print_it):  # noqa: F811
    PressDay.objects.filter(pk=opened["id"]).update(owner=None)
    assert owner.get(debrief_url(pre_mortem.pk)).json()["owner_name"] == "Dana"


def test_a_record_printed_before_the_prompt_count_has_none(owner, pre_mortem, opened, print_it):  # noqa: F811
    press_day = PressDay.objects.get(pk=opened["id"])
    del press_day.metrics["notes"]["after_prompt"]
    press_day.save(update_fields=["metrics"])
    measures = owner.get(debrief_url(pre_mortem.pk)).json()["measures"]
    assert measures["after_prompt"] is None


def test_before_print_the_debrief_is_refused(owner, pre_mortem, ready):  # noqa: F811
    response = owner.get(debrief_url(pre_mortem.pk))
    assert (response.status_code, response.json()) == (409, {"error": NOT_PRINTED})
    open_room(ready, pre_mortem.pk)
    response = owner.get(debrief_url(pre_mortem.pk))
    assert (response.status_code, response.json()) == (409, {"error": NOT_PRINTED})


def test_only_the_signed_in_owner_reads_it(pre_mortem, print_it, ready):  # noqa: F811
    assert Client().get(debrief_url(pre_mortem.pk)).status_code == 401
    other = Client()
    assert sign_up(other, {**VALID, "email": "other@example.com"}).status_code == 201
    assert other.get(debrief_url(pre_mortem.pk)).status_code == 404
    # The facilitator who ran it doesn't own the pre-mortem either.
    assert ready.get(debrief_url(pre_mortem.pk)).status_code == 404


def test_writes_are_not_allowed(owner, pre_mortem, print_it):  # noqa: F811
    assert post(owner, debrief_url(pre_mortem.pk), {}).status_code == 405


def test_no_other_surface_carries_who_raised_what(
    owner,
    pre_mortem,
    ready,  # noqa: F811
    opened,  # noqa: F811
    phones,
    print_it,
):
    base = f"/api/press-days/{opened['id']}"
    phone = phones["Sam"]
    edition = phone.get("/api/phone/editions/").json()["editions"][0]["id"]
    replies = {
        "console": ready.get(f"{base}/"),
        "screen": Client().get(f"/api/screen/{PressDay.objects.get().screen_token}/"),
        "phone": phone.get("/api/phone/"),
        "editions": phone.get("/api/phone/editions/"),
        "edition": phone.get(f"/api/phone/editions/{edition}/"),
        "pre-mortem": owner.get(f"/api/pre-mortems/{pre_mortem.pk}/"),
    }
    for surface, reply in replies.items():
        assert reply.status_code == 200, surface
        assert "raised_by" not in json.dumps(reply.json()), surface
    assert "raised_by" in json.dumps(owner.get(debrief_url(pre_mortem.pk)).json())


def test_a_phone_is_told_its_authors_are_kept_only_from_a_pre_mortem(ready, opened, phones):  # noqa: F811
    assert phones["Sam"].get("/api/phone/").json()["keeps_authors"] is True
    by_hand = {"decision_name": "Launch", "edition_date": "2027-04-01", "story": "We ship."}
    press_day = post(ready, "/api/press-days/", by_hand).json()
    assert (
        joins(press_day, "Kim", "kim@example.com").get("/api/phone/").json()["keeps_authors"]
        is False
    )
