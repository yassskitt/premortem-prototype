from datetime import date

import pytest
from django.db import IntegrityError
from django.test import Client

from pressday.models import PressDay, Session

from . import proofs
from .models import FacilitatorInvite, PreMortem
from .test_api import other_owners_pre_mortem
from .test_roles import roles
from .test_roles import save as save_roles
from .test_room import THREE, body
from .test_room import save as save_room
from .test_schedule import LOCK, accepted, act, confirmed, facilitator_url, lock  # noqa: F401

pytestmark = pytest.mark.django_db

PRESS_DAY = date(2026, 12, 3)
COMMIT = date(2027, 1, 15)


def open_room(client: Client, pk: int, **extra):
    return act(client, pk, "press-day", {}, **extra)


@pytest.fixture
def ready(owner, pre_mortem, confirmed, today) -> Client:  # noqa: F811
    """Kitt confirmed, press day locked for Dec 3, and the server's date that day."""
    assert lock(owner, pre_mortem.pk).status_code == 200
    today.return_value = PRESS_DAY
    return confirmed


# The rules, on plain values.


def test_needed_reruns_the_story_room_roles_and_date_checks():
    clean = (PRESS_DAY, 60, 47)
    assert proofs.needed(PRESS_DAY, COMMIT, 4, [], clean) == []
    assert proofs.needed(COMMIT, COMMIT, 4, [], clean) == ["D4"]
    assert proofs.needed(PRESS_DAY, COMMIT, 3, [], clean) == ["C1"]
    assert proofs.needed(PRESS_DAY, COMMIT, 4, ["R1", "R2"], clean) == ["R1", "R2"]
    assert proofs.needed(PRESS_DAY, COMMIT, 4, [], (COMMIT, 60, 47)) == ["S1"]
    assert proofs.needed(PRESS_DAY, COMMIT, 4, [], None) == []


@pytest.mark.parametrize(
    ("today", "refused"),
    [
        (date(2026, 12, 1), True),
        (date(2026, 12, 2), False),
        (date(2026, 12, 4), False),
        (date(2026, 12, 5), True),
    ],
)
def test_the_room_opens_a_day_either_side_of_press_day(today, refused):
    assert bool(proofs.refusal(today, PRESS_DAY, True, [])) is refused


def test_the_refusals_in_order():
    assert proofs.refusal(PRESS_DAY, None, False, ["C1"]) == proofs.NOT_SCHEDULED
    assert proofs.refusal(PRESS_DAY, PRESS_DAY, False, ["C1"]) == proofs.NOT_CONFIRMED
    assert proofs.refusal(PRESS_DAY, PRESS_DAY, True, ["R1", "S1"]) == proofs.NEEDED.format(
        ids="R1, S1"
    )
    assert proofs.refusal(PRESS_DAY, PRESS_DAY, True, []) == ""


# Opening the press day.


def test_opening_maps_the_story_onto_the_press_day(ready, pre_mortem):
    response = open_room(ready, pre_mortem.pk)
    assert response.status_code == 201
    press_day = PressDay.objects.get()
    assert response.json() == {
        "press_day": press_day.pk,
        "screen_url": f"/screen/{press_day.screen_token}/",
    }
    assert press_day.pre_mortem_id == pre_mortem.pk
    assert press_day.decision_name == "Usage-based pricing launch"
    assert press_day.story == pre_mortem.decision
    assert press_day.success == pre_mortem.success
    assert press_day.edition_date == date(2027, 4, 1)
    assert press_day.facilitator == FacilitatorInvite.objects.get().accepted_by
    assert press_day.facilitator_name == "Kitt Morgan"
    assert press_day.session.phase == "02"
    assert [e["phase"] for e in press_day.phase_log] == ["02"]


def test_it_shows_in_the_console_and_runs_like_any_other(ready, pre_mortem):
    press_day = open_room(ready, pre_mortem.pk).json()["press_day"]
    listed = ready.get("/api/press-days/").json()["press_days"]
    assert [p["id"] for p in listed] == [press_day]
    advanced = ready.post(
        f"/api/press-days/{press_day}/advance/",
        data='{"phase": "02"}',
        content_type="application/json",
    )
    assert advanced.status_code == 200
    assert Session.objects.get().phase == "03"


def test_opening_again_answers_the_same_and_makes_nothing(ready, pre_mortem, today):
    first = open_room(ready, pre_mortem.pk).json()
    today.return_value = date(2026, 12, 9)
    again = open_room(ready, pre_mortem.pk)
    assert (again.status_code, again.json()) == (200, first)
    assert PressDay.objects.count() == Session.objects.count() == 1


def test_a_racing_open_that_loses_answers_the_winners(ready, pre_mortem, monkeypatch):
    """The loser passed the first look before the winner saved; the constraint stops it."""
    from . import facilitator_views

    real = facilitator_views.open_press_day
    winner: list[PressDay] = []

    def raced(*args, **kwargs):
        winner.append(real(*args, **kwargs))
        return real(*args, **kwargs)

    monkeypatch.setattr(facilitator_views, "open_press_day", raced)
    response = open_room(ready, pre_mortem.pk)
    assert (response.status_code, response.json()["press_day"]) == (200, winner[0].pk)
    assert PressDay.objects.count() == 1


def test_one_press_day_per_pre_mortem_is_a_database_rule(ready, pre_mortem):
    open_room(ready, pre_mortem.pk)
    first = PressDay.objects.get()
    with pytest.raises(IntegrityError):
        PressDay.objects.create(
            facilitator=first.facilitator,
            decision_name="x",
            edition_date=first.edition_date,
            story="x",
            screen_token="another",
            pre_mortem=pre_mortem,
        )


