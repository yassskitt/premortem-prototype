"""The correction (08) and the corrected edition (10): fixes, owners and signs to watch, the
closing answers, the owner's call, printing and the room totals."""

import json
import re
from datetime import timedelta

import pytest
from django.test import Client
from django.utils import timezone

from config.urls import urlpatterns

from .models import (
    Ballot,
    BoardItem,
    Contributor,
    EditionItem,
    Note,
    OwnerReply,
    PressDay,
    Question,
    Seat,
    Session,
    Vote,
)
from .test_api import (
    PASSWORD,
    STATE_FIELDS,
    VALID,
    advance_to,
    email_for,
    facilitator_client,
    join,
    keys,
    post,
)
from .test_round import Room, base, person
from .test_vote import Voting
from .views import actions, lifecycle

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


class Correcting(Voting):
    """The voting room after everyone voted and the reveal, in 08. The top items are B1, A1
    and A2, the lead first."""

    def __init__(self, console, press_day, clock) -> None:
        super().__init__(console, press_day, clock)
        self.everyone_votes()
        advance_to(console, press_day, "08")

    def correction(self) -> dict:
        return self.state()["correction"]

    def save(self, text: str, payload: object):
        return self.console.patch(
            f"{base(self.press_day)}/correction/{self.item(text)}/",
            data=json.dumps(payload),
            content_type="application/json",
        )

    def work_on(self, item: object):
        return self.console.put(
            f"{base(self.press_day)}/correction/working/",
            data=json.dumps({"item": item}),
            content_type="application/json",
        )

    def complete(self, *texts: str) -> None:
        for text in texts or ("B1", "A1", "A2"):
            self.save(text, {"fix": f"Fix {text}"})
            self.save(text, {"owner_id": person("Ben").id})
            self.save(text, {"sign": f"Sign {text}"})

    def advance_from(self, phase: str):
        return post(self.console, f"{base(self.press_day)}/advance/", {"phase": phase})

    def print(self):
        return post(self.console, f"{base(self.press_day)}/close/")


class Closing(Correcting):
    """The correcting room with every top item complete, in 10. Ana (the owner), Ben and Cy
    answered the opening confidence 25%, 50% and 75%."""

    def __init__(self, console, press_day, clock) -> None:
        super().__init__(console, press_day, clock)
        for name, value in [("Ana", 25), ("Ben", 50), ("Cy", 75)]:
            Seat.objects.filter(contributor__name=name).update(confidence=value)
        self.complete()
        assert self.advance_from("08").status_code == 200

    def joins(self, name: str, confidence: int | None = None) -> Client:
        """A contributor who joined in 02 and answered `confidence` there or, if it is None, a
        late joiner the facilitator has let in. Joining is closed in 10, so they join as if the
        room were still in 08."""
        Session.objects.update(phase="08")
        phone = Client()
        assert join(phone, self.press_day["join_code"], name).status_code == 201
        Session.objects.update(phase="10")
        if confidence is not None:
            Contributor.objects.filter(name=name).update(joined_phase="02")
            Seat.objects.filter(contributor__name=name).update(confidence=confidence)
        else:
            Seat.objects.filter(contributor__name=name).update(late_acknowledged=True)
        return phone

    def closing(self) -> dict:
        return self.state()["closing"]

    def phone_closing(self, phone: Client) -> dict:
        return phone.get("/api/phone/").json()["closing"]


def answer(phone: Client, payload: object):
    return post(phone, "/api/phone/closing/", payload)


def call(phone: Client, payload: object):
    return post(phone, "/api/phone/owners-call/", payload)


@pytest.fixture
def voting(console, press_day, clock) -> Voting:
    return Voting(console, press_day, clock)


@pytest.fixture
def empty(console, press_day, clock) -> Room:
    """Ana, Ben and Cy in 08 with nothing shared on the record, so no top items."""
    room = Room(console, press_day)
    advance_to(console, press_day, "08")
    return room


@pytest.fixture
def correcting(console, press_day, clock) -> Correcting:
    return Correcting(console, press_day, clock)


@pytest.fixture
def closing(console, press_day, clock) -> Closing:
    return Closing(console, press_day, clock)


# The correction


def test_each_field_saves_on_its_own_and_every_surface_shows_it(correcting):
    assert correcting.save("B1", {"fix": "  Hire earlier  "}).status_code == 200
    assert correcting.save("B1", {"owner_id": person("Cy").id}).status_code == 200
    response = correcting.save("B1", {"sign": "Two hires by May"})
    assert response.status_code == 200
    lead = response.json()["correction"]["items"][0]
    assert lead == {
        "id": correcting.item("B1"),
        "title": "B1",
        "pieces": [{"id": lead["pieces"][0]["id"], "speaker": "Ben", "text": "B1"}],
        "fix": "Hire earlier",
        "accepted": False,
        "owner": "Cy",
        "owner_id": person("Cy").id,
        "votes": 5,
        "sign": "Two hires by May",
        "missing": [],
    }
    shown = {key: value for key, value in lead.items() if key not in ("owner_id", "votes")}
    assert correcting.screen()["correction"]["items"][0] == shown
    assert correcting.cy.get("/api/phone/").json()["correction"]["items"][0] == shown


def test_the_last_save_of_a_field_wins_and_other_fields_stay(correcting):
    correcting.save("A1", {"fix": "First"})
    correcting.save("A1", {"sign": "Watch"})
    correcting.save("A1", {"fix": "Second"})
    item = BoardItem.objects.get(pk=correcting.item("A1"))
    assert (item.fix, item.sign) == ("Second", "Watch")


def test_an_owner_not_in_the_room_is_kept_by_name(correcting):
    correcting.save("A1", {"owner_id": person("Cy").id})
    correcting.save("A1", {"owner_name": "Dana from finance"})
    item = correcting.correction()["items"][1]
    assert (item["owner"], item["owner_id"]) == ("Dana from finance", None)


