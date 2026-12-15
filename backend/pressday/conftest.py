import json
import re
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING
from unittest import mock

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection
from django.http import HttpResponse
from django.test import Client
from django.utils import timezone

from config.urls import urlpatterns

from .models import Contributor, PressDay, Seat, Session
from .views import access
from .views.phases.advance import advance_refusals

if TYPE_CHECKING:
    from .test_correction import Closing, Correcting
    from .test_round import Room

# Far above any contributor id a test reaches, so a seat id sent where a contributor id belongs
# names nobody.
SEAT_ID_OFFSET = 10_000

PASSWORD = "correct horse battery"


VALID = {"decision_name": "Launch in April", "edition_date": "2027-04-01", "story": "We ship."}


WRITE_METHODS = ["post", "patch", "put", "delete"]


# The phone's routes that only read, as the URL config names them; every other phone route writes.
PHONE_READS = {"api/phone/", "api/phone/editions/", "api/phone/editions/<int:pk>/"}


def api_routes(
    prefix: str, press_day: dict | None = None, other_id: int = 1, skip: set[str] = frozenset()
) -> list[str]:
    """Every route in the URL config under `prefix` but those in `skip`, as a URL: the press
    day's id for `pk` when one is given, and `other_id` for any other id."""
    found = []
    for pattern in urlpatterns:
        route = str(pattern.pattern)
        if not route.startswith(prefix) or route in skip:
            continue
        found.append(
            "/"
            + re.sub(
                r"<int:(\w+)>",
                lambda m: str(press_day["id"] if press_day and m[1] == "pk" else other_id),
                route,
            )
        )
    return found


def phone_write_routes(other_id: int = 1) -> list[str]:
    return api_routes("api/phone/", other_id=other_id, skip=PHONE_READS)


def answers(client: Client, url: str, methods: list[str]) -> dict[str, HttpResponse]:
    """The route's answer to each method, leaving out the methods it doesn't take."""
    found = {}
    for method in methods:
        if method == "get":
            response = client.get(url)
        else:
            response = getattr(client, method)(url, data="{}", content_type="application/json")
        if response.status_code != 405:
            found[method] = response
    return found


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


def refusals(console: Client, press_day: dict) -> list[str]:
    """Why Advance can't move on from the live phase, by the rule itself, after checking that the
    console's state says the same."""
    state = console.get(f"/api/press-days/{press_day['id']}/").json()
    rule = advance_refusals(PressDay.objects.get(pk=press_day["id"]), state["phase"]["code"])
    assert state["advance"] == {"allowed": not rule, "blocked_by": rule}
    return rule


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


def printed(press_day: dict) -> None:
    """The press day as printing leaves it: printed, with its session deleted."""
    PressDay.objects.filter(pk=press_day["id"]).update(printed_at=timezone.now())
    Session.objects.filter(press_day_id=press_day["id"]).delete()


def run_and_print(console: Client, clock, press_day: dict, at: float) -> None:
    advance_to(console, press_day, "10")
    clock.at(at)
    assert post(console, f"/api/press-days/{press_day['id']}/close/").status_code == 200


def rejoin(client: Client, press_day: dict, name: str, code: object):
    return join(client, press_day["join_code"], name, rejoin_code=code)


@pytest.fixture
def ana_with_code(press_day) -> tuple[Client, str]:
    """Ana's phone, and the rejoin code it shows."""
    phone = Client()
    return phone, join(phone, press_day["join_code"], "Ana").json()["rejoin_code"]


def forget_the_rejoin_code(phone: Client) -> None:
    """Make the session hold no rejoin code."""
    session = phone.session
    del session[access.REJOIN_CODE_KEY]
    session.save()


@pytest.fixture
def ana(press_day) -> Client:
    phone = Client()
    join(phone, press_day["join_code"], "Ana")
    return phone


def seal(phone: Client, payload: object):
    return post(phone, "/api/phone/confidence/", payload)


