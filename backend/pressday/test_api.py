import json
import re
from datetime import timedelta
from unittest import mock

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client
from django.utils import timezone

from . import models
from .models import JOIN_CODE_ALPHABET, PHASES, Contributor, Note, PressDay, Seat, Session
from .views import access, actions, lifecycle

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]

PASSWORD = "correct horse battery"
VALID = {"decision_name": "Launch in April", "edition_date": "2027-04-01", "story": "We ship."}


def post(client: Client, url: str, payload: object = None, **extra):
    body = "" if payload is None else json.dumps(payload)
    return client.post(url, data=body, content_type="application/json", **extra)


def facilitator_client(username: str = "editor") -> Client:
    get_user_model().objects.create_user(username, password=PASSWORD)
    client = Client()
    client.login(username=username, password=PASSWORD)
    return client


def advance_to(console: Client, press_day: dict, phase: str) -> None:
    """Advance to `phase`. Passing 04, it ends the writing time early and marks the first
    contributor as the owner if nobody is; passing 05, it passes every turn left; passing 07,
    it reveals the votes, which needs everyone to have voted."""
    base = f"/api/press-days/{press_day['id']}"
    current = Session.objects.get(press_day_id=press_day["id"]).phase
    while current != phase:
        if current == "04":
            writing_over = timezone.now() - timedelta(seconds=settings.WRITING_SECONDS)
            Session.objects.filter(press_day_id=press_day["id"]).update(
                writing_started_at=writing_over
            )
            if PressDay.objects.get(pk=press_day["id"]).owner is None:
                first = Contributor.objects.filter(press_day_id=press_day["id"], removed=False)[0]
                post(console, f"{base}/owner/", {"contributor": first.id})
        if current == "05":
            while (state := console.get(f"{base}/").json())["round"]["speaker"]:
                post(console, f"{base}/turn/next/", {"turn": state["round"]["turn"]})
        if current == "07" and not Session.objects.get(press_day_id=press_day["id"]).revealed:
            post(console, f"{base}/reveal/")
        current = post(console, f"{base}/advance/", {"phase": current}).json()["phase"]["code"]


def email_for(name: str) -> str:
    """The email a test person joins with: one per name, as the room tells names apart."""
    return (re.sub(r"[^a-z0-9]", "", name.casefold()) or "someone") + "@example.com"


def join(client: Client, code: str, name: str, **extra):
    payload = {"code": code, "name": name, "email": email_for(name), **extra}
    return post(client, "/api/join/", payload)


def let_in(console: Client, press_day: dict, name: str) -> None:
    """The facilitator lets in `name`, who joined after 02."""
    contributor = Contributor.objects.get(press_day_id=press_day["id"], name=name)
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor.id}/acknowledge/"
    assert post(console, url).status_code == 200


# Create and ownership


def test_create_returns_a_join_code_and_a_screen_link(console):
    response = post(console, "/api/press-days/", VALID)
    assert response.status_code == 201
    body = response.json()
    assert body["decision_name"] == "Launch in April"
    assert body["edition_date"] == "2027-04-01"
    assert body["story"] == "We ship."
    assert body["phase"] == {"code": "02", "name": "Before we start"}
    assert len(body["join_code"]) == 6
    assert set(body["join_code"]) <= set(JOIN_CODE_ALPHABET)
    assert not set("0O1I") & set(JOIN_CODE_ALPHABET)
    token = body["screen_url"].removeprefix("/screen/").removesuffix("/")
    assert len(token) >= 40
    assert body["here"] == 0


def test_a_join_code_already_in_use_is_drawn_again(console, press_day, monkeypatch):
    Session.objects.update(join_code="AAAAAA")
    draws = iter("AAAAAA" + "BBBBBB")
    real_choice = models.secrets.choice

    def choice(alphabet):
        # Only the join code's draws; Django draws session keys with secrets.choice too.
        return next(draws) if alphabet == JOIN_CODE_ALPHABET else real_choice(alphabet)

    monkeypatch.setattr(models.secrets, "choice", choice)
    created = post(console, "/api/press-days/", VALID)
    assert created.status_code == 201
    assert created.json()["join_code"] == "BBBBBB"


@pytest.mark.parametrize(
    "change",
    [
        {"decision_name": ""},
        {"decision_name": "   "},
        {"decision_name": "x" * 121},
        {"decision_name": 7},
        {"edition_date": "2027-02-30"},
        {"edition_date": "20270401"},
        {"edition_date": "2027-W13-4"},
        {"edition_date": None},
        {"story": ""},
        {"story": "s" * 5001},
        {"story": ["We ship."]},
        {"success": "s" * 501},
        {"success": 7},
        {"success": ["It ships."]},
    ],
)
def test_create_refuses_bad_input(console, change):
    response = post(console, "/api/press-days/", {**VALID, **change})
    assert response.status_code == 400
    assert "error" in response.json()
    assert PressDay.objects.count() == 0


@pytest.mark.parametrize("body", [[], "not an object"])
def test_create_refuses_a_body_that_is_not_an_object(console, body):
    assert post(console, "/api/press-days/", body).status_code == 400


def test_create_accepts_the_longest_fields(console):
    payload = {**VALID, "decision_name": "x" * 120, "story": "s" * 5000, "success": "s" * 500}
    assert post(console, "/api/press-days/", payload).status_code == 201


def test_success_too_long_is_refused_with_its_own_error(console):
    response = post(console, "/api/press-days/", {**VALID, "success": "s" * 501})
    assert response.json() == {"error": "success must be text of at most 500 characters"}


@pytest.mark.parametrize(
    ("given", "stored"),
    [
        ({}, ""),
        ({"success": None}, ""),
        ({"success": "   "}, ""),
        ({"success": "  It ships on time.  "}, "It ships on time."),
        ({"success": " " + "s" * 500 + " "}, "s" * 500),
    ],
)
def test_create_stores_success_trimmed_or_empty(console, given, stored):
    response = post(console, "/api/press-days/", {**VALID, **given})
    assert response.status_code == 201
    assert response.json()["success"] == stored
    assert PressDay.objects.get().success == stored


def test_every_surface_carries_success(console):
    press_day = post(console, "/api/press-days/", {**VALID, "success": "It ships."}).json()
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    assert console.get(f"/api/press-days/{press_day['id']}/").json()["success"] == "It ships."
    assert Client().get(f"/api{press_day['screen_url']}").json()["success"] == "It ships."
    assert phone.get("/api/phone/").json()["success"] == "It ships."


def test_nothing_on_a_press_day_can_be_edited(console, press_day):
    url = f"/api/press-days/{press_day['id']}/"
    for method in ("put", "patch", "delete"):
        response = getattr(console, method)(url, data="{}", content_type="application/json")
        assert response.status_code == 405
    assert console.get(url).json()["decision_name"] == "Launch in April"


def test_list_shows_only_your_own_newest_first(console):
    first = post(console, "/api/press-days/", {**VALID, "decision_name": "First"}).json()
    second = post(console, "/api/press-days/", {**VALID, "decision_name": "Second"}).json()
    other = facilitator_client("subeditor")
    post(other, "/api/press-days/", {**VALID, "decision_name": "Theirs"})

    listed = console.get("/api/press-days/").json()["press_days"]
    assert [p["id"] for p in listed] == [second["id"], first["id"]]


def printed(press_day: dict) -> None:
    """The press day as printing leaves it: printed, with its session deleted."""
    PressDay.objects.filter(pk=press_day["id"]).update(printed_at=timezone.now())
    Session.objects.filter(press_day_id=press_day["id"]).delete()


def test_the_list_says_when_each_press_day_printed(console, clock):
    live = post(console, "/api/press-days/", {**VALID, "decision_name": "Live"}).json()
    done = post(console, "/api/press-days/", {**VALID, "decision_name": "Done"}).json()
    printed(done)
    listed = {p["id"]: p for p in console.get("/api/press-days/").json()["press_days"]}
    assert listed[live["id"]]["printed_at"] is None
    assert listed[live["id"]]["phase"]["code"] == "02"
    assert listed[done["id"]]["printed_at"] == clock.now.isoformat()
    assert listed[done["id"]]["phase"] == {"code": "10", "name": "Corrected edition"}