def test_refuses_before_the_schedule_is_locked(owner, pre_mortem, confirmed, today):  # noqa: F811
    today.return_value = PRESS_DAY
    response = open_room(confirmed, pre_mortem.pk)
    assert (response.status_code, response.json()) == (400, {"error": proofs.NOT_SCHEDULED})
    assert not PressDay.objects.exists()


@pytest.mark.parametrize("day", [date(2026, 12, 1), date(2026, 12, 5)])
def test_refuses_more_than_a_day_from_press_day(ready, pre_mortem, today, day):
    today.return_value = day
    response = open_room(ready, pre_mortem.pk)
    assert response.status_code == 400
    assert response.json() == {"error": proofs.NOT_TODAY.format(day="2026-12-03")}
    assert not PressDay.objects.exists()


def test_refuses_a_facilitator_not_confirmed(ready, pre_mortem):
    FacilitatorInvite.objects.update(confirmed_at=None)
    response = open_room(ready, pre_mortem.pk)
    assert (response.status_code, response.json()) == (400, {"error": proofs.NOT_CONFIRMED})


def test_refuses_r2_appearing_after_the_lock(ready, owner, pre_mortem):
    members = save_room(owner, pre_mortem.pk, body(THREE)).json()["members"]
    added = [*members, {"name": "Kitt Morgan", "team": "", "relationship": "other"}]
    assert save_room(owner, pre_mortem.pk, body(added)).status_code == 200
    response = open_room(ready, pre_mortem.pk)
    assert response.json() == {"error": proofs.NEEDED.format(ids="R2")}
    assert not PressDay.objects.exists()


def test_refuses_s1_and_d4_once_the_commitment_date_moves_to_press_day(ready, pre_mortem, today):
    PreMortem.objects.update(commitment_date=PRESS_DAY)
    response = open_room(ready, pre_mortem.pk)
    assert response.json() == {"error": proofs.NEEDED.format(ids="D4, S1")}


def test_another_facilitator_is_not_found_and_signed_out_must_sign_in(ready, owner, pre_mortem):
    other = other_owners_pre_mortem()
    assert open_room(ready, other.pk).status_code == 404
    assert open_room(owner, pre_mortem.pk).status_code == 404
    assert open_room(Client(), pre_mortem.pk).status_code == 401
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    assert open_room(ready, pre_mortem.pk).status_code == 404
    assert not PressDay.objects.exists()


def test_opening_needs_a_csrf_token(ready, pre_mortem):
    strict = Client(enforce_csrf_checks=True)
    strict.force_login(FacilitatorInvite.objects.get().accepted_by)
    assert open_room(strict, pre_mortem.pk).status_code == 403
    assert not PressDay.objects.exists()
    strict.get("/api/csrf/")
    csrf = strict.cookies["csrftoken"].value
    assert open_room(strict, pre_mortem.pk, HTTP_X_CSRFTOKEN=csrf).status_code == 201


def test_only_post_opens(ready, pre_mortem):
    assert ready.get(facilitator_url(pre_mortem.pk, "press-day")).status_code == 405


# What the facilitator's detail says about it.


def test_the_detail_has_no_press_day_until_one_is_opened(ready, pre_mortem):
    detail = ready.get(facilitator_url(pre_mortem.pk)).json()
    assert detail["press_day"] is None
    assert (detail["needed"], detail["open_holds"]) == ([], [])
    assert detail["facilitator_name"] == "Kitt Morgan"
    assert detail["pledged_at"] is None


def test_the_detail_names_the_press_day_once_opened(ready, pre_mortem):
    open_room(ready, pre_mortem.pk)
    press_day = PressDay.objects.get()
    assert ready.get(facilitator_url(pre_mortem.pk)).json()["press_day"] == {
        "id": press_day.pk,
        "screen_url": f"/screen/{press_day.screen_token}/",
        "phase": "02",
        "join_code": press_day.session.join_code,
    }
    Session.objects.all().delete()
    printed = ready.get(facilitator_url(pre_mortem.pk)).json()["press_day"]
    assert (printed["phase"], printed["join_code"]) == (None, None)


def test_the_detail_counts_needed_checks_and_open_holds(ready, owner, pre_mortem):
    PreMortem.objects.update(gap_reason="", press_date=date(2027, 1, 10))
    detail = ready.get(facilitator_url(pre_mortem.pk)).json()
    assert (detail["needed"], detail["open_holds"]) == ([], ["S2"])
    PreMortem.objects.update(commitment_date=date(2027, 1, 10))
    detail = ready.get(facilitator_url(pre_mortem.pk)).json()
    assert (detail["needed"], detail["open_holds"]) == (["S1"], [])


def test_the_owner_editing_after_opening_leaves_the_press_day_as_it_was(ready, pre_mortem):
    open_room(ready, pre_mortem.pk)
    PreMortem.objects.update(name="Something else", decision="Changed")
    press_day = PressDay.objects.get()
    assert (press_day.decision_name, press_day.story) == (
        "Usage-based pricing launch",
        pre_mortem.decision,
    )


def test_a_hand_made_press_day_has_no_pre_mortem(ready, pre_mortem):
    response = ready.post(
        "/api/press-days/",
        data='{"decision_name": "By hand", "edition_date": "2027-04-01", "story": "We ship."}',
        content_type="application/json",
    )
    assert response.status_code == 201
    made = PressDay.objects.get()
    assert (made.pre_mortem, made.facilitator_name) == (None, "")
    assert open_room(ready, pre_mortem.pk).status_code == 201
    assert PressDay.objects.count() == 2