def test_a_fix_owner_removed_later_keeps_their_name_on_the_item(correcting):
    correcting.save("B1", {"owner_id": person("Cy").id})
    correcting.remove("Cy")
    assert correcting.correction()["items"][0]["owner"] == "Cy"


@pytest.mark.parametrize(
    "payload",
    [
        {"fix": ""},
        {"fix": "   "},
        {"fix": "x" * 281},
        {"fix": 3},
        {"sign": ""},
        {"sign": "x" * 281},
        {"sign": None},
        {"owner_name": ""},
        {"owner_name": "x" * 41},
        {"owner_id": "1"},
        {"owner_id": True},
        {"owner_id": 99999},
        {"fix": "Fix", "sign": "Sign"},
        {"title": "Retitled"},
        {},
        [],
    ],
)
def test_a_correction_save_that_is_not_one_valid_field_is_refused(correcting, payload):
    response = correcting.save("B1", payload)
    assert response.status_code == 400
    assert "error" in response.json()
    item = BoardItem.objects.get(pk=correcting.item("B1"))
    assert (item.fix, item.sign, item.fix_owner_name) == ("", "", "")


def test_accepting_the_risk_saves_on_its_own_keeps_the_text_and_every_surface_shows_it(
    correcting,
):
    correcting.save("A1", {"fix": "Hiring costs more than the slip"})
    response = correcting.save("A1", {"accepted": True})
    assert response.status_code == 200
    item = response.json()["correction"]["items"][1]
    assert (item["fix"], item["accepted"]) == ("Hiring costs more than the slip", True)
    assert correcting.screen()["correction"]["items"][1]["accepted"] is True
    assert correcting.cy.get("/api/phone/").json()["correction"]["items"][1]["accepted"] is True
    assert correcting.correction()["items"][0]["accepted"] is False
    correcting.save("A1", {"accepted": False})
    assert BoardItem.objects.filter(pk=correcting.item("A1"), accepted=False).exists()


@pytest.mark.parametrize(
    "payload",
    [
        {"accepted": "true"},
        {"accepted": 1},
        {"accepted": 0},
        {"accepted": None},
        {"accepted": True, "fix": "Fix"},
    ],
)
def test_accepted_that_is_not_one_json_boolean_is_refused(correcting, payload):
    response = correcting.save("B1", payload)
    assert response.status_code == 400
    assert "accepted" in response.json()["error"]
    assert not BoardItem.objects.get(pk=correcting.item("B1")).accepted


def test_accepting_is_refused_after_the_correction_is_locked(closing):
    assert closing.save("B1", {"accepted": True}).status_code == 409
    assert not BoardItem.objects.get(pk=closing.item("B1")).accepted


def test_a_removed_or_other_press_days_contributor_cannot_own_a_fix(correcting):
    correcting.remove("Cy")
    assert correcting.save("B1", {"owner_id": person("Cy").id}).status_code == 400
    other = facilitator_client("subeditor")
    elsewhere = post(other, "/api/press-days/", {
        "decision_name": "Other", "edition_date": "2027-04-01", "story": "Other.",
    }).json()  # fmt: skip
    stranger = Client()
    join(stranger, elsewhere["join_code"], "Zed")
    assert correcting.save("B1", {"owner_id": person("Zed").id}).status_code == 400
    assert BoardItem.objects.get(pk=correcting.item("B1")).fix_owner_name == ""


def test_an_item_that_is_not_a_top_item_is_not_found(correcting):
    session = Session.objects.get(press_day_id=correcting.press_day["id"])
    other = BoardItem.objects.create(session=session, title="Not top")
    url = f"{base(correcting.press_day)}/correction/{other.id}/"
    response = correcting.console.patch(
        url, data=json.dumps({"fix": "Fix"}), content_type="application/json"
    )
    assert response.status_code == 404
    assert correcting.work_on(other.id).status_code == 404


def test_the_correction_is_refused_outside_08(voting):
    voting.everyone_votes()
    voting.reveal()
    url = f"{base(voting.press_day)}/correction/{voting.item('B1')}/"
    response = voting.console.patch(
        url, data=json.dumps({"fix": "Fix"}), content_type="application/json"
    )
    assert response.status_code == 409
    assert BoardItem.objects.get(pk=voting.item("B1")).fix == ""


def test_a_save_cannot_land_after_the_advance_that_locked_the_correction(correcting, monkeypatch):
    correcting.complete()
    real = actions._locked

    def advanced_meanwhile(press_day):
        Session.objects.filter(press_day_id=press_day.pk).update(phase="10")
        return real(press_day)

    monkeypatch.setattr(actions, "_locked", advanced_meanwhile)
    assert correcting.save("B1", {"fix": "Late"}).status_code == 409
    assert BoardItem.objects.get(pk=correcting.item("B1")).fix == "Fix B1"


# Working on


def test_the_working_item_starts_at_the_lead_and_every_surface_follows_it(correcting):
    lead = correcting.item("B1")
    assert correcting.correction()["working"] == lead
    assert correcting.work_on(correcting.item("A2")).status_code == 200
    for correction in [
        correcting.correction(),
        correcting.screen()["correction"],
        correcting.ana.get("/api/phone/").json()["correction"],
    ]:
        assert correction["working"] == correcting.item("A2")


@pytest.mark.parametrize("item", [None, "1", True, -1])
def test_a_working_item_that_is_not_an_id_is_refused(correcting, item):
    assert correcting.work_on(item).status_code == 400


def test_the_working_item_changes_only_in_08(closing):
    response = closing.work_on(closing.item("A1"))
    assert response.status_code == 409
    assert closing.correction()["working"] == closing.item("B1")


def test_there_is_no_correction_before_08(voting):
    assert voting.state()["correction"] is None
    assert voting.screen()["correction"] is None
    assert voting.ana.get("/api/phone/").json()["correction"] is None


# Not ready to print