def test_joining_a_printed_press_day_is_not_found(press_day):
    printed(press_day)
    response = join(Client(), press_day["join_code"], "Ana")
    assert response.status_code == 404
    assert response.json()["error"] == "No press day has that code."


def facilitator_endpoints(press_day: dict, contributor_id: int) -> list[tuple[str, str]]:
    base = f"/api/press-days/{press_day['id']}"
    return [
        ("get", f"{base}/"),
        ("post", f"{base}/advance/"),
        ("post", f"{base}/contributors/{contributor_id}/remove/"),
        ("post", f"{base}/contributors/{contributor_id}/acknowledge/"),
        ("post", f"{base}/contributors/{contributor_id}/rejoin-code/"),
    ]


def call(client: Client, method: str, url: str):
    if method == "get":
        return client.get(url)
    return post(client, url, {"phase": "02"})


def test_signed_out_every_facilitator_endpoint_returns_401(press_day):
    contributor = join(Client(), press_day["join_code"], "Ana").json()
    contributor_id = Contributor.objects.get(name="Ana").id
    assert contributor["name"] == "Ana"
    signed_out = Client()
    assert signed_out.get("/api/press-days/").status_code == 401
    assert post(signed_out, "/api/press-days/", VALID).status_code == 401
    for method, url in facilitator_endpoints(press_day, contributor_id):
        assert call(signed_out, method, url).status_code == 401, url


def test_another_facilitators_press_day_is_not_found(press_day):
    join(Client(), press_day["join_code"], "Ana")
    contributor_id = Contributor.objects.get(name="Ana").id
    other = facilitator_client("subeditor")
    code_before = Seat.objects.get().rejoin_code
    for method, url in facilitator_endpoints(press_day, contributor_id):
        assert call(other, method, url).status_code == 404, url
    assert Session.objects.get().phase == "02"
    assert not Contributor.objects.get().removed
    assert Seat.objects.get().rejoin_code == code_before


def test_a_contributor_of_another_press_day_is_not_found(console, press_day):
    elsewhere = post(console, "/api/press-days/", VALID).json()
    join(Client(), elsewhere["join_code"], "Ana")
    contributor_id = Contributor.objects.get(name="Ana").id
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/"
    assert post(console, url).status_code == 404
    assert not Contributor.objects.get().removed


# Join, late join and remove


def test_join_lets_anyone_with_the_code_in_and_remembers_them(console, press_day, clock):
    phone = Client()
    response = join(phone, press_day["join_code"].lower(), "  Ana  ")
    assert response.status_code == 201
    body = response.json()
    rejoin_code = body.pop("rejoin_code")
    assert len(rejoin_code) == 6
    assert set(rejoin_code) <= set(JOIN_CODE_ALPHABET)
    assert body == {
        "removed": False,
        "id": Contributor.objects.get().id,
        "joined_late": False,
        "waiting": False,
        "join_code": press_day["join_code"],
        "name": "Ana",
        "decision_name": "Launch in April",
        "edition_date": "2027-04-01",
        "story": "We ship.",
        "success": "",
        "phase": {"code": "02", "name": "Before we start"},
        "seconds_left": None,
        "phase_clock": {"budget_seconds": 180, "elapsed_seconds": 0},
        "prompt_at_seconds_left": 150,
        "confidence_sealed": False,
        "confidence_count": {"in": 0, "of": 1},
        "owner": False,
        "round": None,
        "question": None,
        "vote": None,
        "correction": None,
        "closing": None,
        "notes": [],
    }
    assert phone.get("/api/phone/").json()["name"] == "Ana"
    state = console.get(f"/api/press-days/{press_day['id']}/").json()
    assert state["here"] == 1
    assert [c["name"] for c in state["contributors"]] == ["Ana"]
    assert state["contributors"][0]["joined_late"] is False
    assert rejoin_code not in json.dumps(state)


def test_unknown_code_is_not_found():
    assert join(Client(), "ZZZZZZ", "Ana").status_code == 404
    assert Contributor.objects.count() == 0


@pytest.mark.parametrize(
    "payload",
    [
        {"code": 5},
        {"code": None},
        {"name": None},
        {"name": ""},
        {"name": "   "},
        {"name": "n" * 41},
    ],
)
def test_join_refuses_bad_input(press_day, payload):
    payload = {"code": press_day["join_code"], "name": "Ana", **payload}
    assert post(Client(), "/api/join/", payload).status_code == 400
    assert Contributor.objects.count() == 0


def test_join_accepts_the_longest_name(press_day):
    assert join(Client(), press_day["join_code"], "n" * 40).status_code == 201


@pytest.mark.parametrize(
    ("taken", "again"), [("Ana", "ana"), ("Émile", "émile"), ("Straße", "STRASSE")]
)
def test_a_name_already_in_the_room_is_refused(press_day, taken, again):
    join(Client(), press_day["join_code"], taken)
    response = join(Client(), press_day["join_code"], again)
    assert response.status_code == 400
    assert Contributor.objects.count() == 1


