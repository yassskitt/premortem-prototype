import json

import pytest
from django.conf import settings
from django.test import Client

from . import models
from .conftest import (
    PASSWORD,
    VALID,
    add,
    advance_to,
    facilitator_client,
    join,
    post,
    printed,
    texts,
)
from .models import JOIN_CODE_ALPHABET, PHASES, Contributor, Note, PressDay, Seat, Session
from .views import lifecycle

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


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


def test_the_list_says_when_each_press_day_printed(console, clock):
    live = post(console, "/api/press-days/", {**VALID, "decision_name": "Live"}).json()
    done = post(console, "/api/press-days/", {**VALID, "decision_name": "Done"}).json()
    printed(done)
    listed = {p["id"]: p for p in console.get("/api/press-days/").json()["press_days"]}
    assert listed[live["id"]]["printed_at"] is None
    assert listed[live["id"]]["phase"]["code"] == "02"
    assert listed[done["id"]]["printed_at"] == clock.now.isoformat()
    assert listed[done["id"]]["phase"] == {"code": "10", "name": "Corrected edition"}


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


# Before 05 the screen names nobody; from 05 it names speakers on the record.
SCREEN_BEFORE_05 = {
    "02": {
        "phase": {"code": "02", "name": "Before we start"},
        "seconds_left": None,
        "phase_clock": {"budget_seconds": 180, "elapsed_seconds": 0},
        "notes_so_far": None,
    },
    "03": {
        "phase": {"code": "03", "name": "The headline"},
        "seconds_left": None,
        "phase_clock": {"budget_seconds": 60, "elapsed_seconds": 0},
        "notes_so_far": None,
    },
    "04": {
        "phase": {"code": "04", "name": "Off the record"},
        "seconds_left": 300,
        "phase_clock": {"budget_seconds": 300, "elapsed_seconds": 0},
        "notes_so_far": 0,
    },
}


@pytest.mark.parametrize("phase", SCREEN_BEFORE_05)
def test_screen_shows_the_room_without_names(console, press_day, clock, phase):
    join(Client(), press_day["join_code"], "Ana")
    join(Client(), press_day["join_code"], "Ben")
    advance_to(console, press_day, phase)
    response = Client().get(f"/api{press_day['screen_url']}")
    assert response.status_code == 200
    assert response.json() == {
        "decision_name": "Launch in April",
        "edition_date": "2027-04-01",
        "story": "We ship.",
        "success": "",
        "join_code": press_day["join_code"],
        **SCREEN_BEFORE_05[phase],
        "writing_seconds": 300,
        "prompt_at_seconds_left": 150,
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


def test_a_move_needs_a_csrf_token(ana, three_notes):
    strict = Client(enforce_csrf_checks=True)
    strict.cookies = ana.cookies
    assert (
        post(strict, f"/api/phone/notes/{three_notes[2]}/position/", {"position": 1}).status_code
        == 403
    )
    assert texts(ana) == ["One", "Two", "Three"]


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
