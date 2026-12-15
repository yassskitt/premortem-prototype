"""The correction (08): fixes, owners and signs to watch, and the item being worked on."""

import json

import pytest
from django.test import Client

from .conftest import advance_to, facilitator_client, join, post, refusals
from .models import (
    BoardItem,
    Contributor,
    Seat,
    Session,
)
from .test_round import base, person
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


@pytest.fixture
def voting(console, press_day, clock) -> Voting:
    return Voting(console, press_day, clock)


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
    assert refusals(correcting.console, correcting.press_day) == ["Not ready to print"]
    refused = correcting.advance_from("08")
    assert refused.status_code == 409
    assert refused.json()["error"] == "Not ready to print"
    correcting.save("A2", {"sign": "Sign"})
    assert refusals(correcting.console, correcting.press_day) == []
    assert correcting.advance_from("08").status_code == 200
    assert Session.objects.get().phase == "10"


@pytest.mark.parametrize("accepted", [False, True])
def test_the_print_gate_is_the_same_for_a_fix_and_an_accepted_risk(correcting, accepted):
    correcting.complete("B1", "A1")
    correcting.save("A2", {"accepted": accepted})
    correcting.save("A2", {"owner_name": "Dana"})
    correcting.save("A2", {"sign": "Sign"})
    assert correcting.correction()["items"][2]["missing"] == ["fix"]
    assert correcting.advance_from("08").json()["error"] == "Not ready to print"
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
    assert correction == {"working": None, "items": [], "watch": []}
