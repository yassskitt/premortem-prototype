import json

import pytest
from django.db import connection
from django.test import Client

from .conftest import (
    VALID,
    add,
    advance_to,
    join,
    let_in,
    post,
    printed,
    run_and_print,
)
from .models import JOIN_CODE_ALPHABET, Contributor, Note, PressDay
from .views import lifecycle
from .views.common import PRINTED_ERROR

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def test_joining_a_printed_press_day_is_not_found(press_day):
    printed(press_day)
    response = join(Client(), press_day["join_code"], "Ana")
    assert response.status_code == 404
    assert response.json()["error"] == "No press day has that code."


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


@pytest.mark.parametrize(
    ("name", "email", "finished", "status", "remembered"),
    [
        ("Ben", "ben@example.com", False, 400, False),  # the email has a place here
        ("Cleo", "cleo@example.com", False, 400, True),  # the name has a place here
        ("Dan", "dan@example.com", True, 409, True),  # the press day has finished
    ],
)
def test_a_refusal_stores_the_removed_list_only_after_the_email_checks(
    console, press_day, name, email, finished, status, remembered
):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    ana = Contributor.objects.get()
    post(console, f"/api/press-days/{press_day['id']}/contributors/{ana.id}/remove/")
    elsewhere = post(console, "/api/press-days/", VALID).json()
    join(Client(), elsewhere["join_code"], "Ben")
    join(Client(), elsewhere["join_code"], "Cleo", email="someone@example.com")
    if finished:
        advance_to(console, elsewhere, "10")

    refused = join(phone, elsewhere["join_code"], name, email=email)
    assert refused.status_code == status
    stored = phone.session.get("removed_from")
    assert stored == ([press_day["id"]] if remembered else [])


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


def test_a_name_taken_while_a_join_waits_for_the_lock_is_refused(press_day, monkeypatch):
    real_locked = lifecycle._locked
    other = []

    def other_browser_takes_the_name_first(day, **options):
        # This join has its code checked; the same name joins under another email meanwhile.
        monkeypatch.setattr(lifecycle, "_locked", real_locked)
        other.append(join(Client(), press_day["join_code"], "Ana"))
        return real_locked(day, **options)

    monkeypatch.setattr(lifecycle, "_locked", other_browser_takes_the_name_first)
    lost = join(Client(), press_day["join_code"], "ana", email="ana.lima@example.com")
    assert other[0].status_code == 201
    assert lost.status_code == 400
    assert lost.json() == {"error": "Someone here already has that name. Add an initial."}
    assert list(Contributor.objects.values_list("name", flat=True)) == ["Ana"]


def test_a_join_creates_its_contributor_before_letting_go_of_the_lock(press_day, monkeypatch):
    real_locked = lifecycle._locked
    real_create = Contributor.objects.create
    held = []

    def locking(day, **options):
        locked = real_locked(day, **options)
        held.append(connection.savepoint_ids[-1])
        return locked

    def creating(**fields):
        assert held and held[-1] in connection.savepoint_ids, "created after the lock was let go"
        return real_create(**fields)

    monkeypatch.setattr(lifecycle, "_locked", locking)
    monkeypatch.setattr(Contributor.objects, "create", creating)
    assert join(Client(), press_day["join_code"], "Ana").status_code == 201
    assert Contributor.objects.count() == 1


def test_a_print_that_lands_before_a_join_takes_the_lock_is_refused(press_day, monkeypatch):
    real_locked = lifecycle._locked

    def the_press_day_prints_first(day, **options):
        printed(press_day)
        return real_locked(day, **options)

    monkeypatch.setattr(lifecycle, "_locked", the_press_day_prints_first)
    refused = join(Client(), press_day["join_code"], "Ana")
    assert refused.status_code == 409
    assert refused.json() == {"error": PRINTED_ERROR}
    assert not Contributor.objects.exists()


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
