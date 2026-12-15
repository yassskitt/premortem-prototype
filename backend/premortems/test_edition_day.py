"""Edition day: the owner marks each sign to watch, notes what nobody predicted, sees who raised
the pieces that came true, and closes the story."""

import json
from datetime import UTC, datetime, timedelta

import pytest
from django.test import Client

from pressday.conftest import console, press_day  # noqa: F401
from pressday.models import Contributor, EditionItem, PressDay

from .check_ins import CLOSED, NOT_IN_EDITION, UNKNOWN_STATUS
from .edition_day import (
    NOTE_TOO_LONG,
    NOTES_NOT_TEXT,
    SUMMARY_NOT_TEXT,
    SUMMARY_TOO_LONG,
    TOO_MANY_UNPREDICTED,
    UNPREDICTED_NOT_A_LIST,
    UNPREDICTED_TOO_LONG,
)
from .models import PreMortem, SignCheck
from .test_api import VALID, sign_up
from .test_check_ins import elsewhere, follow_up_url, go_no_go_url, gonogo_body, items, put  # noqa: F401
from .test_debrief import debrief_url, person, phones, print_it  # noqa: F401
from .test_press_day_owner import opened  # noqa: F401
from .test_proofs import open_room, ready  # noqa: F401
from .test_schedule import accepted, confirmed  # noqa: F401
from .views import NOT_PRINTED

pytestmark = pytest.mark.django_db

SEEN = "Sales previewed the date to 3 accounts."
CLOSED_AT = datetime(2026, 12, 20, 16, 0, tzinfo=UTC)


def url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/edition-day/"


def finish_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/edition-day/finish/"


def body(ids: dict[str, int], **changes) -> dict:
    """The lead came true with a note, the watch-list item partly; the accepted risk unanswered."""
    return {
        "signs": {str(ids["lead"]): "yes", str(ids["watch"]): "partly"},
        "notes": {str(ids["lead"]): f"  {SEEN}  "},
        "unpredicted": ["A partner double-counted usage", "  "],
        "summary": "  Mostly as feared.  ",
        **changes,
    }


def checks() -> dict[int, tuple[str, str]]:
    rows = SignCheck.objects.filter(stage="edition_day")
    return {r.edition_item_id: (r.status, r.note) for r in rows}


def test_saving_keeps_the_answers_so_far_and_answers_with_them(owner, pre_mortem, items, opened):  # noqa: F811
    response = put(owner, url(pre_mortem.pk), body(items))
    assert response.status_code == 200
    sam, lee = (person(opened, n).id for n in ["Sam", "Lee"])
    assert response.json() == {
        "closed_at": None,
        "signs": {
            str(items["lead"]): {
                "status": "yes",
                "note": "Sales previewed the date to 3 accounts.",
            },
            str(items["watch"]): {"status": "partly", "note": ""},
        },
        "unpredicted": ["A partner double-counted usage"],
        "summary": "Mostly as feared.",
        "people": [
            {"id": sam, "name": "Sam", "items": [items["lead"]]},
            {"id": lee, "name": "Lee", "items": [items["lead"]]},
        ],
    }
    assert owner.get(url(pre_mortem.pk)).json() == response.json()
    assert owner.get(debrief_url(pre_mortem.pk)).json()["edition_day"] == response.json()
    assert checks() == {
        items["lead"]: ("yes", SEEN),
        items["watch"]: ("partly", ""),
    }


def test_saving_again_replaces_the_answers(owner, pre_mortem, items):  # noqa: F811
    put(owner, url(pre_mortem.pk), body(items))
    again = {"signs": {str(items["risk"]): "no"}, "unpredicted": [], "summary": ""}
    assert put(owner, url(pre_mortem.pk), again).status_code == 200
    assert checks() == {items["risk"]: ("no", "")}
    saved = PreMortem.objects.get(pk=pre_mortem.pk)
    assert (saved.unpredicted, saved.edition_day_summary) == ([], "")


def test_go_no_go_signs_stay_as_they_were(owner, pre_mortem, items):  # noqa: F811
    SignCheck.objects.create(
        pre_mortem=pre_mortem, edition_item_id=items["lead"], stage="gonogo", status="early"
    )
    put(owner, url(pre_mortem.pk), body(items))
    assert SignCheck.objects.get(stage="gonogo").status == "early"


