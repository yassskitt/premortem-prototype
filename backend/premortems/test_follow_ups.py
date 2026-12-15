"""Marking the follow-ups after press day as sent, and K1 on the owner's home when they aren't."""

from datetime import UTC, date, datetime, timedelta

import pytest
from django.test import Client

from pressday.conftest import post
from pressday.models import Contributor

from .debrief import follow_ups_late
from .models import PreMortem
from .test_api import VALID, sign_up
from .test_debrief import debrief_url, phones, print_it  # noqa: F401
from .test_press_day_owner import opened  # noqa: F401
from .test_proofs import open_room, ready  # noqa: F401
from .test_schedule import accepted, confirmed  # noqa: F401
from .views import NOT_PRINTED

pytestmark = pytest.mark.django_db

PRESS_DATE = date(2026, 12, 3)
SENT = datetime(2026, 12, 4, 9, 30, tzinfo=UTC)


def done_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/follow-ups/"


def follow_ups_on_home(owner: Client, pk: int) -> dict:
    return owner.get(f"/api/pre-mortems/{pk}/").json()["pre_mortem"]["press_day"]["follow_ups"]


@pytest.mark.parametrize(
    ("today", "late"),
    [
        (PRESS_DATE, False),
        (PRESS_DATE + timedelta(days=1), False),
        (PRESS_DATE + timedelta(days=2), True),
    ],
)
def test_k1_is_due_once_the_day_after_press_day_has_ended(today, late):
    assert follow_ups_late(PRESS_DATE, None, today) is late
    assert follow_ups_late(PRESS_DATE, SENT, today) is False


def test_done_records_when_and_returns_the_debrief(owner, pre_mortem, at, print_it):  # noqa: F811
    at.return_value = SENT
    response = post(owner, done_url(pre_mortem.pk))
    assert response.status_code == 200
    body = response.json()
    assert body["follow_ups"] == {
        "sent_at": SENT.isoformat(),
        "late": False,
        "follow_up_edition": "2026-12-17",
    }
    assert body == owner.get(debrief_url(pre_mortem.pk)).json()
    assert PreMortem.objects.get().follow_ups_sent_at == SENT


def test_done_twice_keeps_the_first_time(owner, pre_mortem, at, print_it):  # noqa: F811
    at.return_value = SENT
    post(owner, done_url(pre_mortem.pk))
    at.return_value = SENT + timedelta(days=2)
    response = post(owner, done_url(pre_mortem.pk))
    assert response.status_code == 200
    assert response.json()["follow_ups"]["sent_at"] == SENT.isoformat()
    assert PreMortem.objects.get().follow_ups_sent_at == SENT


def test_before_print_done_is_refused(owner, pre_mortem, ready):  # noqa: F811
    response = post(owner, done_url(pre_mortem.pk))
    assert (response.status_code, response.json()) == (409, {"error": NOT_PRINTED})
    open_room(ready, pre_mortem.pk)
    response = post(owner, done_url(pre_mortem.pk))
    assert (response.status_code, response.json()) == (409, {"error": NOT_PRINTED})
    assert PreMortem.objects.get().follow_ups_sent_at is None


def test_only_the_signed_in_owner_marks_it(pre_mortem, ready, print_it):  # noqa: F811
    assert post(Client(), done_url(pre_mortem.pk)).status_code == 401
    other = Client()
    assert sign_up(other, {**VALID, "email": "other@example.com"}).status_code == 201
    assert post(other, done_url(pre_mortem.pk)).status_code == 404
    assert post(ready, done_url(pre_mortem.pk)).status_code == 404
    pre_mortem.refresh_from_db()
    assert pre_mortem.follow_ups_sent_at is None


def test_done_needs_the_csrf_token(pre_mortem, print_it):  # noqa: F811
    strict = Client(enforce_csrf_checks=True)
    strict.force_login(pre_mortem.owner)
    assert post(strict, done_url(pre_mortem.pk)).status_code == 403
    token = strict.get("/api/csrf/").cookies["csrftoken"].value
    assert post(strict, done_url(pre_mortem.pk), HTTP_X_CSRFTOKEN=token).status_code == 200


def test_reading_is_not_allowed(owner, pre_mortem, print_it):  # noqa: F811
    assert owner.get(done_url(pre_mortem.pk)).status_code == 405


def test_the_home_shows_k1_past_the_day_after_until_done(owner, pre_mortem, today, at, print_it):  # noqa: F811
    today.return_value = PRESS_DATE + timedelta(days=1)
    assert follow_ups_on_home(owner, pre_mortem.pk) == {
        "sent_at": None,
        "late": False,
        "follow_up_edition": "2026-12-17",
    }
    today.return_value = PRESS_DATE + timedelta(days=2)
    assert follow_ups_on_home(owner, pre_mortem.pk) == {
        "sent_at": None,
        "late": True,
        "follow_up_edition": "2026-12-17",
    }
    at.return_value = SENT
    post(owner, done_url(pre_mortem.pk))
    assert follow_ups_on_home(owner, pre_mortem.pk) == {
        "sent_at": SENT.isoformat(),
        "late": False,
        "follow_up_edition": "2026-12-17",
    }


def test_everyone_who_was_there_leaves_out_those_removed(owner, pre_mortem, opened, print_it):  # noqa: F811
    Contributor.objects.filter(press_day_id=opened["id"], name="Lee").update(removed=True)
    assert owner.get(debrief_url(pre_mortem.pk)).json()["contributors"] == 2
