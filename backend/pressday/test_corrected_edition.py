"""The corrected edition's record (10): new voices, changing the call as print lands, ending
the press day for everyone, and the migration to the new calls and totals."""

from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.test import Client
from django.utils import timezone

from .conftest import PASSWORD, facilitator_client, post
from .models import Note, PressDay, Seat, Session
from .test_closing import call, print_meanwhile
from .test_migrations import LATEST, migrate
from .test_round import base, person
from .views import actions

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


# New voices


def share(name: str, text: str) -> Note:
    """A piece `name` shared on the record."""
    seat = Seat.objects.get(contributor__name=name)
    return Note.objects.create(seat=seat, text=text, shared_at=timezone.now())


def mark_already_said(name: str, piece: Note) -> None:
    seat = Seat.objects.get(contributor__name=name)
    Note.objects.create(seat=seat, text=f"{name} on {piece.text}", already_said=piece)


def in_turn_order(*names: str) -> None:
    Session.objects.update(turn_order=[person(name).id for name in names])


def test_new_voices_count_who_raised_a_reason_the_owner_hadnt(closing):
    for name in ["Dee", "Eve", "Fay"]:
        closing.joins(name)
    # Ana, the owner, goes last. Ben shared B1; Cy shared nothing.
    in_turn_order("Ben", "Cy", "Dee", "Eve", "Fay", "Ana")
    share("Dee", "D1")
    mark_already_said("Ana", share("Eve", "E1"))
    # Fay raised one the owner had already said and one she hadn't: Fay counts.
    mark_already_said("Ana", share("Fay", "F1"))
    share("Fay", "F2")
    # Ben marking Dee's says nothing about the owner.
    mark_already_said("Ben", Note.objects.get(text="D1"))
    metrics = closing.print().json()["metrics"]
    assert metrics["new_voices"] == {"raised": 3, "of": 5}


def test_new_voices_are_null_under_four_others(closing):
    closing.joins("Dee")
    in_turn_order("Ben", "Cy", "Dee", "Ana")
    share("Dee", "D1")
    assert closing.print().json()["metrics"]["new_voices"] is None


def test_new_voices_are_null_with_no_owner(closing):
    for name in ["Dee", "Eve"]:
        closing.joins(name)
    in_turn_order("Ben", "Cy", "Dee", "Eve", "Ana")
    closing.remove("Ana")
    assert closing.print().json()["metrics"]["new_voices"] is None


def test_new_voices_are_counted_only_by_the_console(closing):
    for name in ["Dee", "Eve"]:
        closing.joins(name)
    in_turn_order("Ben", "Cy", "Dee", "Eve", "Ana")
    closing.print()
    assert closing.state()["metrics"]["new_voices"] == {"raised": 1, "of": 4}
    for state in [closing.screen(), closing.cy.get("/api/phone/").json()]:
        assert "new_voices" not in str(state)


# The call as print lands


def test_changing_the_call_as_print_lands_is_refused(closing, monkeypatch):
    assert call(closing.ana, {"call": "proceed"}).status_code == 201
    real = actions.json_object

    def printed_meanwhile(request):
        print_meanwhile(closing.press_day)
        return real(request)

    monkeypatch.setattr(actions, "json_object", printed_meanwhile)
    refused = call(closing.ana, {"call": "reconsider"})
    assert refused.status_code == 409
    assert refused.json()["error"] == "The call is made only before the corrected edition prints."
    assert PressDay.objects.get().owners_call == "proceed"


# Ending


def end(closing):
    return post(closing.console, f"{base(closing.press_day)}/end/")


def test_the_press_day_ends_only_after_print_and_only_once(closing, clock):
    before = end(closing)
    assert before.status_code == 409
    assert before.json()["error"] == "Print the corrected edition first."
    assert PressDay.objects.get().ended_at is None
    closing.print()
    clock.at(60)
    ended = end(closing)
    assert ended.status_code == 200
    assert ended.json()["ended_at"] == clock.now.isoformat()
    assert PressDay.objects.get().ended_at == clock.now
    again = end(closing)
    assert again.status_code == 409
    assert again.json()["error"] == "This press day has ended."