def test_the_correction_names_what_each_item_still_needs(correcting):
    correcting.save("B1", {"fix": "Fix"})
    correcting.save("A1", {"owner_name": "Dana"})
    missing = [i["missing"] for i in correcting.correction()["items"]]
    assert missing == [["owner", "sign"], ["fix", "sign"], ["fix", "owner", "sign"]]


def test_advancing_from_08_waits_until_every_top_item_is_complete(correcting):
    correcting.complete("B1", "A1")
    correcting.save("A2", {"fix": "Fix"})
    correcting.save("A2", {"owner_name": "Dana"})
    refused = correcting.advance_from("08")
    assert refused.status_code == 409
    assert refused.json()["error"] == "Not ready to print."
    correcting.save("A2", {"sign": "Sign"})
    assert correcting.advance_from("08").status_code == 200
    assert Session.objects.get().phase == "10"


@pytest.mark.parametrize("accepted", [False, True])
def test_the_print_gate_is_the_same_for_a_fix_and_an_accepted_risk(correcting, accepted):
    correcting.complete("B1", "A1")
    correcting.save("A2", {"accepted": accepted})
    correcting.save("A2", {"owner_name": "Dana"})
    correcting.save("A2", {"sign": "Sign"})
    assert correcting.correction()["items"][2]["missing"] == ["fix"]
    assert correcting.advance_from("08").json()["error"] == "Not ready to print."
    correcting.save("A2", {"fix": "Reason or fix"})
    assert correcting.correction()["items"][2]["missing"] == []
    assert correcting.advance_from("08").status_code == 200


def test_advancing_locks_the_correction(closing):
    assert closing.save("B1", {"fix": "Changed"}).status_code == 409
    assert BoardItem.objects.get(pk=closing.item("B1")).fix == "Fix B1"


def test_with_no_top_items_there_is_nothing_to_correct_and_08_advances_at_once(empty):
    state = post(empty.console, f"{base(empty.press_day)}/advance/", {"phase": "08"})
    assert state.status_code == 200
    assert Session.objects.get().phase == "10"


def test_an_empty_correction_has_no_working_item(empty):
    correction = empty.ana.get("/api/phone/").json()["correction"]
    assert correction == {"working": None, "items": []}


# Closing answers


def seal(phone: Client, said: int, confidence: int | None = None):
    """Seals the closing answers; `confidence` only for a phone it is asked of."""
    payload: dict = {"said_everything": said}
    if confidence is not None:
        payload["confidence"] = confidence
    return answer(phone, payload)


def test_closing_answers_are_sealed_together(closing):
    sealed = seal(closing.ben, 2, 85)
    assert sealed.status_code == 201
    shown = sealed.json()["closing"]
    assert (shown["said_sealed"], shown["confidence_sealed"]) == (True, True)
    ben = person("Ben").seat
    assert (ben.said_everything, ben.closing_confidence, ben.confidence) == (2, 85, 50)


@pytest.mark.parametrize("value", [1, 5])
def test_said_everything_takes_both_ends_of_its_scale(closing, value):
    assert seal(closing.ben, value, 0).status_code == 201
    assert seal(closing.cy, value, 100).status_code == 201


@pytest.mark.parametrize(
    "payload",
    [
        {"said_everything": 0, "confidence": 60},
        {"said_everything": 6, "confidence": 60},
        {"said_everything": 3.0, "confidence": 60},
        {"said_everything": "3", "confidence": 60},
        {"said_everything": True, "confidence": 60},
        {"said_everything": None, "confidence": 60},
        {"said_everything": 3, "confidence": 101},
        {"said_everything": 3, "confidence": -5},
        {"said_everything": 3, "confidence": 3.5},
        {"said_everything": 3, "confidence": "70"},
        {"said_everything": 3, "confidence": True},
        {"said_everything": 3},
        {"confidence": 60},
        {"said_everything": 3, "confidence": 60, "other": 1},
        {},
        [],
    ],
)
def test_a_closing_seal_that_is_not_both_answers_is_refused(closing, payload):
    response = answer(closing.ben, payload)
    assert response.status_code == 400
    assert response.json() == {"error": actions.CLOSING_ERROR}
    ben = person("Ben").seat
    assert (ben.said_everything, ben.closing_confidence) == (None, None)


def test_the_closing_error_names_both_answers():
    assert "said_everything" in actions.CLOSING_ERROR
    assert "confidence" in actions.CLOSING_ERROR


def test_a_late_joiner_seals_said_everything_alone(closing):
    dee = closing.joins("Dee")
    assert closing.phone_closing(dee)["ask_confidence"] is False
    assert closing.phone_closing(closing.ben)["ask_confidence"] is True
    assert seal(dee, 3, 60).status_code == 400
    assert person("Dee").seat.said_everything is None
    assert seal(dee, 3).status_code == 201
    seat = person("Dee").seat
    assert (seat.said_everything, seat.closing_confidence) == (3, None)


def test_with_the_closing_confidence_already_sealed_only_said_everything_is_taken(closing):
    Seat.objects.filter(contributor__name="Ben").update(closing_confidence=40)
    assert closing.phone_closing(closing.ben)["confidence_sealed"] is True
    assert seal(closing.ben, 5, 90).status_code == 400
    assert seal(closing.ben, 5).status_code == 201
    ben = person("Ben").seat
    assert (ben.said_everything, ben.closing_confidence) == (5, 40)


@pytest.mark.parametrize(
    "payload", [{"said_everything": 1, "confidence": 10}, {"said_everything": 1}, {}, []]
)
def test_a_second_seal_is_refused_whatever_it_sends(closing, payload):
    seal(closing.ben, 4, 70)
    refused = answer(closing.ben, payload)
    assert refused.status_code == 409
    assert refused.json()["error"] == "Your answers are already sealed."
    ben = person("Ben").seat
    assert (ben.closing_confidence, ben.said_everything) == (70, 4)