@pytest.mark.parametrize(
    ("people_marked", "expected"),
    [
        ({"lead": "partly", "risk": "yes"}, ["Sam", "Lee", "Dana"]),
        ({"lead": "no", "risk": "early"}, []),
        ({"watch": "yes"}, []),
    ],
)
def test_people_are_those_who_raised_a_top_item_that_came_true(
    owner,
    pre_mortem,
    items,  # noqa: F811
    people_marked,
    expected,
):
    signs = {str(items[k]): v for k, v in people_marked.items()}
    reply = put(owner, url(pre_mortem.pk), {"signs": signs}).json()
    assert [p["name"] for p in reply["people"]] == expected


def test_one_person_behind_two_items_is_one_entry_and_namesakes_stay_two(
    owner,
    pre_mortem,
    items,  # noqa: F811
    opened,  # noqa: F811
):
    sam, lee = (person(opened, n).id for n in ["Sam", "Lee"])
    EditionItem.objects.filter(id=items["risk"]).update(raised_by=[sam])
    Contributor.objects.filter(id=lee).update(name="Sam")
    signs = {str(items["lead"]): "yes", str(items["risk"]): "partly"}
    reply = put(owner, url(pre_mortem.pk), {"signs": signs}).json()
    assert reply["people"] == [
        {"id": sam, "name": "Sam", "items": [items["lead"], items["risk"]]},
        {"id": lee, "name": "Sam", "items": [items["lead"]]},
    ]


@pytest.mark.parametrize(
    ("changes", "error"),
    [
        ({"signs": None}, "signs must map each item's id to a status"),
        ({"signs": {"lead": "maybe"}}, UNKNOWN_STATUS.format(name="signs")),
        ({"signs": {"elsewhere": "yes"}}, "elsewhere"),
        ({"notes": []}, NOTES_NOT_TEXT),
        ({"notes": {"lead": 7}}, NOTES_NOT_TEXT),
        ({"notes": {"risk": "Seen"}}, "risk"),
        ({"notes": {"lead": "x" * 281}}, NOTE_TOO_LONG),
        ({"unpredicted": "one"}, UNPREDICTED_NOT_A_LIST),
        ({"unpredicted": [1]}, UNPREDICTED_NOT_A_LIST),
        ({"unpredicted": ["x"] * 11}, TOO_MANY_UNPREDICTED),
        ({"unpredicted": ["x" * 281]}, UNPREDICTED_TOO_LONG),
        ({"summary": None}, SUMMARY_NOT_TEXT),
        ({"summary": "x" * 1001}, SUMMARY_TOO_LONG),
    ],
)
def test_bad_input_is_refused(owner, pre_mortem, items, elsewhere, changes, error):  # noqa: F811
    ids = {**{k: str(v) for k, v in items.items()}, "elsewhere": str(elsewhere)}
    changes = {
        k: {ids.get(i, i): s for i, s in v.items()} if isinstance(v, dict) else v
        for k, v in changes.items()
    }
    if error == "elsewhere":
        error = NOT_IN_EDITION.format(name="signs", key=ids["elsewhere"])
    if error == "risk":
        error = NOT_IN_EDITION.format(name="notes", key=ids["risk"])
    response = put(owner, url(pre_mortem.pk), body(items, **changes))
    assert (response.status_code, response.json()) == (400, {"error": error})
    assert not SignCheck.objects.exists()
    assert PreMortem.objects.get(pk=pre_mortem.pk).unpredicted == []


def test_a_body_that_is_not_an_object_is_refused(owner, pre_mortem, items):  # noqa: F811
    response = put(owner, url(pre_mortem.pk), "[1]")
    assert (response.status_code, response.json()) == (400, {"error": "body must be a JSON object"})


def test_ten_unpredicted_and_full_length_lines_are_kept(owner, pre_mortem, items):  # noqa: F811
    full = body(items, unpredicted=["x" * 280] * 10, summary="x" * 1000)
    full["notes"] = {str(items["lead"]): "x" * 280}
    assert put(owner, url(pre_mortem.pk), full).status_code == 200


def test_finishing_closes_the_story_once(owner, pre_mortem, items, at):  # noqa: F811
    put(owner, url(pre_mortem.pk), body(items))
    at.return_value = CLOSED_AT
    response = owner.post(finish_url(pre_mortem.pk))
    assert response.status_code == 200
    assert response.json()["closed_at"] == CLOSED_AT.isoformat()
    assert response.json()["signs"][str(items["lead"])]["status"] == "yes"
    at.return_value = CLOSED_AT + timedelta(days=1)
    again = owner.post(finish_url(pre_mortem.pk))
    assert (again.status_code, again.json()) == (409, {"error": CLOSED})
    assert PreMortem.objects.get(pk=pre_mortem.pk).closed_at == CLOSED_AT