@pytest.fixture
def writing(console, press_day, ana, clock) -> dict:
    """Ana's press day, its writing time started at the clock's start."""
    advance_to(console, press_day, "04")
    return press_day


def add(phone: Client, text: object):
    return post(phone, "/api/phone/notes/", {"text": text})


def texts(phone: Client) -> list[str]:
    return [n["text"] for n in phone.get("/api/phone/").json()["notes"]]


@pytest.fixture
def three_notes(writing, ana) -> list[int]:
    for text in ("One", "Two", "Three"):
        add(ana, text)
    return [n["id"] for n in ana.get("/api/phone/").json()["notes"]]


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
    "closing", "phase_clock", "budget_seconds", "elapsed_seconds", "ended_at",
}  # fmt: skip


STATE_FIELDS = {
    "list": {"press_days", "id", "decision_name", "edition_date", "phase", "code", "name",
             "printed_at"},
    "console": _ANY_STATE | {
        "screen_url", "public_url", "phases", "printed_at", "prompt_at_seconds_left",
        "confidence_sealed", "confidence_expected", "over_time", "owner_replies", "contributors",
        "joined_late", "late_acknowledged", "locked", "notes", "notes_written", "metrics",
        "email", "writing_seconds", "notes_since_prompt", "advance", "allowed", "blocked_by",
        "next_order", "recognised_owner", "unlisted",
    },
    "screen": _ANY_STATE | {
        "writing_seconds", "prompt_at_seconds_left", "notes_so_far", "plan_owner_name",
        "facilitator_name",
    },
    "phone": _ANY_STATE | {
        "name", "rejoin_code", "prompt_at_seconds_left", "confidence_sealed", "question",
        "notes", "shared", "already_said", "confidence_count", "in", "of", "joined_late",
        "waiting", "since_prompt", "owner_order", "plan_owner_name", "facilitator_name",
        "owner_pledged", "keeps_authors",
    },
}  # fmt: skip


# The rooms below import from their test modules inside the fixture, as those modules import
# this one.


@pytest.fixture
def empty(console, press_day, clock) -> "Room":
    """Ana, Ben and Cy in 08 with nothing shared on the record, so no top items."""
    from .test_round import Room

    room = Room(console, press_day)
    advance_to(console, press_day, "08")
    return room


@pytest.fixture
def correcting(console, press_day, clock) -> "Correcting":
    from .test_correction import Correcting

    return Correcting(console, press_day, clock)


@pytest.fixture
def closing(console, press_day, clock) -> "Closing":
    from .test_correction import Closing

    return Closing(console, press_day, clock)


@pytest.fixture
def console():
    return facilitator_client()


@pytest.fixture
def press_day(console) -> dict:
    return post(console, "/api/press-days/", VALID).json()


class Clock:
    """Django's clock, held still from when it is made until a test moves it."""

    def __init__(self) -> None:
        self.start = datetime.now(UTC)
        self.now = self.start

    def at(self, seconds: float) -> None:
        self.now = self.start + timedelta(seconds=seconds)


@pytest.fixture
def clock():
    held = Clock()
    with mock.patch("django.utils.timezone.now", side_effect=lambda: held.now):
        yield held


@pytest.fixture
def seat_ids_differ(db):
    """Starts the seat ids far from the contributor ids. Seats and contributors are created
    together, so their ids would otherwise match and a seat id in place of a contributor id
    would go unnoticed."""
    table = Seat._meta.db_table
    with connection.cursor() as cursor:
        cursor.execute(
            "UPDATE sqlite_sequence SET seq = %s WHERE name = %s", [SEAT_ID_OFFSET, table]
        )
        if cursor.rowcount == 0:
            cursor.execute(
                "INSERT INTO sqlite_sequence (name, seq) VALUES (%s, %s)", [table, SEAT_ID_OFFSET]
            )
