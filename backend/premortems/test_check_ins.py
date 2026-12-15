"""The owner's check-ins after press day: the follow-up edition's fix statuses, and go/no-go's
signs, fixes, call and note, each kept per stage."""

import json
from datetime import UTC, date, datetime, timedelta

import pytest
from django.test import Client

from pressday.conftest import console, press_day  # noqa: F401
from pressday.models import EditionItem

from .check_ins import (
    MISSING,
    NOT_AN_OBJECT,
    NOT_IN_EDITION,
    NOTE_NOT_TEXT,
    NOTE_TOO_LONG,
    PICK_A_CALL,
    UNKNOWN_STATUS,
    gonogo_late,
)
from .models import FixStatus, PreMortem, SignCheck
from .test_api import VALID, sign_up
from .test_debrief import debrief_url, phones, print_it  # noqa: F401
from .test_press_day_owner import opened  # noqa: F401
from .test_proofs import open_room, ready  # noqa: F401
from .test_schedule import accepted, confirmed  # noqa: F401
from .views import NOT_PRINTED

pytestmark = pytest.mark.django_db

SAVED = datetime(2026, 12, 17, 9, 30, tzinfo=UTC)
GO_NO_GO = date(2027, 1, 1)


def follow_up_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/follow-up-edition/"


def go_no_go_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/go-no-go/"


def put(client: Client, url: str, payload: object, **extra):
    body = payload if isinstance(payload, str) else json.dumps(payload)
    return client.put(url, data=body, content_type="application/json", **extra)


@pytest.fixture
def items(print_it) -> dict[str, int]:  # noqa: F811
    """The printed edition's ids: the lead with a fix, an accepted risk, and a watch-list item."""
    lead, risk, watch = (i.id for i in EditionItem.objects.order_by("rank"))
    return {"lead": lead, "risk": risk, "watch": watch}


@pytest.fixture
def elsewhere(items, press_day) -> int:  # noqa: F811
    """A top item with a fix on another press day's edition."""
    other = EditionItem.objects.get(id=items["lead"])
    other.pk = None
    other.press_day_id = press_day["id"]
    other.save()
    return other.id


def all_signs(items: dict[str, int]) -> dict[str, str]:
    return {str(items["lead"]): "yes", str(items["risk"]): "early", str(items["watch"]): "no"}


def gonogo_body(items: dict[str, int], **changes) -> dict:
    return {
        "signs": all_signs(items),
        "fixes": {str(items["lead"]): "under_way"},
        "call": "modify",
        "note": "Pilot data now reviewed weekly by finance",
        **changes,
    }


def statuses(model, stage: str) -> dict[int, str]:
    return dict(model.objects.filter(stage=stage).values_list("edition_item_id", "status"))


def test_the_follow_up_edition_saves_each_fix(owner, pre_mortem, items, at):
    at.return_value = SAVED
    response = put(owner, follow_up_url(pre_mortem.pk), {"fixes": {str(items["lead"]): "done"}})
    assert response.status_code == 200
    body = response.json()
    assert body["check_ins"]["follow_up"] == {
        "saved_at": SAVED.isoformat(),
        "fixes": {str(items["lead"]): "done"},
    }
    assert body == owner.get(debrief_url(pre_mortem.pk)).json()
    assert statuses(FixStatus, "follow_up") == {items["lead"]: "done"}
    assert PreMortem.objects.get().follow_up_saved_at == SAVED


def test_saving_the_follow_up_edition_again_replaces_it(owner, pre_mortem, items):
    put(owner, follow_up_url(pre_mortem.pk), {"fixes": {str(items["lead"]): "not_started"}})
    put(owner, follow_up_url(pre_mortem.pk), {"fixes": {str(items["lead"]): "under_way"}})
    assert statuses(FixStatus, "follow_up") == {items["lead"]: "under_way"}


@pytest.mark.parametrize(
    ("fixes", "error"),
    [
        (None, NOT_AN_OBJECT.format(name="fixes")),
        ([], NOT_AN_OBJECT.format(name="fixes")),
        ({}, MISSING.format(name="fixes")),
        ({"lead": "sideways"}, UNKNOWN_STATUS.format(name="fixes")),
        ({"lead": "done", "watch": "done"}, "watch"),
        ({"lead": "done", "risk": "done"}, "risk"),
        ({"lead": "done", "elsewhere": "done"}, "elsewhere"),
        ({"lead": "done", "one": "done"}, "one"),
        ({"lead": "done", "²": "done"}, "²"),
    ],
)
def test_the_follow_up_edition_refuses_anything_but_a_status_for_each_fix(
    owner, pre_mortem, items, elsewhere, fixes, error
):
    ids = {**{k: str(v) for k, v in items.items()}, "elsewhere": str(elsewhere)}
    body = (
        {"fixes": {ids.get(k, k): v for k, v in fixes.items()}}
        if isinstance(fixes, dict)
        else {"fixes": fixes}
    )
    response = put(owner, follow_up_url(pre_mortem.pk), body)
    if error in ids or error in ("one", "²"):
        error = NOT_IN_EDITION.format(name="fixes", key=ids.get(error, error))
    assert (response.status_code, response.json()) == (400, {"error": error})
    assert not FixStatus.objects.exists()
    assert PreMortem.objects.get().follow_up_saved_at is None


