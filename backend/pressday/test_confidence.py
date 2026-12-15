import json
from unittest import mock

import pytest
from django.test import Client

from .conftest import STATE_FIELDS, add, advance_to, join, keys, post, seal
from .models import BoardItem, Contributor, Note, Seat, Session
from .views import actions

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def test_confidence_is_sealed_on_the_contributor(ana):
    response = seal(ana, {"confidence": 65})
    assert response.status_code == 201
    assert response.json()["confidence_sealed"] is True
    assert Seat.objects.get().confidence == 65
    assert ana.get("/api/phone/").json()["confidence_sealed"] is True


@pytest.mark.parametrize("value", [0, 100, 73])
def test_confidence_accepts_any_whole_percent(ana, value):
    assert seal(ana, {"confidence": value}).status_code == 201


@pytest.mark.parametrize(
    "payload",
    [
        {"confidence": True},
        {"confidence": 3.5},
        {"confidence": 70.0},
        {"confidence": "70"},
        {"confidence": -5},
        {"confidence": 101},
        {"confidence": None},
        {},
        [],
    ],
)
def test_confidence_refuses_anything_but_a_whole_number_from_0_to_100(ana, payload):
    response = seal(ana, payload)
    assert response.status_code == 400
    assert response.json() == {"error": "confidence must be a whole number from 0 to 100"}
    assert Seat.objects.get().confidence is None


def test_a_second_confidence_answer_is_refused(ana):
    seal(ana, {"confidence": 40})
    assert seal(ana, {"confidence": 10}).status_code == 409
    assert Seat.objects.get().confidence == 40


def test_confidence_outside_02_is_refused(console, press_day, ana):
    advance_to(console, press_day, "03")
    refused = seal(ana, {"confidence": 4})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Confidence is asked only before the press day starts."}
    assert Seat.objects.get().confidence is None


def test_confidence_checks_input_before_phase(console, press_day, ana):
    advance_to(console, press_day, "03")
    assert seal(ana, {"confidence": 101}).status_code == 400


def test_confidence_that_loses_a_race_with_an_advance_is_refused(press_day, ana):
    """The advance lands after this request has read the press day."""
    real_confidence = actions._confidence

    def advance_first(value):
        Session.objects.update(phase="03")
        return real_confidence(value)

    with mock.patch.object(actions, "_confidence", advance_first):
        assert seal(ana, {"confidence": 4}).status_code == 409
    assert Seat.objects.get().confidence is None


def test_the_console_counts_sealed_answers_of_those_who_joined_in_02(console, press_day, ana):
    ben = Client()
    join(ben, press_day["join_code"], "Ben")
    seal(ana, {"confidence": 20})
    state = console.get(f"/api/press-days/{press_day['id']}/").json()
    assert (state["confidence_sealed"], state["confidence_expected"]) == (1, 2)

    advance_to(console, press_day, "03")
    join(Client(), press_day["join_code"], "Cy")
    ben_id = Contributor.objects.get(name="Ben").id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{ben_id}/remove/")
    state = console.get(f"/api/press-days/{press_day['id']}/").json()
    assert (state["confidence_sealed"], state["confidence_expected"]) == (1, 1)


def test_each_phone_sees_the_consoles_confidence_count_only_in_02(console, press_day, ana):
    ben, cy, dee = Client(), Client(), Client()
    join(ben, press_day["join_code"], "Ben")
    join(cy, press_day["join_code"], "Cy")
    join(dee, press_day["join_code"], "Dee")
    seal(ana, {"confidence": 20})
    seal(ben, {"confidence": 90})
    dee_id = Contributor.objects.get(name="Dee").id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{dee_id}/remove/")
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    expected = {"in": 2, "of": 3}
    assert (console_state["confidence_sealed"], console_state["confidence_expected"]) == (2, 3)
    for phone in (ana, ben, cy):
        assert phone.get("/api/phone/").json()["confidence_count"] == expected

    advance_to(console, press_day, "03")
    assert ana.get("/api/phone/").json()["confidence_count"] is None


# And from 05, the sharing round, where names and shared pieces are on the record.
SHARED_ROUND_FIELDS = {"order", "speaker", "pass", "turn", "chosen", "piece", "over", "pieces"}
ROUND_FIELDS = {
    "console": SHARED_ROUND_FIELDS | {"also_said", "passes_in_a_row", "round_ends_at", "last_pass"},
    "screen": SHARED_ROUND_FIELDS | {"also_said"},
    "phone": SHARED_ROUND_FIELDS | {"speaker_id"},
}