def test_of_two_seals_at_once_the_second_is_refused(closing, monkeypatch):
    """The first seal lands after the second request has read the seat."""
    real = actions.json_object

    def sealed_meanwhile(request):
        Seat.objects.filter(contributor__name="Ben").update(said_everything=2)
        return real(request)

    monkeypatch.setattr(actions, "json_object", sealed_meanwhile)
    refused = seal(closing.ben, 5, 90)
    assert refused.status_code == 409
    assert refused.json()["error"] == "Your answers are already sealed."
    ben = person("Ben").seat
    assert (ben.said_everything, ben.closing_confidence) == (2, None)


def test_closing_answers_are_refused_outside_10_and_after_printing(correcting):
    refused = seal(correcting.ben, 3)
    assert refused.status_code == 409
    assert refused.json()["error"] == "Answers are taken only before the corrected edition prints."
    correcting.complete()
    correcting.advance_from("08")
    assert correcting.print().status_code == 200
    refused = seal(correcting.ben, 3)
    assert refused.status_code == 409
    assert refused.json()["error"] == "The edition has printed."
    assert not Seat.objects.exists()


def test_the_console_counts_answers_and_never_shows_them(closing):
    dee = closing.joins("Dee")
    seal(closing.ana, 5, 100)
    seal(dee, 2)
    shown = closing.closing()
    assert shown == {
        "printed": False,
        "call": None,
        "totals": None,
        "confidence_in": 1,
        "confidence_of": 3,
        "said_in": 2,
        "said_of": 4,
        "call_made": False,
    }


def test_someone_waiting_to_be_let_in_owes_no_answers(closing):
    closing.joins("Dee")
    Seat.objects.filter(contributor__name="Dee").update(late_acknowledged=False)
    assert closing.closing()["said_of"] == 3


def test_an_answer_stays_counted_after_its_contributor_is_removed(closing):
    seal(closing.cy, 5, 100)
    closing.remove("Cy")
    shown = closing.closing()
    assert (shown["confidence_in"], shown["confidence_of"]) == (1, 3)
    assert (shown["said_in"], shown["said_of"]) == (1, 3)


def test_removing_someone_who_has_not_answered_lowers_the_count_due(closing):
    closing.remove("Cy")
    shown = closing.closing()
    assert (shown["confidence_in"], shown["confidence_of"]) == (0, 2)
    assert (shown["said_in"], shown["said_of"]) == (0, 2)


# The owner's call


def test_the_owner_makes_the_call_once(closing):
    made = call(closing.ana, {"call": "hold"})
    assert made.status_code == 201
    assert made.json()["closing"]["call_made"] is True
    shown = closing.closing()
    assert (shown["call_made"], shown["call"]) == (True, None)
    assert closing.screen()["closing"]["call"] is None
    again = call(closing.ana, {"call": "go"})
    assert again.status_code == 409
    assert again.json()["error"] == "You've already made the call."
    assert PressDay.objects.get().owners_call == "hold"


def test_only_the_owners_phone_is_asked_for_the_call(closing):
    assert closing.phone_closing(closing.ana)["call_made"] is False
    assert closing.phone_closing(closing.ben)["call_made"] is None


def test_anyone_but_the_owner_is_forbidden_to_make_the_call(closing):
    refused = call(closing.ben, {"call": "go"})
    assert refused.status_code == 403
    assert PressDay.objects.get().owners_call == ""


@pytest.mark.parametrize("payload", [{"call": "Go"}, {"call": "stop"}, {"call": None}, {}, []])
def test_a_call_that_is_not_one_of_the_three_is_refused(closing, payload):
    assert call(closing.ana, payload).status_code == 400
    assert PressDay.objects.get().owners_call == ""


def test_the_call_is_refused_outside_10_and_after_printing(correcting):
    assert call(correcting.ana, {"call": "go"}).status_code == 409
    correcting.complete()
    correcting.advance_from("08")
    assert correcting.print().status_code == 200
    assert call(correcting.ana, {"call": "go"}).status_code == 409
    assert PressDay.objects.get().owners_call == ""


def test_a_call_made_before_the_owner_was_removed_stands(closing):
    call(closing.ana, {"call": "rethink"})
    closing.remove("Ana")
    assert PressDay.objects.get().owner is None
    assert closing.print().json()["closing"]["call"] == "rethink"


def test_with_the_owner_removed_nobody_can_make_the_call(closing):
    closing.remove("Ana")
    for phone in [closing.ben, closing.cy]:
        assert call(phone, {"call": "go"}).status_code == 403
    assert closing.print().json()["closing"]["call"] is None


# Print


def test_the_edition_prints_once_and_shows_the_call_everywhere(closing):
    call(closing.ana, {"call": "go"})
    printed = closing.print()
    assert printed.status_code == 200
    assert printed.json()["closing"]["printed"] is True
    surfaces = [closing.closing(), closing.screen()["closing"], closing.phone_closing(closing.cy)]
    for shown in surfaces:
        assert (shown["printed"], shown["call"]) == (True, "go")
    again = closing.print()
    assert again.status_code == 409
    assert again.json()["error"] == "The corrected edition is already printed."


def test_printing_is_refused_outside_10(correcting):
    refused = correcting.print()
    assert refused.status_code == 409
    assert PressDay.objects.get().printed_at is None


# Totals


def room_of_five(closing: Closing) -> list[Client]:
    """Dee and Eve join the closing room, having answered the opening confidence 0 and 100."""
    return [closing.joins("Dee", 0), closing.joins("Eve", 100)]


def test_totals_appear_only_at_print(closing):
    dee, eve = room_of_five(closing)
    for phone, said in [(closing.ana, 4), (closing.ben, 4), (closing.cy, 3), (dee, 4), (eve, 4)]:
        seal(phone, said, 80)
    assert closing.closing()["totals"] is None
    assert closing.screen()["closing"]["totals"] is None
    totals = closing.print().json()["closing"]["totals"]
    # Before: 25, 50, 75, 0 and 100 is 50.
    assert totals == {
        "confidence": {"before": "50", "after": "80", "scale": 100},
        "said_everything": {"average": "3.8", "yes": None, "of": 5},
    }
    assert closing.screen()["closing"]["totals"] == totals
    assert closing.phone_closing(dee)["totals"] == totals


