import json

import pytest
from django.contrib.auth import get_user_model
from django.test import Client

from . import models, views
from .models import JOIN_CODE_ALPHABET, PHASES, Contributor, PressDay

pytestmark = pytest.mark.django_db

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


@pytest.fixture
def console():
    return facilitator_client()


@pytest.fixture
def press_day(console) -> dict:
    return post(console, "/api/press-days/", VALID).json()


def advance_to(console: Client, press_day: dict, phase: str) -> None:
    current = press_day["phase"]["code"]
    while current != phase:
        current = post(console, f"/api/press-days/{press_day['id']}/advance/", {"phase": current})
        current = current.json()["phase"]["code"]


def join(client: Client, code: str, name: str):
    return post(client, "/api/join/", {"code": code, "name": name})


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
    PressDay.objects.update(join_code="AAAAAA")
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
    payload = {**VALID, "decision_name": "x" * 120, "story": "s" * 5000}
    assert post(console, "/api/press-days/", payload).status_code == 201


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


def facilitator_endpoints(press_day: dict, contributor_id: int) -> list[tuple[str, str]]:
    base = f"/api/press-days/{press_day['id']}"
    return [
        ("get", f"{base}/"),
        ("post", f"{base}/advance/"),
        ("post", f"{base}/contributors/{contributor_id}/remove/"),
        ("post", f"{base}/contributors/{contributor_id}/acknowledge/"),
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
    for method, url in facilitator_endpoints(press_day, contributor_id):
        assert call(other, method, url).status_code == 404, url
    assert PressDay.objects.get().phase == "02"
    assert not Contributor.objects.get().removed


def test_a_contributor_of_another_press_day_is_not_found(console, press_day):
    elsewhere = post(console, "/api/press-days/", VALID).json()
    join(Client(), elsewhere["join_code"], "Ana")
    contributor_id = Contributor.objects.get(name="Ana").id
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/"
    assert post(console, url).status_code == 404
    assert not Contributor.objects.get().removed


# Join, late join and remove


def test_join_lets_anyone_with_the_code_in_and_remembers_them(console, press_day):
    phone = Client()
    response = join(phone, press_day["join_code"].lower(), "  Ana  ")
    assert response.status_code == 201
    assert response.json() == {
        "removed": False,
        "join_code": press_day["join_code"],
        "name": "Ana",
        "decision_name": "Launch in April",
        "story": "We ship.",
        "phase": {"code": "02", "name": "Before we start"},
    }
    assert phone.get("/api/phone/").json()["name"] == "Ana"
    state = console.get(f"/api/press-days/{press_day['id']}/").json()
    assert state["here"] == 1
    assert [c["name"] for c in state["contributors"]] == ["Ana"]
    assert state["contributors"][0]["joined_late"] is False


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
    assert join(Client(), press_day["join_code"], "Ana").status_code == 201


def test_joining_at_the_last_phase_is_refused(console, press_day):
    advance_to(console, press_day, "10")
    assert join(Client(), press_day["join_code"], "Ana").status_code == 409
    assert Contributor.objects.count() == 0


def test_joining_again_from_the_same_browser_keeps_one_place(press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    again = join(phone, press_day["join_code"], "Someone else")
    assert again.status_code == 200
    assert again.json()["name"] == "Ana"
    assert Contributor.objects.count() == 1


def test_a_late_join_is_let_in_and_held_until_acknowledged(console, press_day):
    advance_to(console, press_day, "03")
    assert join(Client(), press_day["join_code"], "Ben").status_code == 201
    base = f"/api/press-days/{press_day['id']}"
    ben = console.get(f"{base}/").json()["contributors"][0]
    assert ben["joined_late"] is True
    assert ben["late_acknowledged"] is False

    acknowledged = post(console, f"{base}/contributors/{ben['id']}/acknowledge/")
    assert acknowledged.status_code == 200
    assert acknowledged.json()["contributors"][0]["late_acknowledged"] is True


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


# Advance


def test_advance_moves_through_the_phases_in_order_and_stops_at_the_last(console, press_day):
    url = f"/api/press-days/{press_day['id']}/advance/"
    seen = ["02"]
    while seen[-1] != "10":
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
    assert PressDay.objects.get().phase == "03"


@pytest.mark.parametrize(
    "payload", [{}, {"phase": "09"}, {"phase": 2}, {"phase": []}, {"phase": {}}, []]
)
def test_advance_refuses_bad_input(console, press_day, payload):
    response = post(console, f"/api/press-days/{press_day['id']}/advance/", payload)
    assert response.status_code == 400
    assert PressDay.objects.get().phase == "02"


def test_an_advance_that_loses_a_race_is_refused(monkeypatch, console, press_day):
    """Another tab's advance lands after this request has read the press day."""
    real_next_phase = views.next_phase

    def other_tab_advances_first(phase):
        PressDay.objects.filter(pk=press_day["id"]).update(phase="03")
        return real_next_phase(phase)

    monkeypatch.setattr(views, "next_phase", other_tab_advances_first)
    response = post(console, f"/api/press-days/{press_day['id']}/advance/", {"phase": "02"})
    assert response.status_code == 409
    assert PressDay.objects.get().phase == "03"


# What each surface sees


def test_phone_follows_the_phase(console, press_day):
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    advance_to(console, press_day, "03")
    assert phone.get("/api/phone/").json()["phase"] == {"code": "03", "name": "The headline"}


def test_screen_shows_the_room_without_names(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    join(Client(), press_day["join_code"], "Ben")
    response = Client().get(f"/api{press_day['screen_url']}")
    assert response.status_code == 200
    assert response.json() == {
        "decision_name": "Launch in April",
        "edition_date": "2027-04-01",
        "story": "We ship.",
        "join_code": press_day["join_code"],
        "phase": {"code": "02", "name": "Before we start"},
        "here": 2,
    }
    assert b"Ana" not in response.content
    assert b"Ben" not in response.content


def test_unknown_screen_token_is_not_found():
    assert Client().get("/api/screen/not-a-token/").status_code == 404


# CSRF


def test_every_write_refuses_a_request_without_a_csrf_token(press_day):
    join(Client(), press_day["join_code"], "Ana")
    contributor_id = Contributor.objects.get().id
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    base = f"/api/press-days/{press_day['id']}"
    writes = [
        ("/api/press-days/", VALID),
        (f"{base}/advance/", {"phase": "02"}),
        (f"{base}/contributors/{contributor_id}/remove/", None),
        (f"{base}/contributors/{contributor_id}/acknowledge/", None),
        ("/api/join/", {"code": press_day["join_code"], "name": "Ben"}),
    ]
    for url, payload in writes:
        assert post(strict, url, payload).status_code == 403, url
    # Signed out, the CSRF check answers before the sign-in check.
    assert post(Client(enforce_csrf_checks=True), "/api/press-days/", VALID).status_code == 403
    assert PressDay.objects.count() == 1
    assert PressDay.objects.get().phase == "02"
    assert Contributor.objects.filter(removed=False).count() == 1

    strict.get("/api/csrf/")
    token = strict.cookies["csrftoken"].value
    created = post(strict, "/api/press-days/", VALID, HTTP_X_CSRFTOKEN=token)
    assert created.status_code == 201
    joined = post(strict, "/api/join/", writes[-1][1], HTTP_X_CSRFTOKEN=token)
    assert joined.status_code == 201