# And from 06b to 10 before print, each phase adding to the one before it.
_ADDED_IN = {
    "06b": {
        "console": {"items", "title", "pieces", "version", "questions"},
        "screen": {"items", "title", "pieces", "version"},
        "phone": set(),
    },
    "07": {
        "console": {"due", "in", "of", "results", "revealed", "revote", "tie", "top", "voted",
                    "watch"},
        "screen": {"due", "in", "of", "results", "revealed", "revote", "tie", "top", "watch"},
        "phone": {"due", "items", "mine", "results", "revealed", "revote", "tie", "top", "watch",
                  "title"},
    },
    "08": {
        "console": {"accepted", "fix", "missing", "sign", "tied", "votes", "working", "owner_id"},
        "screen": {"accepted", "fix", "missing", "sign", "tied", "votes", "working"},
        "phone": {"accepted", "fix", "missing", "sign", "tied", "votes", "working", "item"},
    },
    "10": {
        "console": {"call", "printed", "totals", "owner_name", "call_made", "confidence_in",
                    "confidence_of", "said_in", "said_of"},
        "screen": {"call", "printed", "totals", "owner_name"},
        "phone": {"call", "printed", "totals", "owner_name", "ask_confidence", "said_sealed",
                  "call_made"},
    },
}  # fmt: skip


def _later_fields() -> dict[str, dict[str, set[str]]]:
    later: dict[str, dict[str, set[str]]] = {"05": ROUND_FIELDS}
    previous = ROUND_FIELDS
    for phase, added in _ADDED_IN.items():
        previous = {surface: previous[surface] | added[surface] for surface in previous}
        later[phase] = previous
    return later


LATER_FIELDS = _later_fields()


def test_no_state_endpoint_shows_another_persons_confidence_or_unshared_notes(
    console, press_day, clock
):
    ana, ben = Client(), Client()
    join(ana, press_day["join_code"], "Ana")
    join(ben, press_day["join_code"], "Ben")
    ben_id = Contributor.objects.get(name="Ben").id
    post(console, f"/api/press-days/{press_day['id']}/owner/", {"contributor": ben_id})
    seal(ana, {"confidence": 85})
    seal(ben, {"confidence": 35})

    def state_endpoints() -> dict[str, object]:
        return {
            "list": console.get("/api/press-days/").json(),
            "console": console.get(f"/api/press-days/{press_day['id']}/").json(),
            "screen": Client().get(f"/api{press_day['screen_url']}").json(),
            "ben's phone": ben.get("/api/phone/").json(),
            "ana's phone": ana.get("/api/phone/").json(),
        }

    for phase in ["02", "03", "04", "05", "06b", "07", "08", "10"]:
        if phase == "08":
            # Everyone votes for the one item, so the reveal can settle it.
            item = BoardItem.objects.get().id
            for phone in (ana, ben):
                post(phone, "/api/phone/votes/", {"votes": {str(item): 2}})
        if phase == "10":
            item = BoardItem.objects.get().id
            for field, value in [("fix", "Fix"), ("owner_name", "Cy"), ("sign", "Sign")]:
                body = json.dumps({field: value})
                url = f"/api/press-days/{press_day['id']}/correction/{item}/"
                console.patch(url, data=body, content_type="application/json")
        advance_to(console, press_day, phase)
        if phase == "04":
            add(ana, "ANA-PRIVATE-REASON")
            add(ben, "BEN-PRIVATE-REASON")
        if phase == "05":
            # Ana goes first and shares hers, which puts it on the record; Ben's stays unshared.
            turn = ana.get("/api/phone/").json()["round"]["turn"]
            post(
                ana,
                "/api/phone/turn/",
                {"turn": turn, "note": Note.objects.get(seat__contributor__name="Ana").id},
            )
        for where, state in state_endpoints().items():
            surface = "phone" if where.endswith("phone") else where
            allowed = STATE_FIELDS[surface] | LATER_FIELDS.get(phase, {}).get(surface, set())
            # Nobody's number is carried, not even to its own phone, which shows only "Sealed".
            assert keys(state) <= allowed, (phase, where, keys(state) - allowed)
            text = json.dumps(state)
            if where != "ana's phone" and phase in ("02", "03", "04"):
                assert "ANA-PRIVATE-REASON" not in text, (phase, where)
            if where != "ben's phone":
                assert "BEN-PRIVATE-REASON" not in text, (phase, where)
        endpoints = state_endpoints()
        assert endpoints["ana's phone"]["confidence_sealed"] is True
        if phase == "04":
            counts = [c["notes"] for c in endpoints["console"]["contributors"]]
            assert counts == [1, 1]  # counts only, never the notes themselves
        if phase == "05":
            assert "ANA-PRIVATE-REASON" in json.dumps(endpoints["screen"])
            assert "BEN-PRIVATE-REASON" in json.dumps(endpoints["ben's phone"])
    # Ben's unshared reason was deleted at the end of the round.
    assert "BEN-PRIVATE-REASON" not in json.dumps(state_endpoints())