def test_confidence_totals_cover_only_those_who_answered_both(closing):
    dee, eve = room_of_five(closing)
    late = closing.joins("Fay")
    for phone, value in [(closing.ana, 30), (closing.ben, 30), (closing.cy, 40), (dee, 40)]:
        seal(phone, 3, value)
    seal(late, 5)
    # Eve answered at the start but not at the close; Fay is a late joiner: both left out.
    totals = closing.print().json()["closing"]["totals"]
    # Before: Ana 25, Ben 50, Cy 75, Dee 0 is 37.5; after: 30, 30, 40, 40 is 35.
    assert totals["confidence"] == {"before": "38", "after": "35", "scale": 100}
    assert totals["said_everything"] == {"average": "3.4", "yes": None, "of": 5}


@pytest.mark.parametrize(
    ("before", "after", "said", "expected"),
    [
        # 10.5 rounds up to a whole percent, 20.25 down; 1.25 rounds up to one decimal.
        ([10, 10, 11, 11], [20, 20, 20, 21], [1, 1, 1, 2], ("11", "20", "1.3")),
        # 0.5 and 99.5 round up; 1.75 rounds up.
        ([0, 0, 0, 2], [99, 100, 99, 100], [1, 2, 2, 2], ("1", "100", "1.8")),
    ],
)
def test_averages_round_half_up(closing, before, after, said, expected):
    phones = [closing.ana, closing.ben, closing.cy, closing.joins("Dee")]
    for name, value in zip(["Ana", "Ben", "Cy", "Dee"], before, strict=True):
        Seat.objects.filter(contributor__name=name).update(confidence=value)
    for phone, value, said_value in zip(phones, after, said, strict=True):
        seal(phone, said_value, value)
    totals = closing.print().json()["closing"]["totals"]
    confidence = totals["confidence"]
    assert (confidence["before"], confidence["after"], totals["said_everything"]["average"]) == (
        expected
    )


def test_a_total_over_fewer_than_four_people_is_null(closing):
    for phone in [closing.ana, closing.ben, closing.cy]:
        seal(phone, 4, 60)
    printed = closing.print()
    assert printed.status_code == 200
    assert printed.json()["closing"]["totals"] == {"confidence": None, "said_everything": None}


def test_each_total_is_null_on_its_own(closing):
    dee = closing.joins("Dee")
    for phone in [closing.ana, closing.ben, closing.cy]:
        seal(phone, 5, 60)
    seal(dee, 1)
    totals = closing.print().json()["closing"]["totals"]
    assert totals == {
        "confidence": None,
        "said_everything": {"average": "4.0", "yes": None, "of": 4},
    }


def test_a_contributor_removed_in_10_after_answering_stays_in_the_totals(closing):
    dee = closing.joins("Dee")
    for phone in [closing.ana, closing.ben, closing.cy]:
        seal(phone, 2, 60)
    seal(dee, 4)
    closing.remove("Dee")
    totals = closing.print().json()["closing"]["totals"]
    assert totals["said_everything"] == {"average": "2.5", "yes": None, "of": 4}


# Private values


def test_no_state_endpoint_carries_anyones_answers_but_their_own_phone(closing):
    dee, eve = room_of_five(closing)
    answers = {"Ana": 15, "Ben": 35, "Cy": 55, "Dee": 70, "Eve": 95}
    said = {"Ana": 1, "Ben": 2, "Cy": 3, "Dee": 4, "Eve": 5}
    phones = {"Ana": closing.ana, "Ben": closing.ben, "Cy": closing.cy, "Dee": dee, "Eve": eve}
    for name, phone in phones.items():
        seal(phone, said[name], answers[name])
    opening = {s.contributor.name: s.confidence for s in Seat.objects.select_related("contributor")}

    def surfaces() -> list[tuple[str | None, dict]]:
        return [
            (None, closing.state()),
            (None, closing.screen()),
            *[(name, phone.get("/api/phone/").json()) for name, phone in phones.items()],
        ]

    def carries(state: dict, name: str) -> bool:
        text = json.dumps(state)
        return any(
            f'"{key}": {value}' in text
            for key, value in [
                ("confidence", answers[name]),
                ("closing_confidence", answers[name]),
                ("confidence", opening[name]),
                ("said_everything", said[name]),
            ]
        )

    for when in ["before printing", "after printing"]:
        for owner, state in surfaces():
            for name in phones:
                if name != owner:
                    assert not carries(state, name), (when, owner, name)
            if owner is not None:
                # Sealed before printing; after it the seats are gone, so nobody's is known.
                sealed = True if when == "before printing" else None
                own = state["closing"]
                assert own["confidence_sealed"] is sealed
                assert own["said_sealed"] is sealed
        if when == "before printing":
            closing.print()
    # After printing the totals are shown, as text, never as one answer.
    assert closing.closing()["totals"] == {
        "confidence": {"before": "50", "after": "54", "scale": 100},
        "said_everything": {"average": "3.0", "yes": None, "of": 5},
    }


def test_the_null_totals_under_four_carry_nothing_either(closing):
    for phone, said, value in [(closing.ana, 1, 10), (closing.ben, 5, 90), (closing.cy, 3, 40)]:
        seal(phone, said, value)
    closing.print()
    for state in [closing.state(), closing.screen(), closing.ben.get("/api/phone/").json()]:
        assert state["closing"]["totals"] == {"confidence": None, "said_everything": None}


# Who may


def correction_endpoints(press_day: dict, item: int) -> list[tuple[str, str]]:
    return [
        ("patch", f"{base(press_day)}/correction/{item}/"),
        ("put", f"{base(press_day)}/correction/working/"),
        ("post", f"{base(press_day)}/close/"),
    ]