def test_after_closing_saves_are_refused_and_the_answers_stay(owner, pre_mortem, items):  # noqa: F811
    put(owner, url(pre_mortem.pk), body(items))
    owner.post(finish_url(pre_mortem.pk))
    response = put(owner, url(pre_mortem.pk), {"signs": {str(items["lead"]): "no"}})
    assert (response.status_code, response.json()) == (409, {"error": CLOSED})
    assert checks()[items["lead"]][0] == "yes"
    assert owner.get(url(pre_mortem.pk)).status_code == 200


def test_the_home_shows_when_the_story_closed(owner, pre_mortem, items, at):  # noqa: F811
    at.return_value = CLOSED_AT
    owner.post(finish_url(pre_mortem.pk))
    home = owner.get(f"/api/pre-mortems/{pre_mortem.pk}/").json()["pre_mortem"]["press_day"]
    assert home["check_ins"]["closed_at"] == CLOSED_AT.isoformat()


def test_before_print_edition_day_is_refused(owner, pre_mortem, ready):  # noqa: F811
    open_room(ready, pre_mortem.pk)
    for reply in [
        owner.get(url(pre_mortem.pk)),
        put(owner, url(pre_mortem.pk), {"signs": {}}),
        owner.post(finish_url(pre_mortem.pk)),
    ]:
        assert (reply.status_code, reply.json()) == (409, {"error": NOT_PRINTED})
    assert PreMortem.objects.get(pk=pre_mortem.pk).closed_at is None


def test_only_the_signed_in_owner_reads_and_writes_it(pre_mortem, ready, items):  # noqa: F811
    other = Client()
    assert sign_up(other, {**VALID, "email": "other@example.com"}).status_code == 201
    for client, status in [(Client(), 401), (other, 404), (ready, 404)]:
        assert client.get(url(pre_mortem.pk)).status_code == status
        assert put(client, url(pre_mortem.pk), body(items)).status_code == status
        assert client.post(finish_url(pre_mortem.pk)).status_code == status
    assert not SignCheck.objects.exists()
    assert PreMortem.objects.get(pk=pre_mortem.pk).closed_at is None


def test_writes_need_the_csrf_token(pre_mortem, items):  # noqa: F811
    strict = Client(enforce_csrf_checks=True)
    strict.force_login(pre_mortem.owner)
    assert put(strict, url(pre_mortem.pk), body(items)).status_code == 403
    assert strict.post(finish_url(pre_mortem.pk)).status_code == 403
    token = strict.get("/api/csrf/").cookies["csrftoken"].value
    assert put(strict, url(pre_mortem.pk), body(items), HTTP_X_CSRFTOKEN=token).status_code == 200
    assert strict.post(finish_url(pre_mortem.pk), HTTP_X_CSRFTOKEN=token).status_code == 200


def test_only_the_methods_it_answers_are_allowed(owner, pre_mortem, items):  # noqa: F811
    assert owner.post(url(pre_mortem.pk)).status_code == 405
    assert owner.get(finish_url(pre_mortem.pk)).status_code == 405


def test_no_other_surface_carries_the_people(
    owner,
    pre_mortem,
    items,  # noqa: F811
    ready,  # noqa: F811
    opened,  # noqa: F811
    phones,  # noqa: F811
):
    put(owner, url(pre_mortem.pk), body(items))
    phone = phones["Sam"]
    replies = {
        "console": ready.get(f"/api/press-days/{opened['id']}/"),
        "screen": Client().get(f"/api/screen/{PressDay.objects.get().screen_token}/"),
        "phone": phone.get("/api/phone/"),
        "editions": phone.get("/api/phone/editions/"),
        "facilitating": ready.get("/api/facilitating/"),
        "pre-mortem": owner.get(f"/api/pre-mortems/{pre_mortem.pk}/"),
    }
    for surface, reply in replies.items():
        assert reply.status_code == 200, surface
        text = json.dumps(reply.json())
        assert '"people"' not in text and "raised_by" not in text, surface


def test_after_closing_the_check_ins_are_refused_too(owner, pre_mortem, items):  # noqa: F811
    owner.post(finish_url(pre_mortem.pk))
    for url in [follow_up_url, go_no_go_url]:
        response = put(owner, url(pre_mortem.pk), gonogo_body(items))
        assert (response.status_code, response.json()) == (409, {"error": CLOSED})
    assert not SignCheck.objects.exists()