def test_with_every_top_item_an_accepted_risk_there_is_nothing_to_mark(owner, pre_mortem, items):
    EditionItem.objects.filter(id=items["lead"]).update(accepted=True)
    response = put(owner, follow_up_url(pre_mortem.pk), {"fixes": {}})
    assert response.status_code == 200
    assert response.json()["check_ins"]["follow_up"]["fixes"] == {}
    assert PreMortem.objects.get().follow_up_saved_at is not None


def test_go_no_go_saves_signs_fixes_call_and_note(owner, pre_mortem, items, at):
    at.return_value = SAVED
    response = put(owner, go_no_go_url(pre_mortem.pk), gonogo_body(items))
    assert response.status_code == 200
    assert response.json()["check_ins"]["gonogo"] == {
        "saved_at": SAVED.isoformat(),
        "call": "modify",
        "note": "Pilot data now reviewed weekly by finance",
        "signs": all_signs(items),
        "fixes": {str(items["lead"]): "under_way"},
    }
    assert statuses(SignCheck, "gonogo") == {
        items["lead"]: "yes",
        items["risk"]: "early",
        items["watch"]: "no",
    }


def test_go_no_go_leaves_the_follow_up_edition_as_it_was(owner, pre_mortem, items, at):
    at.return_value = SAVED
    put(owner, follow_up_url(pre_mortem.pk), {"fixes": {str(items["lead"]): "not_started"}})
    at.return_value = SAVED + timedelta(hours=1)
    body = put(owner, go_no_go_url(pre_mortem.pk), gonogo_body(items)).json()["check_ins"]
    assert body["follow_up"] == {
        "saved_at": SAVED.isoformat(),
        "fixes": {str(items["lead"]): "not_started"},
    }
    assert statuses(FixStatus, "follow_up") == {items["lead"]: "not_started"}
    assert statuses(FixStatus, "gonogo") == {items["lead"]: "under_way"}


def test_saving_go_no_go_again_replaces_it(owner, pre_mortem, items):
    put(owner, go_no_go_url(pre_mortem.pk), gonogo_body(items))
    again = gonogo_body(
        items,
        signs={str(items["lead"]): "partly", str(items["risk"]): "no", str(items["watch"]): "no"},
        fixes={str(items["lead"]): "done"},
        call="pause",
        note="",
    )
    assert put(owner, go_no_go_url(pre_mortem.pk), again).status_code == 200
    assert statuses(SignCheck, "gonogo")[items["lead"]] == "partly"
    assert statuses(FixStatus, "gonogo") == {items["lead"]: "done"}
    saved = PreMortem.objects.get()
    assert (saved.gonogo_call, saved.gonogo_note) == ("pause", "")


@pytest.mark.parametrize(
    ("changes", "error"),
    [
        ({"call": None}, PICK_A_CALL),
        ({"call": "proceed"}, PICK_A_CALL),
        ({"note": "x" * 1001}, NOTE_TOO_LONG),
        ({"note": 7}, NOTE_NOT_TEXT),
        ({"signs": None}, NOT_AN_OBJECT.format(name="signs")),
        ({"signs": {}}, MISSING.format(name="signs")),
        ({"signs": "watch-missing"}, MISSING.format(name="signs")),
        ({"signs": "unknown"}, UNKNOWN_STATUS.format(name="signs")),
        ({"fixes": {}}, MISSING.format(name="fixes")),
        ({"fixes": "watch"}, "watch"),
        ({"fixes": "unknown"}, UNKNOWN_STATUS.format(name="fixes")),
    ],
)
def test_go_no_go_refuses_bad_input(owner, pre_mortem, items, changes, error):
    lead, risk, watch = (str(items[k]) for k in ["lead", "risk", "watch"])
    shapes = {
        "watch-missing": {lead: "yes", risk: "no"},
        "unknown": {lead: "maybe", risk: "no", watch: "no"},
        "watch": {lead: "done", watch: "done"},
    }
    if changes.get("fixes") == "unknown":
        changes = {"fixes": {lead: "finished"}}
    changes = {k: shapes.get(v, v) if isinstance(v, str) else v for k, v in changes.items()}
    if error == "watch":
        error = NOT_IN_EDITION.format(name="fixes", key=watch)
    response = put(owner, go_no_go_url(pre_mortem.pk), gonogo_body(items, **changes))
    assert (response.status_code, response.json()) == (400, {"error": error})
    assert not SignCheck.objects.exists()
    assert not FixStatus.objects.exists()
    assert PreMortem.objects.get().gonogo_saved_at is None


