import pytest
from django.test import Client

from .conftest import advance_to, join, post, printed, refusals
from .models import PressDay
from .views.phases.advance import advance_refusals

pytestmark = pytest.mark.django_db


def advance_state(console: Client, press_day: dict) -> dict:
    return console.get(f"/api/press-days/{press_day['id']}/").json()["advance"]


def test_02_and_03_may_always_move_on(console, press_day):
    assert advance_state(console, press_day) == {"allowed": True, "blocked_by": []}
    advance_to(console, press_day, "03")
    assert refusals(console, press_day) == []


def test_04_lists_the_writing_time_before_the_owner(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "03")
    post(console, f"/api/press-days/{press_day['id']}/advance/", {"phase": "03"})
    assert refusals(console, press_day) == ["Writing time isn't over", "Mark the owner first"]
    refused = post(console, f"/api/press-days/{press_day['id']}/advance/", {"phase": "04"})
    assert refused.json() == {"error": "Writing time isn't over"}


def test_a_phase_the_press_day_is_not_in_has_no_refusals(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    assert advance_refusals(PressDay.objects.get(), "04")
    assert advance_refusals(PressDay.objects.get(), "07") == []
    refused = post(console, f"/api/press-days/{press_day['id']}/advance/", {"phase": "07"})
    assert refused.status_code == 409
    assert refused.json() == {"error": "the press day has already moved on"}


def test_the_last_phase_cannot_move_on_and_nothing_blocks_it(closing):
    state = advance_state(closing.console, closing.press_day)
    assert state == {"allowed": False, "blocked_by": []}
    printed(closing.press_day)
    assert advance_state(closing.console, closing.press_day) == {"allowed": False, "blocked_by": []}