def test_only_the_press_days_facilitator_can_correct_or_print(correcting):
    other = facilitator_client("subeditor")
    body = json.dumps({"fix": "Fix", "item": correcting.item("A1")})
    for method, url in correction_endpoints(correcting.press_day, correcting.item("B1")):
        for client, status in [(other, 404), (Client(), 401)]:
            response = getattr(client, method)(url, data=body, content_type="application/json")
            assert response.status_code == status, url
    assert BoardItem.objects.get(pk=correcting.item("B1")).fix == ""
    assert correcting.correction()["working"] == correcting.item("B1")


def test_correction_print_and_closing_writes_need_a_csrf_token(closing):
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    body = json.dumps({"fix": "Fix", "item": closing.item("A1")})
    for method, url in correction_endpoints(closing.press_day, closing.item("B1")):
        response = getattr(strict, method)(url, data=body, content_type="application/json")
        assert response.status_code == 403, url
    phone = Client(enforce_csrf_checks=True)
    phone.cookies = closing.ana.cookies
    assert seal(phone, 3).status_code == 403
    assert call(phone, {"call": "go"}).status_code == 403
    day = PressDay.objects.get()
    assert (day.printed_at, day.owners_call, person("Ana").seat.said_everything) == (None, "", None)


def test_a_browser_that_has_not_joined_cannot_answer_or_call(closing):
    assert seal(Client(), 3).status_code == 404
    assert call(Client(), {"call": "go"}).status_code == 404


# The record at print

LIVE_MODELS = [Session, Seat, Note, Question, BoardItem, Ballot, Vote, OwnerReply]


def print_meanwhile(press_day: dict) -> None:
    """What a print that lands first leaves: the press day printed and its session gone."""
    PressDay.objects.filter(pk=press_day["id"]).update(printed_at=timezone.now())
    Session.objects.filter(press_day_id=press_day["id"]).delete()


def printed_error(response) -> bool:
    return response.status_code == 409 and response.json() == {"error": "The edition has printed."}


def test_the_phase_log_starts_at_create_and_grows_on_each_advance_that_moves(console, clock):
    created = post(console, "/api/press-days/", VALID).json()
    clock.at(60)
    assert post(console, f"{base(created)}/advance/", {"phase": "02"}).status_code == 200
    clock.at(90)
    # Sent from a phase the press day has left: refused, and nothing is logged.
    assert post(console, f"{base(created)}/advance/", {"phase": "02"}).status_code == 409
    assert PressDay.objects.get().phase_log == [
        {"phase": "02", "started_at": clock.start.isoformat()},
        {"phase": "03", "started_at": (clock.start + timedelta(seconds=60)).isoformat()},
    ]


def test_a_refused_advance_logs_nothing(correcting):
    before = PressDay.objects.get().phase_log
    assert correcting.advance_from("08").json()["error"] == "Not ready to print."
    assert PressDay.objects.get().phase_log == before


def test_printing_writes_the_edition_items_in_settled_order_with_their_votes(closing):
    # Not board order nor vote order, so the edition follows the settled order alone.
    order = [closing.item("A2"), closing.item("B1"), closing.item("A1")]
    Session.objects.update(top_items=order)
    assert closing.print().status_code == 200
    rows = EditionItem.objects.values_list("rank", "title", "fix", "sign", "owner_name", "votes")
    assert list(rows) == [
        (1, "A2", "Fix A2", "Sign A2", "Ben", 1),
        (2, "B1", "Fix B1", "Sign B1", "Ben", 5),
        (3, "A1", "Fix A1", "Sign A1", "Ben", 3),
    ]


def test_printing_keeps_which_items_were_accepted_risks(correcting):
    correcting.complete()
    correcting.save("A1", {"accepted": True})
    assert correcting.advance_from("08").status_code == 200
    assert correcting.print().status_code == 200
    rows = EditionItem.objects.values_list("title", "accepted")
    assert list(rows) == [("B1", False), ("A1", True), ("A2", False)]
    for correction in [
        correcting.state()["correction"],
        correcting.screen()["correction"],
        correcting.cy.get("/api/phone/").json()["correction"],
    ]:
        assert [i["accepted"] for i in correction["items"]] == [False, True, False]


def test_with_no_top_items_the_edition_has_none(empty):
    advance = post(empty.console, f"{base(empty.press_day)}/advance/", {"phase": "08"})
    assert advance.status_code == 200
    printed = post(empty.console, f"{base(empty.press_day)}/close/")
    assert printed.status_code == 200
    assert printed.json()["correction"] == {"working": None, "items": []}
    assert not EditionItem.objects.exists()


def test_printing_keeps_counts_and_durations_of_how_the_session_went(closing, clock):
    closing.joins("Dee")
    closing.remove("Dee")
    Seat.objects.filter(contributor__name="Ben").update(deleted_notes=2)
    Seat.objects.filter(contributor__name="Cy").update(deleted_notes=1)
    piece = Note.objects.get(text="A1")
    Question.objects.create(piece=piece, text="Q1", answer="Yes", answered=True)
    Question.objects.create(piece=piece, text="Q2", closed=True)
    started = [("02", 0), ("03", 100), ("04", 130), ("05", 500), ("06b", 1400), ("07", 1900),
               ("08", 2000), ("10", 2900)]  # fmt: skip
    PressDay.objects.update(
        phase_log=[
            {"phase": p, "started_at": (clock.start + timedelta(seconds=s)).isoformat()}
            for p, s in started
        ]
    )
    clock.at(3200.5)
    metrics = closing.print().json()["metrics"]
    assert metrics == {
        "people": {"joined": 4, "joined_late": 1, "removed": 1},
        "notes": {"shared": 3, "deleted_unshared": 3, "already_said": 1},
        "board": {"items": 3, "questions_asked": 2, "questions_answered": 1},
        "ballots": {"cast": 3},
        "phases": [
            {"phase": "02", "name": "Before we start", "budget_minutes": 3, "seconds": 100},
            {"phase": "03", "name": "The headline", "budget_minutes": 1, "seconds": 30},
            {"phase": "04", "name": "Off the record", "budget_minutes": 5, "seconds": 370},
            {"phase": "05", "name": "On the record", "budget_minutes": 15, "seconds": 900},
            {"phase": "06b", "name": "Putting it together", "budget_minutes": 7, "seconds": 500},
            {"phase": "07", "name": "Choosing the lead", "budget_minutes": 3, "seconds": 100},
            {"phase": "08", "name": "The correction", "budget_minutes": 15, "seconds": 900},
            {"phase": "10", "name": "Corrected edition", "budget_minutes": 5, "seconds": 300},
        ],
    }
    assert PressDay.objects.get().printed_at == clock.now


