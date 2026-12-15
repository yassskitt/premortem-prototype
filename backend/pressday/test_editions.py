import json

import pytest
from django.test import Client

from .conftest import (
    VALID,
    forget_the_rejoin_code,
    join,
    keys,
    post,
    rejoin,
    run_and_print,
)
from .models import Contributor, PressDay, Seat

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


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
    PressDay.objects.filter(pk=press_day["id"]).update(owners_call="proceed")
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
        "call": "proceed",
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