def test_every_surface_says_when_the_press_day_ended(closing):
    for state in [closing.state(), closing.screen(), closing.cy.get("/api/phone/").json()]:
        assert state["ended_at"] is None
    closing.print()
    end(closing)
    ended_at = PressDay.objects.get().ended_at.isoformat()
    for state in [closing.state(), closing.screen(), closing.cy.get("/api/phone/").json()]:
        assert state["ended_at"] == ended_at


def test_a_printed_phone_keeps_its_edition_and_editions_after_the_end(closing):
    closing.print()
    end(closing)
    phone = closing.cy.get("/api/phone/").json()
    assert phone["closing"]["printed"] is True
    assert [i["title"] for i in phone["correction"]["items"]] == ["B1", "A1", "A2"]
    editions = closing.cy.get("/api/phone/editions/").json()["editions"]
    assert [e["id"] for e in editions] == [closing.press_day["id"]]


def test_only_the_facilitator_ends_their_press_day(closing):
    closing.print()
    other = facilitator_client("other")
    assert post(other, f"{base(closing.press_day)}/end/").status_code == 404
    assert post(Client(), f"{base(closing.press_day)}/end/").status_code == 401
    assert PressDay.objects.get().ended_at is None


def test_ending_needs_the_csrf_token(closing):
    closing.print()
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    assert post(strict, f"{base(closing.press_day)}/end/").status_code == 403
    assert PressDay.objects.get().ended_at is None


# The migration


def test_the_corrected_edition_migration_maps_the_calls_and_fills_the_new_keys(transactional_db):
    apps = migrate([("pressday", "0018_watch_list_and_last_pass")])
    OldPressDay = apps.get_model("pressday", "PressDay")
    facilitator = get_user_model().objects.create_user("editor", password=PASSWORD)
    metrics = {"people": {"joined": 4, "joined_late": 0, "removed": 0}}

    def old(call: str, totals: dict | None, printed: bool = True):
        return OldPressDay.objects.create(
            facilitator_id=facilitator.id,
            decision_name=call or "Live",
            edition_date=date(2027, 4, 1),
            story="We ship.",
            screen_token=f"tok-{call}-{printed}",
            owners_call=call,
            printed_at=timezone.now() if printed else None,
            totals=totals,
            metrics=metrics if printed else None,
        )

    percent = old(
        "go",
        {
            "confidence": {"before": "71", "after": "52", "scale": 100},
            "said_everything": {"average": "3.8", "yes": None, "of": 5},
        },
    )
    five = old(
        "hold",
        {
            "confidence": {"before": "3.4", "after": "2.9", "scale": 5},
            "said_everything": {"average": None, "yes": 3, "of": 5},
        },
    )
    too_few = old("rethink", {"confidence": None, "said_everything": None})
    live = old("hold", None, printed=False)

    apps = migrate(LATEST)

    NewPressDay = apps.get_model("pressday", "PressDay")
    got = {p.pk: p for p in NewPressDay.objects.all()}
    assert [got[p.pk].owners_call for p in [percent, five, too_few, live]] == [
        "proceed", "modify", "reconsider", "modify",
    ]  # fmt: skip
    assert got[percent.pk].totals == {
        "confidence": {"before": "71", "after": "52", "scale": 100, "of": None, "shift": -19},
        "said_everything": {"average": "3.8", "yes": None, "of": 5, "asked": None},
    }
    assert got[five.pk].totals == {
        "confidence": {"before": "3.4", "after": "2.9", "scale": 5, "of": None, "shift": None},
        "said_everything": {"average": None, "yes": 3, "of": 5, "asked": None},
    }
    assert got[too_few.pk].totals == {"confidence": None, "said_everything": None}
    for press_day in [percent, five, too_few]:
        assert got[press_day.pk].metrics == {**metrics, "new_voices": None}
        assert got[press_day.pk].ended_at is None
    assert (got[live.pk].totals, got[live.pk].metrics) == (None, None)