def test_a_removed_contributors_name_is_free_again(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/")
    other = join(Client(), press_day["join_code"], "Ana", email="another.ana@example.com")
    assert other.status_code == 201


def test_joining_at_the_last_phase_is_refused(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "10")
    assert join(Client(), press_day["join_code"], "Ben").status_code == 409
    assert Contributor.objects.count() == 1


def test_joining_again_from_the_same_browser_keeps_one_place(press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    again = join(phone, press_day["join_code"], "Someone else")
    assert again.status_code == 200
    assert again.json()["name"] == "Ana"
    assert Contributor.objects.count() == 1


def test_a_late_joiner_waits_until_the_facilitator_lets_them_in(console, press_day):
    advance_to(console, press_day, "03")
    phone = Client()
    joined = join(phone, press_day["join_code"], "Ben")
    assert joined.status_code == 201
    assert (joined.json()["joined_late"], joined.json()["waiting"]) == (True, True)
    base = f"/api/press-days/{press_day['id']}"
    ben = console.get(f"{base}/").json()["contributors"][0]
    assert ben["joined_late"] is True
    assert ben["late_acknowledged"] is False

    acknowledged = post(console, f"{base}/contributors/{ben['id']}/acknowledge/")
    assert acknowledged.status_code == 200
    assert acknowledged.json()["contributors"][0]["late_acknowledged"] is True
    assert phone.get("/api/phone/").json()["waiting"] is False
    # Letting someone in twice changes nothing.
    again = post(console, f"{base}/contributors/{ben['id']}/acknowledge/")
    assert again.status_code == 200
    assert again.json()["contributors"][0]["late_acknowledged"] is True


def test_an_on_time_contributor_is_never_waiting(press_day):
    state = join(Client(), press_day["join_code"], "Ana").json()
    assert (state["joined_late"], state["waiting"]) == (False, False)


PHONE_WRITES = [
    ("post", "/api/phone/confidence/"),
    ("post", "/api/phone/notes/"),
    ("patch", "/api/phone/notes/1/"),
    ("delete", "/api/phone/notes/1/"),
    ("post", "/api/phone/notes/1/already-said/"),
    ("delete", "/api/phone/notes/1/already-said/"),
    ("post", "/api/phone/notes/1/position/"),
    ("post", "/api/phone/turn/"),
    ("post", "/api/phone/questions/1/answer/"),
    ("post", "/api/phone/votes/"),
    ("post", "/api/phone/closing/"),
    ("post", "/api/phone/owners-call/"),
]


def test_every_phone_write_refuses_someone_waiting_to_be_let_in(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    cy = Client()
    join(cy, press_day["join_code"], "Cy")
    for method, url in PHONE_WRITES:
        response = cy.generic(method.upper(), url, "{}", content_type="application/json")
        assert response.status_code == 409, url
        assert response.json() == {"error": "Wait for the facilitator to let you in."}, url
    assert not Note.objects.exists()

    let_in(console, press_day, "Cy")
    assert add(cy, "Nobody told me").status_code == 201


def test_someone_waiting_is_not_counted_here_until_let_in(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "03")
    join(Client(), press_day["join_code"], "Ben")
    base = f"/api/press-days/{press_day['id']}"
    screen = f"/api{press_day['screen_url']}"
    assert console.get(f"{base}/").json()["here"] == 1
    assert Client().get(screen).json()["here"] == 1
    let_in(console, press_day, "Ben")
    assert console.get(f"{base}/").json()["here"] == 2
    assert Client().get(screen).json()["here"] == 2


def test_someone_waiting_cannot_be_marked_the_owner(console, press_day):
    advance_to(console, press_day, "03")
    join(Client(), press_day["join_code"], "Ben")
    ben = Contributor.objects.get(name="Ben").id
    url = f"/api/press-days/{press_day['id']}/owner/"
    refused = post(console, url, {"contributor": ben})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Let them in first."}
    assert PressDay.objects.get().owner is None
    let_in(console, press_day, "Ben")
    assert post(console, url, {"contributor": ben}).status_code == 200


def test_an_on_time_join_has_nothing_to_acknowledge(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    contributor_id = Contributor.objects.get().id
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/acknowledge/"
    assert post(console, url).status_code == 400


def test_removed_contributor_sees_it_and_cannot_rejoin_from_that_browser(console, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    contributor_id = Contributor.objects.get().id
    base = f"/api/press-days/{press_day['id']}"
    removed = post(console, f"{base}/contributors/{contributor_id}/remove/")
    assert removed.status_code == 200
    assert removed.json()["here"] == 0
    assert removed.json()["contributors"] == []

    assert phone.get("/api/phone/").json() == {"removed": True}
    assert join(phone, press_day["join_code"], "Ana again").status_code == 403

    # Joining another press day doesn't clear it.
    elsewhere = post(console, "/api/press-days/", VALID).json()
    assert join(phone, elsewhere["join_code"], "Ana").status_code == 201
    assert join(phone, press_day["join_code"], "Ana").status_code == 403


def test_phone_without_a_place_is_not_found():
    assert Client().get("/api/phone/").status_code == 404


# Contributors by email


@pytest.mark.parametrize(
    "email",
    [None, 7, ["ana@example.com"], "", "   ", "ana", "ana@", "@example.com", "ana @example.com"],
)  # fmt: skip
def test_join_refuses_a_missing_or_bad_email_before_looking_up_the_code(press_day, email):
    payload = {"code": press_day["join_code"], "name": "Ana", "email": email}
    refused = post(Client(), "/api/join/", payload)
    assert refused.status_code == 400
    assert refused.json() == {"error": "email must be an email address"}
    unknown = post(Client(), "/api/join/", {**payload, "code": "ZZZZZZ"})
    assert unknown.status_code == 400
    assert Contributor.objects.count() == 0


def test_join_refuses_an_email_over_254_characters_that_django_would_accept(press_day):
    # 64 + 1 + 63 + 1 + 63 + 1 + 63 = 256 characters, each part within Django's own limits.
    email = "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 63
    assert len(email) == 256
    assert join(Client(), press_day["join_code"], "Ana", email=email).status_code == 400
    longest = "a" * 64 + "@" + "b" * 63 + "." + "c" * 63 + "." + "d" * 61
    assert len(longest) == 254
    assert join(Client(), press_day["join_code"], "Ana", email=longest).status_code == 201


def test_join_keeps_the_email_trimmed_and_lower_cased(press_day):
    joined = join(Client(), press_day["join_code"], "Ana", email="  Ana.Lima@Example.COM ")
    assert joined.status_code == 201
    assert Contributor.objects.get().email == "ana.lima@example.com"


def test_the_email_takes_the_place_back_whatever_name_is_typed(press_day, ana_with_code):
    old_phone, code = ana_with_code
    new_phone = Client()
    back = join(new_phone, press_day["join_code"], "Someone", email="ana@example.com",
                rejoin_code=code)  # fmt: skip
    assert back.status_code == 200
    assert back.json()["name"] == "Ana"
    assert Contributor.objects.count() == 1
    assert old_phone.get("/api/phone/").json() == {"moved": True}


def test_a_name_in_the_room_under_another_email_is_refused(press_day):
    join(Client(), press_day["join_code"], "Ana")
    refused = join(Client(), press_day["join_code"], "ANA", email="ana.lima@example.com")
    assert refused.status_code == 400
    assert refused.json() == {"error": "Someone here already has that name. Add an initial."}
    assert Contributor.objects.count() == 1


def test_a_removed_email_is_refused_from_any_browser(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    ana = Contributor.objects.get()
    post(console, f"/api/press-days/{press_day['id']}/contributors/{ana.id}/remove/")
    refused = join(Client(), press_day["join_code"], "Ana Lima", email="ANA@example.com")
    assert refused.status_code == 403
    assert refused.json() == {"error": "The facilitator removed you from this press day."}
    assert Contributor.objects.count() == 1


def test_a_join_that_loses_the_race_for_its_email_is_asked_for_the_code(press_day, monkeypatch):
    real_create = Contributor.objects.create

    def other_browser_joins_first(**fields):
        # The lookup found nobody; the same email joins from another browser meanwhile.
        monkeypatch.setattr(Contributor.objects, "create", real_create)
        assert join(Client(), press_day["join_code"], "Ana").status_code == 201
        return real_create(**fields)

    monkeypatch.setattr(Contributor.objects, "create", other_browser_joins_first)
    lost = join(Client(), press_day["join_code"], "Ana Lima", email="ana@example.com")
    assert lost.status_code == 400
    assert lost.json()["needs_rejoin_code"] is True
    # The other browser's join ran inside this request's transaction here, so it is rolled back
    # with it; in the room it commits on its own.
    assert not Contributor.objects.filter(name="Ana Lima").exists()


def run_and_print(console: Client, clock, press_day: dict, at: float) -> None:
    advance_to(console, press_day, "10")
    clock.at(at)
    assert post(console, f"/api/press-days/{press_day['id']}/close/").status_code == 200


def new_press_day(console: Client, name: str) -> dict:
    return post(console, "/api/press-days/", {**VALID, "decision_name": name}).json()


def test_a_phone_lists_the_printed_editions_its_email_took_part_in(console, clock):
    first, second, live, removed_from, others = (
        new_press_day(console, name) for name in ["First", "Second", "Live", "Removed", "Others"]
    )
    phone = Client()
    for press_day in [first, second, live, removed_from]:
        # Each from a fresh browser, as the same person on another day.
        join(Client(), press_day["join_code"], "Ana")
    for press_day in [removed_from, others]:
        join(Client(), press_day["join_code"], "Ben")
    ana_removed = Contributor.objects.get(press_day_id=removed_from["id"], name="Ana")
    remove = f"/api/press-days/{removed_from['id']}/contributors/{ana_removed.id}/remove/"
    post(console, remove)
    join(phone, live["join_code"], "Ana", rejoin_code=Seat.objects.get(
        contributor__press_day_id=live["id"]).rejoin_code)  # fmt: skip
    # Newest first, which is not the order they were made in.
    for press_day, at in [(first, 100), (removed_from, 150), (second, 200), (others, 400)]:
        run_and_print(console, clock, press_day, at)

    listed = phone.get("/api/phone/editions/")
    assert listed.status_code == 200
    assert listed.json() == {
        "editions": [
            {"id": p["id"], "decision_name": p["decision_name"], "edition_date": "2027-04-01",
             "printed_at": PressDay.objects.get(pk=p["id"]).printed_at.isoformat()}
            for p in [second, first]
        ]
    }  # fmt: skip


def test_the_editions_list_matches_by_email_not_by_name(console, clock):
    by_email, by_name = new_press_day(console, "Same email"), new_press_day(console, "Same name")
    join(Client(), by_email["join_code"], "Ana Lima", email="ana@example.com")
    join(Client(), by_name["join_code"], "Ana", email="someone.else@example.com")
    run_and_print(console, clock, by_email, 100)
    run_and_print(console, clock, by_name, 200)
    phone = Client()
    join(phone, new_press_day(console, "Today")["join_code"], "Ana", email="ana@example.com")
    listed = phone.get("/api/phone/editions/").json()["editions"]
    assert [e["id"] for e in listed] == [by_email["id"]]


def test_a_removed_browser_still_lists_its_other_editions(console, clock):
    kept, removed_from = new_press_day(console, "Kept"), new_press_day(console, "Removed")
    join(Client(), kept["join_code"], "Ana")
    run_and_print(console, clock, kept, 100)
    phone = Client()
    join(phone, removed_from["join_code"], "Ana")
    ana = Contributor.objects.get(press_day_id=removed_from["id"])
    post(console, f"/api/press-days/{removed_from['id']}/contributors/{ana.id}/remove/")
    assert phone.get("/api/phone/").json() == {"removed": True}
    listed = phone.get("/api/phone/editions/").json()["editions"]
    assert [e["id"] for e in listed] == [kept["id"]]


def test_a_printed_phone_lists_its_editions_by_its_contributor_alone(console, clock, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    run_and_print(console, clock, press_day, 100)
    forget_the_rejoin_code(phone)
    listed = phone.get("/api/phone/editions/").json()["editions"]
    assert [e["id"] for e in listed] == [press_day["id"]]


def test_the_editions_list_needs_a_contributor(press_day, ana_with_code):
    assert Client().get("/api/phone/editions/").json() == {"error": "not joined"}
    assert Client().get("/api/phone/editions/").status_code == 404
    old_phone, code = ana_with_code
    rejoin(Client(), press_day, "Ana", code)
    moved = old_phone.get("/api/phone/editions/")
    assert moved.status_code == 404
    assert moved.json() == {"error": "not joined"}
    assert old_phone.get(f"/api/phone/editions/{press_day['id']}/").status_code == 404


def test_a_phone_reads_one_of_its_editions_without_votes(console, clock, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    PressDay.objects.filter(pk=press_day["id"]).update(owners_call="go")
    run_and_print(console, clock, press_day, 100)
    printed = PressDay.objects.get(pk=press_day["id"])
    printed.edition_items.create(
        rank=1,
        title="Lead",
        fix="Fix it",
        accepted=True,
        sign="Watch it",
        owner_name="Ben",
        votes=4,
    )
    reply = phone.get(f"/api/phone/editions/{press_day['id']}/")
    assert reply.status_code == 200
    assert reply.json() == {
        "decision_name": "Launch in April",
        "edition_date": "2027-04-01",
        "printed_at": printed.printed_at.isoformat(),
        "call": "go",
        "totals": printed.totals,
        "items": [
            {"id": printed.edition_items.get().id, "title": "Lead", "fix": "Fix it",
             "accepted": True, "owner": "Ben", "sign": "Watch it"},
        ],
    }  # fmt: skip


def test_an_edition_not_in_the_phones_list_is_not_found(console, clock, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    live = new_press_day(console, "Live")
    join(Client(), live["join_code"], "Ana")
    theirs = new_press_day(console, "Theirs")
    join(Client(), theirs["join_code"], "Ben")
    run_and_print(console, clock, theirs, 100)
    for pk in [live["id"], theirs["id"], 999_999]:
        assert phone.get(f"/api/phone/editions/{pk}/").status_code == 404, pk
    removed_from = new_press_day(console, "Removed")
    join(Client(), removed_from["join_code"], "Ana")
    join(Client(), removed_from["join_code"], "Ben")
    ana = Contributor.objects.get(press_day_id=removed_from["id"], name="Ana")
    post(console, f"/api/press-days/{removed_from['id']}/contributors/{ana.id}/remove/")
    run_and_print(console, clock, removed_from, 200)
    assert phone.get(f"/api/phone/editions/{removed_from['id']}/").status_code == 404


# What a phone's editions replies may carry; never an email, a vote or a name but the owner's.
EDITIONS_FIELDS = {
    "list": {"editions", "id", "decision_name", "edition_date", "printed_at"},
    "one": {"decision_name", "edition_date", "printed_at", "call", "totals", "items", "id",
            "title", "fix", "accepted", "owner", "sign", "confidence", "before", "after", "scale",
            "said_everything", "average", "yes", "of"},
}  # fmt: skip


def test_the_editions_replies_carry_no_more_than_their_allow_list(console, clock, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    run_and_print(console, clock, press_day, 100)
    PressDay.objects.filter(pk=press_day["id"]).update(
        totals={"confidence": {"before": "30", "after": "40", "scale": 100},
                "said_everything": {"average": "3.8", "yes": None, "of": 5}}
    )  # fmt: skip
    PressDay.objects.get(pk=press_day["id"]).edition_items.create(
        rank=1, title="Lead", fix="F", sign="S", owner_name="Ben", votes=4
    )
    replies = {
        "list": phone.get("/api/phone/editions/").json(),
        "one": phone.get(f"/api/phone/editions/{press_day['id']}/").json(),
    }
    for which, reply in replies.items():
        assert keys(reply) <= EDITIONS_FIELDS[which], (which, keys(reply) - EDITIONS_FIELDS[which])
        assert "ana@example.com" not in json.dumps(reply)


def test_only_the_console_carries_contributors_emails(console, clock, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    base = f"/api/press-days/{press_day['id']}/"
    assert [c["email"] for c in console.get(base).json()["contributors"]] == ["ana@example.com"]
    others = [phone.get("/api/phone/"), Client().get(f"/api{press_day['screen_url']}"),
              console.get("/api/press-days/")]  # fmt: skip
    for reply in others:
        assert "ana@example.com" not in reply.content.decode()
    run_and_print(console, clock, press_day, 100)
    assert [c["email"] for c in console.get(base).json()["contributors"]] == ["ana@example.com"]
    for reply in [phone.get("/api/phone/"), Client().get(f"/api{press_day['screen_url']}")]:
        assert "ana@example.com" not in reply.content.decode()


# Advance


def test_advance_moves_through_the_phases_in_order_and_stops_at_the_last(console, press_day, clock):
    url = f"/api/press-days/{press_day['id']}/advance/"
    join(Client(), press_day["join_code"], "Ana")
    owner = {"contributor": Contributor.objects.get().id}
    post(console, f"/api/press-days/{press_day['id']}/owner/", owner)
    seen = ["02"]
    while seen[-1] != "10":
        if seen[-1] == "04":
            clock.at(settings.WRITING_SECONDS)
        if seen[-1] == "07":
            post(console, f"/api/press-days/{press_day['id']}/reveal/")
        response = post(console, url, {"phase": seen[-1]})
        assert response.status_code == 200
        seen.append(response.json()["phase"]["code"])
    assert seen == ["02", "03", "04", "05", "06b", "07", "08", "10"]
    assert list(PHASES) == seen
    assert post(console, url, {"phase": "10"}).status_code == 409


def test_a_stale_phase_is_refused_and_changes_nothing(console, press_day):
    url = f"/api/press-days/{press_day['id']}/advance/"
    post(console, url, {"phase": "02"})
    stale = post(console, url, {"phase": "02"})
    assert stale.status_code == 409
    assert Session.objects.get().phase == "03"


@pytest.mark.parametrize(
    "payload", [{}, {"phase": "09"}, {"phase": 2}, {"phase": []}, {"phase": {}}, []]
)
def test_advance_refuses_bad_input(console, press_day, payload):
    response = post(console, f"/api/press-days/{press_day['id']}/advance/", payload)
    assert response.status_code == 400
    assert Session.objects.get().phase == "02"


def test_an_advance_that_loses_a_race_is_refused(monkeypatch, console, press_day):
    """Another tab's advance lands after this request has read the press day."""
    real_next_phase = lifecycle.next_phase

    def other_tab_advances_first(phase):
        Session.objects.filter(press_day_id=press_day["id"]).update(phase="03")
        return real_next_phase(phase)

    monkeypatch.setattr(lifecycle, "next_phase", other_tab_advances_first)
    response = post(console, f"/api/press-days/{press_day['id']}/advance/", {"phase": "02"})
    assert response.status_code == 409
    assert Session.objects.get().phase == "03"


# What each surface sees


def test_phone_follows_the_phase(console, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    advance_to(console, press_day, "03")
    assert phone.get("/api/phone/").json()["phase"] == {"code": "03", "name": "The headline"}


def test_screen_shows_the_room_without_names(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    join(Client(), press_day["join_code"], "Ben")
    response = Client().get(f"/api{press_day['screen_url']}")
    assert response.status_code == 200
    assert response.json() == {
        "decision_name": "Launch in April",
        "edition_date": "2027-04-01",
        "story": "We ship.",
        "success": "",
        "join_code": press_day["join_code"],
        "phase": {"code": "02", "name": "Before we start"},
        "seconds_left": None,
        "phase_clock": {"budget_seconds": 180, "elapsed_seconds": 0},
        "writing_seconds": 300,
        "prompt_at_seconds_left": 150,
        "notes_so_far": None,
        "here": 2,
        "round": None,
        "board": None,
        "vote": None,
        "correction": None,
        "closing": None,
    }
    assert b"Ana" not in response.content
    assert b"Ben" not in response.content


def test_unknown_screen_token_is_not_found():
    assert Client().get("/api/screen/not-a-token/").status_code == 404


# CSRF


def test_every_write_refuses_a_request_without_a_csrf_token(press_day):
    ana_code = join(Client(), press_day["join_code"], "Ana").json()["rejoin_code"]
    contributor_id = Contributor.objects.get().id
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    base = f"/api/press-days/{press_day['id']}"
    writes = [
        ("/api/press-days/", VALID),
        (f"{base}/advance/", {"phase": "02"}),
        (f"{base}/contributors/{contributor_id}/remove/", None),
        (f"{base}/contributors/{contributor_id}/acknowledge/", None),
        (f"{base}/contributors/{contributor_id}/rejoin-code/", None),
        ("/api/join/", {"code": press_day["join_code"], "name": "Ben", "email": "ben@example.com"}),
    ]
    for url, payload in writes:
        assert post(strict, url, payload).status_code == 403, url
    # Signed out, the CSRF check answers before the sign-in check.
    assert post(Client(enforce_csrf_checks=True), "/api/press-days/", VALID).status_code == 403
    assert PressDay.objects.count() == 1
    assert Session.objects.get().phase == "02"
    assert Contributor.objects.filter(removed=False).count() == 1
    assert Seat.objects.get().rejoin_code == ana_code

    strict.get("/api/csrf/")
    token = strict.cookies["csrftoken"].value
    created = post(strict, "/api/press-days/", VALID, HTTP_X_CSRFTOKEN=token)
    assert created.status_code == 201
    joined = post(strict, "/api/join/", writes[-1][1], HTTP_X_CSRFTOKEN=token)
    assert joined.status_code == 201


# Rejoin code


def rejoin(client: Client, press_day: dict, name: str, code: object):
    return join(client, press_day["join_code"], name, rejoin_code=code)


def issue_rejoin_code(console: Client, press_day: dict, contributor_id: int):
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/rejoin-code/"
    return post(console, url)


@pytest.fixture
def ana_with_code(press_day) -> tuple[Client, str]:
    """Ana's phone, and the rejoin code it shows."""
    phone = Client()
    return phone, join(phone, press_day["join_code"], "Ana").json()["rejoin_code"]


def test_the_rejoin_code_is_only_in_the_contributors_own_phone_state(
    console, press_day, ana_with_code
):
    phone, code = ana_with_code
    ben = Client()
    join(ben, press_day["join_code"], "Ben")
    assert phone.get("/api/phone/").json()["rejoin_code"] == code
    assert code not in ben.get("/api/phone/").content.decode()
    assert code not in console.get(f"/api/press-days/{press_day['id']}/").content.decode()
    assert code not in Client().get(f"/api{press_day['screen_url']}").content.decode()


def test_a_taken_email_without_a_code_asks_for_one(press_day, ana_with_code):
    response = join(Client(), press_day["join_code"], "Someone", email="  ANA@Example.com ")
    assert response.status_code == 400
    assert response.json() == {
        "error": "That email already has a place here. If it's yours, enter your rejoin code.",
        "needs_rejoin_code": True,
    }
    assert Contributor.objects.count() == 1


def test_a_wrong_code_is_refused_and_counted(press_day, ana_with_code):
    response = rejoin(Client(), press_day, "Ana", "ZZZZZZ")
    assert response.status_code == 400
    assert response.json() == {"error": "That rejoin code doesn't match."}
    assert Seat.objects.get().wrong_rejoin_codes == 1


def test_a_code_with_an_email_nobody_has_is_refused_rather_than_joining(press_day, ana_with_code):
    _, code = ana_with_code
    response = rejoin(Client(), press_day, "Anna", code)
    assert response.status_code == 400
    assert response.json() == {"error": "Nobody here has that email"}
    assert Contributor.objects.count() == 1


@pytest.mark.parametrize("code", [7, ["ABC234"], {"code": "ABC234"}, True])
def test_a_rejoin_code_that_is_not_text_is_refused(press_day, ana_with_code, code):
    assert rejoin(Client(), press_day, "Ana", code).status_code == 400
    assert Seat.objects.get().wrong_rejoin_codes == 0


def test_a_blank_rejoin_code_is_no_code_so_a_new_name_still_joins(press_day):
    assert rejoin(Client(), press_day, "Ana", "  ").status_code == 201


def test_the_right_code_moves_the_place_to_this_browser(console, press_day, ana_with_code):
    old_phone, code = ana_with_code
    advance_to(console, press_day, "04")
    new_phone = Client()

    response = rejoin(new_phone, press_day, " ana ", code.lower())
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Ana"
    assert body["phase"] == {"code": "04", "name": "Off the record"}
    assert body["rejoin_code"] != code
    assert Contributor.objects.count() == 1
    assert new_phone.get("/api/phone/").json() == body

    # The browser that held the place holds nothing now, and can't get it back without the code.
    assert old_phone.get("/api/phone/").json() == {"moved": True}
    taken = join(old_phone, press_day["join_code"], "Ana")
    assert taken.status_code == 400
    assert "rejoin_code" not in taken.json()
    assert rejoin(old_phone, press_day, "Ana", code).status_code == 400
    assert new_phone.get("/api/phone/").json()["rejoin_code"] == body["rejoin_code"]

    # Like any other browser, it can take the place back with the current code.
    back = rejoin(old_phone, press_day, "Ana", body["rejoin_code"])
    assert back.status_code == 200
    assert new_phone.get("/api/phone/").json() == {"moved": True}


def test_a_rejoin_code_works_once(press_day, ana_with_code):
    _, code = ana_with_code
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200
    assert rejoin(Client(), press_day, "Ana", code).status_code == 400


def test_rejoining_works_at_the_last_phase(console, press_day, ana_with_code):
    _, code = ana_with_code
    advance_to(console, press_day, "10")
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200
    assert join(Client(), press_day["join_code"], "Ben").status_code == 409


def test_of_two_browsers_sending_the_right_code_at_once_one_gets_the_place(
    monkeypatch, press_day, ana_with_code
):
    _, code = ana_with_code
    real_new_rejoin_code = lifecycle.new_rejoin_code

    def other_browser_rejoins_first():
        Seat.objects.update(rejoin_code="OTHER2")
        return real_new_rejoin_code()

    monkeypatch.setattr(lifecycle, "new_rejoin_code", other_browser_rejoins_first)
    late = Client()
    response = rejoin(late, press_day, "Ana", code)
    assert response.status_code == 400
    assert Seat.objects.get().rejoin_code == "OTHER2"
    assert late.get("/api/phone/").status_code == 404


def test_a_removed_browser_is_refused_before_its_code_is_checked(console, press_day, ana_with_code):
    phone, _ = ana_with_code
    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/")
    other = "another.ana@example.com"
    join(Client(), press_day["join_code"], "Ana", email=other)
    refused = join(phone, press_day["join_code"], "Ana", email=other, rejoin_code="ZZZZZZ")
    assert refused.status_code == 403
    assert Seat.objects.get(contributor__removed=False).wrong_rejoin_codes == 0


def lock(press_day: dict) -> None:
    for _ in range(5):
        assert rejoin(Client(), press_day, "Ana", "ZZZZZZ").status_code == 400


def test_five_wrong_codes_lock_the_place_even_against_the_right_code(
    console, press_day, ana_with_code
):
    phone, code = ana_with_code
    lock(press_day)
    refused = rejoin(Client(), press_day, "Ana", code)
    assert refused.status_code == 409
    assert refused.json() == {"error": "Ask the facilitator for a new rejoin code"}
    # A taken name without a code is still asked for one, and the holder keeps the place.
    assert join(Client(), press_day["join_code"], "Ana").status_code == 400
    assert phone.get("/api/phone/").json()["name"] == "Ana"
    contributors = console.get(f"/api/press-days/{press_day['id']}/").json()["contributors"]
    assert [c["locked"] for c in contributors] == [True]


def test_four_wrong_codes_do_not_lock_the_place(press_day, ana_with_code):
    _, code = ana_with_code
    for _ in range(4):
        rejoin(Client(), press_day, "Ana", "ZZZZZZ")
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200


def test_a_new_rejoin_code_unlocks_and_cuts_off_the_holder(console, press_day, ana_with_code):
    phone, old_code = ana_with_code
    contributor_id = Contributor.objects.get().id
    lock(press_day)

    response = issue_rejoin_code(console, press_day, contributor_id)
    assert response.status_code == 200
    body = response.json()
    issued = body["issued_rejoin_code"]
    assert issued["name"] == "Ana"
    assert issued["code"] != old_code
    assert body["contributors"][0]["locked"] is False
    # Shown once: the console's own state never carries it.
    state = console.get(f"/api/press-days/{press_day['id']}/").content.decode()
    assert issued["code"] not in state

    assert phone.get("/api/phone/").json() == {"moved": True}
    assert rejoin(Client(), press_day, "Ana", old_code).status_code == 400
    new_phone = Client()
    assert rejoin(new_phone, press_day, "Ana", issued["code"]).status_code == 200
    assert new_phone.get("/api/phone/").json()["name"] == "Ana"


def test_a_new_rejoin_code_for_a_removed_contributor_is_not_found(
    console, press_day, ana_with_code
):
    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/")
    assert issue_rejoin_code(console, press_day, contributor_id).status_code == 404


def forget_the_rejoin_code(phone: Client) -> None:
    """Make the session hold no rejoin code."""
    session = phone.session
    del session[access.REJOIN_CODE_KEY]
    session.save()


def test_a_session_without_a_code_is_cut_off_from_a_place_taken_since(press_day, ana_with_code):
    phone, _ = ana_with_code
    forget_the_rejoin_code(phone)
    assert phone.get("/api/phone/").json() == {"moved": True}


def test_a_rejoin_code_with_other_characters_is_just_wrong(press_day, ana_with_code):
    response = rejoin(Client(), press_day, "Ana", "ÄBC234")
    assert response.status_code == 400
    assert Seat.objects.get().wrong_rejoin_codes == 1


# Confidence (02)


@pytest.fixture
def ana(press_day) -> Client:
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    return phone


def seal(phone: Client, payload: object):
    return post(phone, "/api/phone/confidence/", payload)


def test_a_browser_cut_off_by_a_rejoin_cannot_write(press_day, ana):
    code = ana.get("/api/phone/").json()["rejoin_code"]
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200
    assert seal(ana, {"confidence": 30}).status_code == 404
    assert Seat.objects.get().confidence is None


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


def test_a_browser_without_a_contributor_cannot_answer(console, press_day, ana):
    assert seal(Client(), {"confidence": 4}).status_code == 404
    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/")
    assert seal(ana, {"confidence": 4}).status_code == 404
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


# Writing time (04)


@pytest.fixture
def writing(console, press_day, ana, clock) -> dict:
    """Ana's press day, its writing time started at the clock's start."""
    advance_to(console, press_day, "04")
    return press_day


def seconds_left(client: Client, url: str) -> int | None:
    return client.get(url).json()["seconds_left"]


def test_advancing_into_04_starts_the_writing_time(writing, clock):
    assert Session.objects.get().writing_started_at == clock.start


@pytest.mark.parametrize(
    ("elapsed", "left"),
    [
        (0, 300),
        (0.6, 300),
        (1, 299),
        (150, 150),
        (299.2, 1),
        (299.6, 1),
        (300, 0),
        (301, 0),
        (9999, 0),
    ],
)
def test_every_state_endpoint_carries_the_time_left_rounded_up(
    console, writing, ana, clock, elapsed, left
):
    clock.at(elapsed)
    assert seconds_left(console, f"/api/press-days/{writing['id']}/") == left
    assert seconds_left(ana, "/api/phone/") == left
    assert seconds_left(Client(), f"/api{writing['screen_url']}") == left


@pytest.mark.parametrize("phase", ["02", "03", "05"])
def test_time_left_is_null_outside_04(console, press_day, ana, clock, phase):
    advance_to(console, press_day, phase)
    assert seconds_left(console, f"/api/press-days/{press_day['id']}/") is None
    assert seconds_left(ana, "/api/phone/") is None
    assert seconds_left(Client(), f"/api{press_day['screen_url']}") is None


def test_advancing_from_04_waits_for_the_writing_time(console, writing, clock):
    url = f"/api/press-days/{writing['id']}/advance/"
    post(
        console,
        f"/api/press-days/{writing['id']}/owner/",
        {"contributor": Contributor.objects.get().id},
    )
    clock.at(299.9)
    refused = post(console, url, {"phase": "04"})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Writing time isn't over."}
    assert Session.objects.get().phase == "04"

    clock.at(300)
    assert post(console, url, {"phase": "04"}).json()["phase"]["code"] == "05"


def test_a_shorter_writing_time_counts_down_from_its_own_length(
    console, press_day, ana, clock, settings
):
    settings.WRITING_SECONDS = 60
    advance_to(console, press_day, "04")
    url = f"/api/press-days/{press_day['id']}/advance/"
    post(
        console,
        f"/api/press-days/{press_day['id']}/owner/",
        {"contributor": Contributor.objects.get().id},
    )
    assert seconds_left(ana, "/api/phone/") == 60

    clock.at(59.9)
    assert seconds_left(ana, "/api/phone/") == 1
    assert post(console, url, {"phase": "04"}).status_code == 409

    clock.at(60)
    assert seconds_left(ana, "/api/phone/") == 0
    assert post(console, url, {"phase": "04"}).json()["phase"]["code"] == "05"


@pytest.mark.parametrize(("writing_seconds", "prompt_at"), [(300, 150), (60, 30), (61, 30)])
def test_console_and_phone_carry_when_the_prompt_appears(
    console, press_day, ana, settings, writing_seconds, prompt_at
):
    settings.WRITING_SECONDS = writing_seconds
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    assert console_state["prompt_at_seconds_left"] == prompt_at
    assert ana.get("/api/phone/").json()["prompt_at_seconds_left"] == prompt_at


@pytest.mark.parametrize("phase", ["02", "03", "04", "printed"])
@pytest.mark.parametrize("writing_seconds", [300, 90])
def test_console_and_screen_carry_the_writing_time_and_the_phone_does_not(
    console, press_day, ana, settings, phase, writing_seconds
):
    settings.WRITING_SECONDS = writing_seconds
    if phase == "printed":
        printed(press_day)
    else:
        advance_to(console, press_day, phase)
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    screen_state = Client().get(f"/api{press_day['screen_url']}").json()
    assert console_state["writing_seconds"] == writing_seconds
    assert screen_state["writing_seconds"] == writing_seconds
    if phase != "printed":
        assert "writing_seconds" not in ana.get("/api/phone/").json()


# Notes


def add(phone: Client, text: object):
    return post(phone, "/api/phone/notes/", {"text": text})


def patch(phone: Client, note_id: int, payload: object):
    body = json.dumps(payload)
    return phone.patch(f"/api/phone/notes/{note_id}/", data=body, content_type="application/json")


def delete(phone: Client, note_id: int):
    return phone.delete(f"/api/phone/notes/{note_id}/")


def test_notes_are_added_newest_last(writing, ana, clock):
    first = add(ana, "  No budget  ")
    assert first.status_code == 201
    clock.at(10)
    add(ana, "We hired late")
    notes = ana.get("/api/phone/").json()["notes"]
    assert [n["text"] for n in notes] == ["No budget", "We hired late"]


def test_a_note_is_edited_and_deleted(writing, ana):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    edited = patch(ana, note_id, {"text": " Too little budget "})
    assert edited.status_code == 200
    assert edited.json()["notes"] == [
        {
            "id": note_id,
            "text": "Too little budget",
            "shared": False,
            "already_said": None,
            "since_prompt": False,
        }
    ]

    deleted = delete(ana, note_id)
    assert deleted.status_code == 200
    assert deleted.json()["notes"] == []
    assert Note.objects.count() == 0


@pytest.mark.parametrize("text", ["x" * 280, "😀" * 280, " " + "x" * 280 + "\n"])
def test_a_note_may_be_280_characters_after_trimming(writing, ana, text):
    assert add(ana, text).status_code == 201


@pytest.mark.parametrize("text", ["", "   \n", "x" * 281, "😀" * 281, None, 7, ["x"]])
def test_a_note_outside_1_to_280_characters_is_refused(writing, ana, text):
    assert add(ana, text).status_code == 400
    add(ana, "No budget")
    note_id = Note.objects.get().id
    assert patch(ana, note_id, {"text": text}).status_code == 400
    assert Note.objects.get().text == "No budget"


def test_a_note_body_must_be_an_object(writing, ana):
    assert post(ana, "/api/phone/notes/", ["No budget"]).status_code == 400


def test_another_contributors_note_or_an_unknown_one_is_not_found(console, writing, ana):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ben, "Ben's reason")
    bens = Note.objects.get().id
    assert patch(ana, bens, {"text": "Mine now"}).status_code == 404
    assert delete(ana, bens).status_code == 404
    assert patch(ana, bens + 1, {"text": "Mine now"}).status_code == 404
    assert Note.objects.get().text == "Ben's reason"


def writing_counts(console: Client, press_day: dict, ana: Client) -> dict:
    """What each surface says about the notes written since the prompt."""
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    return {
        "console": {c["name"]: c["notes_since_prompt"] for c in console_state["contributors"]},
        "screen": Client().get(f"/api{press_day['screen_url']}").json()["notes_so_far"],
        "phone": [n["since_prompt"] for n in ana.get("/api/phone/").json()["notes"]],
    }


def test_notes_count_as_since_the_prompt_from_the_moment_it_appears(console, writing, ana, clock):
    add(ana, "Before")
    clock.at(149)
    add(ana, "Just before")
    assert writing_counts(console, writing, ana) == {
        "console": {"Ana": 0},
        "screen": 2,
        "phone": [False, False],
    }
    clock.at(150)
    add(ana, "At the prompt")
    clock.at(200)
    add(ana, "After")
    assert writing_counts(console, writing, ana) == {
        "console": {"Ana": 2},
        "screen": 4,
        "phone": [False, False, True, True],
    }


def test_the_prompt_moment_follows_the_writing_time(console, press_day, ana, clock, settings):
    settings.WRITING_SECONDS = 61
    advance_to(console, press_day, "04")
    clock.at(30)
    add(ana, "Open")
    clock.at(31)
    add(ana, "Prompt")
    assert writing_counts(console, press_day, ana)["phone"] == [False, True]


def test_an_edited_note_keeps_its_group_and_a_deleted_one_leaves_both_counts(
    console, writing, ana, clock
):
    add(ana, "Before")
    before = Note.objects.get().id
    clock.at(200)
    add(ana, "After")
    after = Note.objects.get(text="After").id
    assert patch(ana, before, {"text": "Edited later"}).status_code == 200
    assert writing_counts(console, writing, ana)["phone"] == [False, True]
    delete(ana, after)
    assert writing_counts(console, writing, ana) == {
        "console": {"Ana": 0},
        "screen": 1,
        "phone": [False],
    }


def test_the_screen_counts_every_active_seats_notes_without_names(console, writing, ana, clock):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ana, "ANA-REASON")
    add(ben, "BEN-REASON")
    add(ben, "BEN-REASON-2")
    response = Client().get(f"/api{writing['screen_url']}")
    assert response.json()["notes_so_far"] == 3
    assert b"Ben" not in response.content and b"REASON" not in response.content
    ben_id = Contributor.objects.get(name="Ben").id
    post(console, f"/api/press-days/{writing['id']}/contributors/{ben_id}/remove/")
    assert writing_counts(console, writing, ana)["screen"] == 1


@pytest.mark.parametrize("phase", ["02", "03", "05", "printed"])
def test_since_prompt_counts_are_null_outside_live_writing(console, press_day, ana, phase):
    if phase == "printed":
        printed(press_day)
    else:
        advance_to(console, press_day, phase)
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    screen_state = Client().get(f"/api{press_day['screen_url']}").json()
    assert [c["notes_since_prompt"] for c in console_state["contributors"]] == [None]
    assert screen_state["notes_so_far"] is None
    assert screen_state["prompt_at_seconds_left"] == 150


def test_notes_keep_since_prompt_on_the_phone_after_writing(console, writing, ana, clock):
    add(ana, "Before")
    clock.at(200)
    add(ana, "After")
    clock.at(300)
    advance_to(console, writing, "05")
    assert writing_counts(console, writing, ana)["phone"] == [False, True]


def test_a_browser_without_an_active_contributor_cannot_write_notes(console, writing, ana):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    stranger = Client()
    assert add(stranger, "Hello").status_code == 404
    assert patch(stranger, note_id, {"text": "Hello"}).status_code == 404
    assert delete(stranger, note_id).status_code == 404

    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{writing['id']}/contributors/{contributor_id}/remove/")
    assert add(ana, "Hello").status_code == 404
    assert patch(ana, note_id, {"text": "Hello"}).status_code == 404
    assert delete(ana, note_id).status_code == 404
    # Kept until the sharing round ends.
    assert Note.objects.get().text == "No budget"


@pytest.mark.parametrize("phase", ["02", "03"])
def test_notes_cannot_be_written_before_04(console, press_day, ana, phase):
    advance_to(console, press_day, phase)
    assert add(ana, "No budget").status_code == 409
    assert Note.objects.count() == 0


def test_every_note_write_is_refused_once_writing_has_closed(writing, ana, clock):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    clock.at(300)
    for response in (add(ana, "Late"), patch(ana, note_id, {"text": "Late"}), delete(ana, note_id)):
        assert response.status_code == 409
        assert response.json() == {"error": "Writing time is over"}
    assert [n.text for n in Note.objects.all()] == ["No budget"]


def test_notes_cannot_be_written_after_04(console, writing, ana, clock):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    clock.at(300)
    advance_to(console, writing, "05")
    assert add(ana, "Late").status_code == 409
    assert patch(ana, note_id, {"text": "Late"}).status_code == 409
    assert delete(ana, note_id).status_code == 409


def test_bad_input_is_refused_before_closed_time(writing, ana, clock):
    clock.at(300)
    assert add(ana, "").status_code == 400


def test_a_late_joiner_in_04_writes_until_time_is_up(console, writing, clock):
    clock.at(200)
    cy = Client()
    join(cy, writing["join_code"], "Cy")
    let_in(console, writing, "Cy")
    assert add(cy, "Nobody told me").status_code == 201
    assert cy.get("/api/phone/").json()["seconds_left"] == 100


def move(phone: Client, note_id: int, payload: object):
    return post(phone, f"/api/phone/notes/{note_id}/position/", payload)


def texts(phone: Client) -> list[str]:
    return [n["text"] for n in phone.get("/api/phone/").json()["notes"]]


@pytest.fixture
def three_notes(writing, ana) -> list[int]:
    for text in ("One", "Two", "Three"):
        add(ana, text)
    return [n["id"] for n in ana.get("/api/phone/").json()["notes"]]


@pytest.mark.parametrize(
    ("index", "position", "expected"),
    [
        (2, 1, ["Three", "One", "Two"]),
        (0, 3, ["Two", "Three", "One"]),
        (1, 2, ["One", "Two", "Three"]),
        (0, 1, ["One", "Two", "Three"]),
    ],
)
def test_a_note_moves_to_the_place_asked(ana, three_notes, index, position, expected):
    moved = move(ana, three_notes[index], {"position": position})
    assert moved.status_code == 200
    assert [n["text"] for n in moved.json()["notes"]] == expected
    assert texts(ana) == expected


def test_a_new_note_lands_last_after_a_move(ana, three_notes, clock):
    move(ana, three_notes[2], {"position": 1})
    clock.at(10)
    add(ana, "Four")
    assert texts(ana) == ["Three", "One", "Two", "Four"]


def test_a_deleted_notes_gap_closes_at_the_next_move(ana, three_notes):
    delete(ana, three_notes[0])
    assert texts(ana) == ["Two", "Three"]
    move(ana, three_notes[2], {"position": 1})
    assert texts(ana) == ["Three", "Two"]
    assert sorted(Note.objects.values_list("position", flat=True)) == [1, 2]


@pytest.mark.parametrize(
    "payload",
    [
        ["position", 1],
        {},
        {"position": True},
        {"position": 2.0},
        {"position": "2"},
        {"position": None},
        {"position": 0},
        {"position": -1},
        {"position": 4},
    ],
)
def test_a_position_outside_1_to_the_note_count_is_refused(ana, three_notes, payload):
    refused = move(ana, three_notes[0], payload)
    assert refused.status_code == 400
    assert refused.json() == {
        "error": "position must be a whole number from 1 to the number of your notes"
    }
    assert texts(ana) == ["One", "Two", "Three"]


def test_another_contributors_note_cannot_be_moved(console, writing, ana, three_notes):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ben, "Ben's reason")
    bens = Note.objects.get(text="Ben's reason").id
    assert move(ana, bens, {"position": 1}).status_code == 404
    assert move(ana, max(three_notes) + 100, {"position": 1}).status_code == 404


def test_a_move_is_refused_once_writing_has_closed(ana, three_notes, clock):
    clock.at(300)
    refused = move(ana, three_notes[2], {"position": 1})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Writing time is over"}
    assert texts(ana) == ["One", "Two", "Three"]


def test_a_move_is_refused_after_04(console, writing, ana, three_notes, clock):
    clock.at(300)
    advance_to(console, writing, "05")
    assert move(ana, three_notes[2], {"position": 1}).status_code == 409


def test_a_move_needs_a_csrf_token(ana, three_notes):
    strict = Client(enforce_csrf_checks=True)
    strict.cookies = ana.cookies
    assert (
        post(strict, f"/api/phone/notes/{three_notes[2]}/position/", {"position": 1}).status_code
        == 403
    )
    assert texts(ana) == ["One", "Two", "Three"]


def test_a_move_that_loses_the_race_with_printing_is_refused(
    writing, ana, three_notes, monkeypatch
):
    real = actions.json_object

    def printed_meanwhile(request):
        PressDay.objects.filter(pk=writing["id"]).update(printed_at=timezone.now())
        Session.objects.filter(press_day_id=writing["id"]).delete()
        return real(request)

    monkeypatch.setattr(actions, "json_object", printed_meanwhile)
    refused = move(ana, three_notes[2], {"position": 1})
    assert refused.status_code == 409
    assert refused.json() == {"error": "The edition has printed."}


def test_a_move_that_loses_the_race_with_time_up_is_refused(ana, three_notes, clock, monkeypatch):
    real = actions.json_object

    def time_up_meanwhile(request):
        clock.at(300)
        return real(request)

    monkeypatch.setattr(actions, "json_object", time_up_meanwhile)
    assert move(ana, three_notes[2], {"position": 1}).status_code == 409
    monkeypatch.undo()
    assert texts(ana) == ["One", "Two", "Three"]


def test_a_move_that_loses_the_race_with_the_end_of_04_is_refused(
    writing, ana, three_notes, monkeypatch
):
    real = actions.json_object

    def advanced_meanwhile(request):
        Session.objects.filter(press_day_id=writing["id"]).update(phase="05")
        return real(request)

    monkeypatch.setattr(actions, "json_object", advanced_meanwhile)
    refused = move(ana, three_notes[2], {"position": 1})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Writing time is over"}
    monkeypatch.undo()
    assert [n.position for n in Note.objects.order_by("id")] == [1, 2, 3]


def test_the_phone_state_gives_no_position(ana, three_notes):
    for n in ana.get("/api/phone/").json()["notes"]:
        assert set(n) == {"id", "text", "shared", "already_said", "since_prompt"}


def test_two_tabs_on_one_phone_each_add_their_note(writing, ana):
    tab = Client()
    tab.cookies = ana.cookies
    add(ana, "From the first tab")
    add(tab, "From the second tab")
    texts = [n["text"] for n in ana.get("/api/phone/").json()["notes"]]
    assert texts == ["From the first tab", "From the second tab"]


def test_the_console_counts_notes_per_contributor(console, writing, ana):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ana, "One")
    add(ana, "Two")
    add(ben, "Three")
    contributors = console.get(f"/api/press-days/{writing['id']}/").json()["contributors"]
    assert {c["name"]: c["notes"] for c in contributors} == {"Ana": 2, "Ben": 1}


def test_a_phone_that_reloads_in_04_gets_its_notes_and_time_left(writing, ana, clock):
    add(ana, "No budget")
    clock.at(90)
    again = Client()
    again.cookies = ana.cookies
    state = again.get("/api/phone/").json()
    assert [n["text"] for n in state["notes"]] == ["No budget"]
    assert state["seconds_left"] == 210


def test_phone_writes_need_a_csrf_token(writing, ana):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    strict = Client(enforce_csrf_checks=True)
    strict.cookies = ana.cookies
    assert post(strict, "/api/phone/notes/", {"text": "x"}).status_code == 403
    assert post(strict, "/api/phone/confidence/", {"confidence": 3}).status_code == 403
    body = json.dumps({"text": "x"})
    url = f"/api/phone/notes/{note_id}/"
    assert strict.patch(url, data=body, content_type="application/json").status_code == 403
    assert strict.delete(url).status_code == 403
    assert [n.text for n in Note.objects.all()] == ["No budget"]


# Privacy


def keys(value: object) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in keys(v)}
    return set()


# Every field each surface's state may carry in 02-04. A new one has to be added here on
# purpose, so a confidence number can't leak under another name.
_ANY_STATE = {
    "id", "decision_name", "edition_date", "story", "success", "join_code", "phase", "code", "name",
    "seconds_left", "here", "removed", "text", "owner", "round", "board", "vote", "correction",
    "closing", "phase_clock", "budget_seconds", "elapsed_seconds",
}  # fmt: skip
STATE_FIELDS = {
    "list": {"press_days", "id", "decision_name", "edition_date", "phase", "code", "name",
             "printed_at"},
    "console": _ANY_STATE | {
        "screen_url", "public_url", "phases", "printed_at", "prompt_at_seconds_left",
        "confidence_sealed", "confidence_expected", "over_time", "owner_replies", "contributors",
        "joined_late", "late_acknowledged", "locked", "notes", "notes_written", "metrics",
        "email", "writing_seconds", "notes_since_prompt",
    },
    "screen": _ANY_STATE | {"writing_seconds", "prompt_at_seconds_left", "notes_so_far"},
    "phone": _ANY_STATE | {
        "name", "rejoin_code", "prompt_at_seconds_left", "confidence_sealed", "question",
        "notes", "shared", "already_said", "confidence_count", "in", "of", "joined_late",
        "waiting", "since_prompt",
    },
}  # fmt: skip
# And from 05, the sharing round, where names and shared pieces are on the record.
ROUND_FIELDS = {
    "order", "speaker", "pass", "turn", "chosen", "piece", "over", "pieces", "speaker_id",
    "also_said",
}  # fmt: skip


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

    for phase in ["02", "03", "04", "05"]:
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
            allowed = STATE_FIELDS[surface] | (ROUND_FIELDS if phase == "05" else set())
            # Nobody's number is carried, not even to its own phone, which shows only "Sealed".
            assert keys(state) <= allowed, (phase, where, keys(state) - allowed)
            text = json.dumps(state)
            if where != "ana's phone" and phase != "05":
                assert "ANA-PRIVATE-REASON" not in text, (phase, where)
            if where != "ben's phone":
                assert "BEN-PRIVATE-REASON" not in text, (phase, where)
        endpoints = state_endpoints()
        assert endpoints["ana's phone"]["confidence_sealed"] is True
        if phase == "04":
            counts = [c["notes"] for c in endpoints["console"]["contributors"]]
            assert counts == [1, 1]  # counts only, never the notes themselves
    assert "ANA-PRIVATE-REASON" in json.dumps(state_endpoints()["screen"])
    assert "BEN-PRIVATE-REASON" in json.dumps(state_endpoints()["ben's phone"])