def test_printing_deletes_everything_anyone_typed_or_chose(closing):
    OwnerReply.objects.create(session=Session.objects.get())
    Question.objects.create(piece=Note.objects.get(text="A1"), text="Why?")
    for model in LIVE_MODELS:
        assert model.objects.exists(), model
    assert closing.print().status_code == 200
    for model in LIVE_MODELS:
        assert not model.objects.exists(), model
    assert list(Contributor.objects.values_list("name", flat=True)) == ["Ana", "Ben", "Cy"]
    assert PressDay.objects.get().owner == person("Ana")


def test_before_printing_the_console_lists_active_contributors_and_no_metrics(closing):
    closing.joins("Dee")
    closing.remove("Dee")
    state = closing.state()
    assert (state["metrics"], state["printed_at"]) == (None, None)
    assert [(c["name"], c["removed"]) for c in state["contributors"]] == [
        ("Ana", False), ("Ben", False), ("Cy", False),
    ]  # fmt: skip
    assert [i["votes"] for i in state["correction"]["items"]] == [5, 3, 1]


def test_after_printing_every_surface_reads_the_record(closing):
    call(closing.ana, {"call": "go"})
    closing.joins("Dee")
    closing.remove("Dee")
    printed = closing.print().json()
    console = closing.state()
    assert console == printed
    assert console["phase"] == {"code": "10", "name": "Corrected edition"}
    assert console["printed_at"] == PressDay.objects.get().printed_at.isoformat()
    for key in ["join_code", "seconds_left", "confidence_sealed", "confidence_expected",
                "over_time", "phase_clock", "round", "board", "vote"]:  # fmt: skip
        assert console[key] is None, key
    assert console["owner_replies"] == []
    assert console["here"] == 3
    assert console["metrics"]["people"] == {"joined": 4, "joined_late": 1, "removed": 1}
    ids = list(EditionItem.objects.values_list("id", flat=True))
    shown = [
        {"id": ids[0], "title": "B1", "pieces": [], "fix": "Fix B1", "accepted": False,
         "owner": "Ben", "sign": "Sign B1", "missing": []},
        {"id": ids[1], "title": "A1", "pieces": [], "fix": "Fix A1", "accepted": False,
         "owner": "Ben", "sign": "Sign A1", "missing": []},
        {"id": ids[2], "title": "A2", "pieces": [], "fix": "Fix A2", "accepted": False,
         "owner": "Ben", "sign": "Sign A2", "missing": []},
    ]  # fmt: skip
    assert console["correction"] == {
        "working": None,
        "items": [
            i | {"owner_id": None, "votes": v} for i, v in zip(shown, [5, 3, 1], strict=True)
        ],
    }
    totals = {"confidence": None, "said_everything": None}
    assert console["closing"] == {
        "printed": True, "call": "go", "totals": totals, "confidence_in": None,
        "confidence_of": None, "said_in": None, "said_of": None, "call_made": None,
    }  # fmt: skip
    seatless = {"late_acknowledged": None, "locked": None, "notes": None, "notes_written": None,
                "notes_since_prompt": None,
                "confidence_sealed": None}  # fmt: skip
    assert console["contributors"] == [
        {"id": person(name).id, "name": name, "email": email_for(name),
         "joined_late": name == "Dee",
         "removed": name == "Dee", "owner": name == "Ana", **seatless}
        for name in ["Ana", "Ben", "Cy", "Dee"]
    ]  # fmt: skip

    screen = closing.screen()
    assert screen["phase"]["code"] == "10"
    assert (screen["join_code"], screen["seconds_left"], screen["here"]) == (None, None, 3)
    assert screen["phase_clock"] is None
    assert (screen["round"], screen["board"], screen["vote"]) == (None, None, None)
    assert screen["correction"] == {"working": None, "items": shown}
    assert screen["closing"] == {"printed": True, "call": "go", "totals": totals}

    phone = closing.cy.get("/api/phone/").json()
    assert phone["removed"] is False
    assert phone["phase"]["code"] == "10"
    for key in ["join_code", "rejoin_code", "seconds_left", "confidence_sealed", "round",
                "question", "vote"]:  # fmt: skip
        assert phone[key] is None, key
    assert (phone["notes"], phone["owner"]) == ([], False)
    assert phone["correction"] == {"working": None, "items": shown}
    assert phone["closing"] == {
        "printed": True, "call": "go", "totals": totals, "ask_confidence": None,
        "confidence_sealed": None, "said_sealed": None, "call_made": None,
    }  # fmt: skip
    assert closing.ana.get("/api/phone/").json()["owner"] is True


def test_a_removed_contributors_phone_gets_no_edition(closing):
    dee = closing.joins("Dee")
    closing.remove("Dee")
    closing.print()
    assert dee.get("/api/phone/").json() == {"removed": True}


def test_a_browser_moved_off_its_place_sees_the_edition_once_printed(closing):
    taken = Client()
    code = person("Ben").seat.rejoin_code
    Session.objects.update(phase="08")
    assert join(taken, closing.press_day["join_code"], "Ben", rejoin_code=code).status_code == 200
    Session.objects.update(phase="10")
    assert closing.ben.get("/api/phone/").json() == {"moved": True}
    closing.print()
    for phone in [closing.ben, taken]:
        state = phone.get("/api/phone/").json()
        assert (state["name"], state["closing"]["printed"]) == ("Ben", True)


