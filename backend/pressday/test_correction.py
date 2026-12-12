"""The correction (08) and the corrected edition (10): fixes, owners and signs to watch, the
closing answers, the owner's call, printing and the room totals."""

import json

import pytest
from django.test import Client

from .models import BoardItem, Contributor, PressDay, Seat, Session
from .test_api import PASSWORD, advance_to, facilitator_client, join, post
from .test_round import Room, base, person
from .test_vote import Voting
from .views import actions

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
    answered the opening confidence 2, 3 and 4."""

    def __init__(self, console, press_day, clock) -> None:
        super().__init__(console, press_day, clock)
        for name, value in [("Ana", 2), ("Ben", 3), ("Cy", 4)]:
            Seat.objects.filter(contributor__name=name).update(confidence=value)
        self.complete()
        assert self.advance_from("08").status_code == 200

    def joins(self, name: str, confidence: int | None = None) -> Client:
        """A contributor who joined in 02 and answered `confidence` there or, if it is None, a
        late joiner. Joining is closed in 10, so they join as if the room were still in 08."""
        Session.objects.update(phase="08")
        phone = Client()
        assert join(phone, self.press_day["join_code"], name).status_code == 201
        Session.objects.update(phase="10")
        if confidence is not None:
            Contributor.objects.filter(name=name).update(joined_phase="02")
            Seat.objects.filter(contributor__name=name).update(confidence=confidence)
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
        "owner": "Cy",
        "owner_id": person("Cy").id,
        "sign": "Two hires by May",
        "missing": [],
    }
    shown = {key: value for key, value in lead.items() if key != "owner_id"}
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


def test_closing_answers_are_sealed_one_at_a_time(closing):
    said = answer(closing.ben, {"said_everything": False})
    assert said.status_code == 201
    assert said.json()["closing"]["said_sealed"] is True
    assert said.json()["closing"]["confidence_sealed"] is False
    assert answer(closing.ben, {"confidence": 5}).status_code == 201
    ben = person("Ben").seat
    assert (ben.said_everything, ben.closing_confidence, ben.confidence) == (False, 5, 3)


@pytest.mark.parametrize(
    "payload",
    [
        {"confidence": 0},
        {"confidence": 6},
        {"confidence": 3.0},
        {"confidence": "3"},
        {"confidence": True},
        {"said_everything": "yes"},
        {"said_everything": 1},
        {"said_everything": None},
        {"confidence": 3, "said_everything": True},
        {"other": 3},
        {},
        [],
    ],
)
def test_a_closing_answer_that_is_not_one_valid_answer_is_refused(closing, payload):
    response = answer(closing.ben, payload)
    assert response.status_code == 400
    assert "error" in response.json()
    ben = person("Ben").seat
    assert (ben.said_everything, ben.closing_confidence) == (None, None)


def test_a_second_answer_to_the_same_question_is_refused(closing):
    answer(closing.ben, {"confidence": 4})
    answer(closing.ben, {"said_everything": True})
    for payload in [{"confidence": 1}, {"said_everything": False}]:
        refused = answer(closing.ben, payload)
        assert refused.status_code == 409
        assert refused.json()["error"] == "Your answer is already sealed."
    ben = person("Ben").seat
    assert (ben.closing_confidence, ben.said_everything) == (4, True)


def test_closing_answers_are_refused_outside_10_and_after_printing(correcting):
    assert answer(correcting.ben, {"said_everything": True}).status_code == 409
    correcting.complete()
    correcting.advance_from("08")
    assert correcting.print().status_code == 200
    refused = answer(correcting.ben, {"said_everything": True})
    assert refused.status_code == 409
    assert refused.json()["error"] == "Answers are taken only before the corrected edition prints."
    assert person("Ben").seat.said_everything is None


def test_only_those_who_answered_at_the_start_are_asked_their_closing_confidence(closing):
    dee = closing.joins("Dee")
    assert closing.phone_closing(dee)["ask_confidence"] is False
    assert closing.phone_closing(closing.ben)["ask_confidence"] is True
    refused = answer(dee, {"confidence": 3})
    assert refused.status_code == 409
    assert person("Dee").seat.closing_confidence is None
    assert answer(dee, {"said_everything": True}).status_code == 201


def test_the_console_counts_answers_and_never_shows_them(closing):
    closing.joins("Dee")
    answer(closing.ana, {"confidence": 5})
    answer(closing.ben, {"said_everything": True})
    shown = closing.closing()
    assert shown == {
        "printed": False,
        "call": None,
        "totals": None,
        "confidence_in": 1,
        "confidence_of": 3,
        "said_in": 1,
        "said_of": 4,
        "call_made": False,
    }


def test_an_answer_stays_counted_after_its_contributor_is_removed(closing):
    answer(closing.cy, {"confidence": 5})
    answer(closing.cy, {"said_everything": True})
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
    assert not PressDay.objects.get().printed


# Totals


def room_of_five(closing: Closing) -> list[Client]:
    """Dee and Eve join the closing room, having answered the opening confidence 1 and 5."""
    return [closing.joins("Dee", 1), closing.joins("Eve", 5)]


def test_totals_appear_only_at_print(closing):
    dee, eve = room_of_five(closing)
    for phone in [closing.ana, closing.ben, closing.cy, dee, eve]:
        answer(phone, {"confidence": 4})
        answer(phone, {"said_everything": True})
    assert closing.closing()["totals"] is None
    assert closing.screen()["closing"]["totals"] is None
    totals = closing.print().json()["closing"]["totals"]
    assert totals == {
        "confidence": {"before": "3.0", "after": "4.0"},
        "said_everything": {"yes": 5, "of": 5},
    }
    assert closing.screen()["closing"]["totals"] == totals
    assert closing.phone_closing(dee)["totals"] == totals


def test_confidence_totals_cover_only_those_who_answered_both(closing):
    dee, eve = room_of_five(closing)
    late = closing.joins("Fay")
    for phone, value in [(closing.ana, 3), (closing.ben, 3), (closing.cy, 4), (dee, 4)]:
        answer(phone, {"confidence": value})
    answer(late, {"said_everything": True})
    # Eve answered at the start but not at the close; Fay is a late joiner: both left out.
    totals = closing.print().json()["closing"]["totals"]
    # Before: Ana 2, Ben 3, Cy 4, Dee 1 is 2.5; after: 3, 3, 4, 4 is 3.5.
    assert totals["confidence"] == {"before": "2.5", "after": "3.5"}
    assert totals["said_everything"] is None


@pytest.mark.parametrize(
    ("before", "after", "expected"),
    [
        ([1, 1, 1, 2], [3, 3, 4, 4], ("1.3", "3.5")),  # 1.25 rounds up
        ([1, 2, 2, 2], [4, 4, 4, 3], ("1.8", "3.8")),  # 1.75 and 3.75 round up
    ],
)
def test_averages_round_half_up_to_one_decimal(closing, before, after, expected):
    phones = [closing.ana, closing.ben, closing.cy, closing.joins("Dee")]
    for name, value in zip(["Ana", "Ben", "Cy", "Dee"], before, strict=True):
        Seat.objects.filter(contributor__name=name).update(confidence=value)
    for phone, value in zip(phones, after, strict=True):
        answer(phone, {"confidence": value})
    totals = closing.print().json()["closing"]["totals"]
    assert (totals["confidence"]["before"], totals["confidence"]["after"]) == expected


def test_a_total_over_fewer_than_four_people_is_null(closing):
    for phone in [closing.ana, closing.ben, closing.cy]:
        answer(phone, {"confidence": 4})
        answer(phone, {"said_everything": True})
    printed = closing.print()
    assert printed.status_code == 200
    assert printed.json()["closing"]["totals"] == {"confidence": None, "said_everything": None}


def test_each_total_is_null_on_its_own(closing):
    dee = closing.joins("Dee")
    for phone in [closing.ana, closing.ben, closing.cy, dee]:
        answer(phone, {"said_everything": phone is not dee})
    answer(closing.ana, {"confidence": 4})
    totals = closing.print().json()["closing"]["totals"]
    assert totals == {"confidence": None, "said_everything": {"yes": 3, "of": 4}}


def test_a_contributor_removed_in_10_after_answering_stays_in_the_totals(closing):
    dee = closing.joins("Dee")
    for phone in [closing.ana, closing.ben, closing.cy, dee]:
        answer(phone, {"said_everything": False})
    closing.remove("Dee")
    totals = closing.print().json()["closing"]["totals"]
    assert totals["said_everything"] == {"yes": 0, "of": 4}


# Private values


def test_no_state_endpoint_carries_anyones_answers_but_their_own_phone(closing):
    dee, eve = room_of_five(closing)
    answers = {"Ana": 1, "Ben": 2, "Cy": 3, "Dee": 4, "Eve": 5}
    phones = {"Ana": closing.ana, "Ben": closing.ben, "Cy": closing.cy, "Dee": dee, "Eve": eve}
    for name, phone in phones.items():
        answer(phone, {"confidence": answers[name]})
        answer(phone, {"said_everything": name != "Eve"})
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
                ("said_everything", json.dumps(name != "Eve")),
            ]
        )

    for when in ["before printing", "after printing"]:
        for owner, state in surfaces():
            for name in phones:
                if name != owner:
                    assert not carries(state, name), (when, owner, name)
            if owner is not None:
                own = state["closing"]
                assert own["confidence_sealed"] is True
                assert own["said_sealed"] is True
        if when == "before printing":
            closing.print()
    # After printing the totals are shown, the confidence ones as text, never as one answer.
    assert closing.closing()["totals"]["said_everything"] == {"yes": 4, "of": 5}


def test_the_null_totals_under_four_carry_nothing_either(closing):
    for phone, value in [(closing.ana, 1), (closing.ben, 5), (closing.cy, 3)]:
        answer(phone, {"confidence": value})
        answer(phone, {"said_everything": value > 2})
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
    assert answer(phone, {"said_everything": True}).status_code == 403
    assert call(phone, {"call": "go"}).status_code == 403
    day = PressDay.objects.get()
    assert (day.printed, day.owners_call, person("Ana").seat.said_everything) == (False, "", None)


def test_a_browser_that_has_not_joined_cannot_answer_or_call(closing):
    assert answer(Client(), {"said_everything": True}).status_code == 404
    assert call(Client(), {"call": "go"}).status_code == 404