def test_the_note_is_trimmed_and_may_be_left_out(owner, pre_mortem, items):
    body = gonogo_body(items)
    del body["note"]
    assert put(owner, go_no_go_url(pre_mortem.pk), body).status_code == 200
    assert PreMortem.objects.get().gonogo_note == ""
    body["note"] = "  " + "x" * 1000 + "  "
    assert put(owner, go_no_go_url(pre_mortem.pk), body).status_code == 200
    assert PreMortem.objects.get().gonogo_note == "x" * 1000


@pytest.mark.parametrize("url", [follow_up_url, go_no_go_url])
def test_a_body_that_is_not_an_object_is_refused(owner, pre_mortem, items, url):
    response = put(owner, url(pre_mortem.pk), "[1]")
    assert (response.status_code, response.json()) == (400, {"error": "body must be a JSON object"})


@pytest.mark.parametrize("url", [follow_up_url, go_no_go_url])
def test_before_print_the_check_ins_are_refused(owner, pre_mortem, ready, url):  # noqa: F811
    response = put(owner, url(pre_mortem.pk), {"fixes": {}})
    assert (response.status_code, response.json()) == (409, {"error": NOT_PRINTED})
    open_room(ready, pre_mortem.pk)
    response = put(owner, url(pre_mortem.pk), {"fixes": {}})
    assert (response.status_code, response.json()) == (409, {"error": NOT_PRINTED})


@pytest.mark.parametrize("url", [follow_up_url, go_no_go_url])
def test_only_the_signed_in_owner_saves_them(pre_mortem, ready, items, url):  # noqa: F811
    body = gonogo_body(items)
    assert put(Client(), url(pre_mortem.pk), body).status_code == 401
    other = Client()
    assert sign_up(other, {**VALID, "email": "other@example.com"}).status_code == 201
    assert put(other, url(pre_mortem.pk), body).status_code == 404
    assert put(ready, url(pre_mortem.pk), body).status_code == 404
    assert not FixStatus.objects.exists()


@pytest.mark.parametrize("url", [follow_up_url, go_no_go_url])
def test_saving_needs_the_csrf_token(pre_mortem, items, url):
    strict = Client(enforce_csrf_checks=True)
    strict.force_login(pre_mortem.owner)
    body = gonogo_body(items)
    assert put(strict, url(pre_mortem.pk), body).status_code == 403
    token = strict.get("/api/csrf/").cookies["csrftoken"].value
    assert put(strict, url(pre_mortem.pk), body, HTTP_X_CSRFTOKEN=token).status_code == 200


@pytest.mark.parametrize("url", [follow_up_url, go_no_go_url])
def test_only_put_is_allowed(owner, pre_mortem, items, url):
    assert owner.get(url(pre_mortem.pk)).status_code == 405
    assert owner.post(url(pre_mortem.pk)).status_code == 405


@pytest.mark.parametrize(
    ("today", "late"),
    [(GO_NO_GO, False), (GO_NO_GO + timedelta(days=1), True)],
)
def test_go_no_go_is_late_once_its_day_has_ended_unsaved(today, late):
    assert gonogo_late(GO_NO_GO, None, today) is late
    assert gonogo_late(GO_NO_GO, SAVED, today) is False


def check_ins_on_home(owner: Client, pk: int) -> dict:
    return owner.get(f"/api/pre-mortems/{pk}/").json()["pre_mortem"]["press_day"]["check_ins"]


def test_the_home_shows_each_check_in_saved_or_due(owner, pre_mortem, items, today, at):
    today.return_value = GO_NO_GO + timedelta(days=20)
    assert check_ins_on_home(owner, pre_mortem.pk) == {
        "follow_up_edition": "2026-12-17",
        "follow_up_saved_at": None,
        "go_no_go": "2027-01-01",
        "gonogo_saved_at": None,
        "gonogo_call": None,
        "gonogo_late": True,
        "edition_day": "2027-04-01",
        "closed_at": None,
    }
    at.return_value = SAVED
    put(owner, follow_up_url(pre_mortem.pk), {"fixes": {str(items["lead"]): "done"}})
    # Past the commitment date, go/no-go still saves.
    late = put(owner, go_no_go_url(pre_mortem.pk), gonogo_body(items, call="pause"))
    assert late.status_code == 200
    home = check_ins_on_home(owner, pre_mortem.pk)
    assert home["follow_up_saved_at"] == SAVED.isoformat()
    assert (home["gonogo_saved_at"], home["gonogo_call"], home["gonogo_late"]) == (
        SAVED.isoformat(),
        "pause",
        False,
    )


@pytest.mark.parametrize("url", [follow_up_url, go_no_go_url])
def test_an_item_id_too_long_to_be_one_is_refused(owner, pre_mortem, items, url):
    key = "9" * 5000
    body = gonogo_body(items, fixes={str(items["lead"]): "done", key: "done"})
    response = put(owner, url(pre_mortem.pk), body)
    error = NOT_IN_EDITION.format(name="fixes", key=key)
    assert (response.status_code, response.json()) == (400, {"error": error})