def test_a_second_print_keeps_its_message(closing):
    closing.print()
    again = closing.print()
    assert again.status_code == 409
    assert again.json()["error"] == "The corrected edition is already printed."


def facilitator_write_routes(press_day: dict) -> list[str]:
    """Every press-day route but reading it and printing, with any ids filled in."""
    found = []
    for pattern in urlpatterns:
        route = str(pattern.pattern)
        if not route.startswith("api/press-days/<int:pk>/") or route.endswith(
            ("<int:pk>/", "close/")
        ):
            continue
        found.append(
            "/"
            + re.sub(r"<int:(\w+)>", lambda m: str(press_day["id"]) if m[1] == "pk" else "1", route)
        )
    return found


PHONE_WRITE_ROUTES = [
    "/api/phone/confidence/", "/api/phone/notes/", "/api/phone/notes/1/",
    "/api/phone/notes/1/already-said/", "/api/phone/notes/1/position/", "/api/phone/turn/",
    "/api/phone/questions/1/answer/",
    "/api/phone/votes/", "/api/phone/closing/", "/api/phone/owners-call/",
]  # fmt: skip


def refused_as_printed(client: Client, url: str) -> bool:
    """Every write method the route takes is refused as printed; it must take at least one."""
    answers = [
        getattr(client, method)(url, data="{}", content_type="application/json")
        for method in ["post", "patch", "put", "delete"]
    ]
    taken = [a for a in answers if a.status_code != 405]
    return bool(taken) and all(printed_error(a) for a in taken)


def test_every_write_after_printing_is_refused(closing):
    closing.print()
    routes = facilitator_write_routes(closing.press_day)
    assert len(routes) == 16
    for url in routes:
        assert refused_as_printed(closing.console, url), url
    for url in PHONE_WRITE_ROUTES:
        assert refused_as_printed(closing.cy, url), url


def test_a_closing_answer_that_loses_the_race_with_printing_is_refused(closing, monkeypatch):
    real = actions.json_object

    def printed_meanwhile(request):
        print_meanwhile(closing.press_day)
        return real(request)

    monkeypatch.setattr(actions, "json_object", printed_meanwhile)
    assert printed_error(seal(closing.ben, 3, 60))


@pytest.mark.parametrize("action", ["remove", "acknowledge", "rejoin-code", "acknowledge reply"])
def test_a_console_action_that_loses_the_race_with_printing_is_refused(
    closing, monkeypatch, action
):
    closing.joins("Dee")
    reply = OwnerReply.objects.create(session=Session.objects.get())
    module = actions if action == "acknowledge reply" else lifecycle
    real = module._locked

    def printed_meanwhile(press_day, **kwargs):
        print_meanwhile(closing.press_day)
        return real(press_day, **kwargs)

    monkeypatch.setattr(module, "_locked", printed_meanwhile)
    if action == "acknowledge reply":
        url = f"{base(closing.press_day)}/owner-replied/{reply.id}/acknowledge/"
    else:
        url = f"{base(closing.press_day)}/contributors/{person('Dee').id}/{action}/"
    assert printed_error(post(closing.console, url))


def test_after_printing_no_surface_carries_more_than_its_allow_list(closing):
    dee = closing.joins("Dee", 30)
    for phone in [closing.ana, closing.ben, closing.cy, dee]:
        seal(phone, 4, 60)
    closing.remove("Dee")
    closing.print()
    states = {
        "list": closing.console.get("/api/press-days/").json(),
        "console": closing.state(),
        "screen": closing.screen(),
        "phone": closing.cy.get("/api/phone/").json(),
    }
    for surface, state in states.items():
        allowed = PRINTED_FIELDS[surface]
        assert keys(state) <= allowed, (surface, keys(state) - allowed)
        if surface != "console":
            assert not {"metrics", "votes"} & keys(state), surface
    assert dee.get("/api/phone/").json() == {"removed": True}


# What each surface may carry once printed, on top of what it may carry live.
_EDITION = {
    "working", "items", "title", "pieces", "fix", "accepted", "sign", "missing", "printed", "call",
    "totals", "confidence", "before", "after", "scale", "said_everything", "average", "yes", "of",
}  # fmt: skip
PRINTED_FIELDS = {
    "list": STATE_FIELDS["list"],
    "console": STATE_FIELDS["console"] | _EDITION | {
        "owner_id", "votes", "confidence_in", "confidence_of", "said_in", "said_of", "call_made",
        "people", "joined", "shared", "already_said", "deleted_unshared", "questions_asked",
        "questions_answered",
        "ballots", "cast", "budget_minutes", "seconds",
    },
    "screen": STATE_FIELDS["screen"] | _EDITION,
    "phone": STATE_FIELDS["phone"] | _EDITION | {"ask_confidence", "said_sealed", "call_made"},
}  # fmt: skip


def test_an_owners_call_that_loses_the_race_with_printing_keeps_its_refusal(closing, monkeypatch):
    real = actions.json_object

    def printed_meanwhile(request):
        print_meanwhile(closing.press_day)
        return real(request)

    monkeypatch.setattr(actions, "json_object", printed_meanwhile)
    refused = call(closing.ana, {"call": "go"})
    assert refused.status_code == 409
    assert refused.json()["error"] == "The call is made only before the corrected edition prints."
    assert PressDay.objects.get().owners_call == ""


def test_a_question_answer_that_loses_the_race_with_printing_is_refused(closing, monkeypatch):
    piece = Note.objects.get(text="B1")
    question = Question.objects.create(piece=piece, text="Why?")
    real_filter = Question.objects.filter

    def filter_then_print(*args, **kwargs):
        # The view has found the question; the print lands just before the answer is written.
        if kwargs.get("answered") is False:
            print_meanwhile(closing.press_day)
        return real_filter(*args, **kwargs)

    monkeypatch.setattr(Question.objects, "filter", filter_then_print)
    sent = post(closing.ben, f"/api/phone/questions/{question.id}/answer/", {"text": "Because"})
    assert printed_error(sent)
