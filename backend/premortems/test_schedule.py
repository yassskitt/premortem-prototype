import json
from datetime import date, timedelta

import pytest
from django.conf import settings
from django.test import Client

from .models import FacilitatorInvite, PreMortem
from .room import estimate
from .schedule import (
    AFTER_COMMIT,
    PAST,
    ROLES_NEEDED,
    budget,
    clean_schedule,
    open_checks,
    story_passed,
)
from .test_api import TODAY, other_owners_pre_mortem, pledge
from .test_invites import SAVED_AT, accept, account
from .test_roles import roles
from .test_roles import save as save_roles
from .test_room import THREE, body, crowd
from .test_room import save as save_room

pytestmark = pytest.mark.django_db

COMMIT = date(2027, 1, 15)
LOCK = {
    "date": "2026-12-03",
    "start": "10:00",
    "minutes": 60,
    "gap_reason": "",
    "length_reason": "",
}


def schedule_url(pk: int) -> str:
    return f"/api/pre-mortems/{pk}/schedule/"


def lock(client: Client, pk: int, payload: object = LOCK, **extra):
    data = payload if isinstance(payload, str) else json.dumps(payload)
    return client.put(schedule_url(pk), data=data, content_type="application/json", **extra)


def facilitator_url(pk: int, action: str = "") -> str:
    return f"/api/facilitating/{pk}/" + (f"{action}/" if action else "")


def act(client: Client, pk: int, action: str, payload: object, **extra):
    return client.post(
        facilitator_url(pk, action),
        data=json.dumps(payload),
        content_type="application/json",
        **extra,
    )


def progress(client: Client, pk: int):
    return client.get(f"/api/pre-mortems/{pk}/").json()["pre_mortem"]["progress"]["schedule"]


@pytest.fixture
def accepted(token, kitt) -> Client:
    assert accept(kitt, token).status_code == 200
    return kitt


@pytest.fixture
def confirmed(accepted, pre_mortem) -> Client:
    assert act(accepted, pre_mortem.pk, "confirm", {"confirm": True}).status_code == 200
    return accepted


# The rules, on plain values.


def test_the_budget_is_the_estimate_and_ninety_for_a_big_room_kept():
    assert budget(6, "") == estimate(6) == 55
    assert budget(9, "Every lead") == 90
    assert budget(9, "") == estimate(9)


def test_s1_to_s3_on_plain_values():
    at_14 = COMMIT - timedelta(days=14)
    assert open_checks(at_14, 55, COMMIT, 55, ("", "")) == []
    assert open_checks(at_14 + timedelta(days=1), 55, COMMIT, 55, ("", "")) == ["S2"]
    assert open_checks(at_14, 45, COMMIT, 46, ("", "")) == ["S3"]
    assert open_checks(at_14 + timedelta(days=1), 45, COMMIT, 46, ("why", "why")) == []
    assert open_checks(COMMIT, 60, COMMIT, 55, ("why", "why")) == ["S1"]


def test_a_cleaned_reason_is_kept_only_while_its_check_fails():
    data = {**LOCK, "gap_reason": " Board moved ", "length_reason": "Short is fine"}
    cleaned = clean_schedule(data, TODAY, COMMIT, 4, 47)
    assert (cleaned["gap_reason"], cleaned["length_reason"]) == ("", "")
    late = clean_schedule({**data, "date": "2027-01-10"}, TODAY, COMMIT, 4, 61)
    assert (late["gap_reason"], late["length_reason"]) == ("Board moved", "Short is fine")


def test_the_story_counts_eight_checks_until_its_commitment_date_passes():
    assert story_passed(COMMIT, TODAY) == 8
    assert story_passed(COMMIT, COMMIT) == 6


# Practice and confirming, as the facilitator.


def test_practice_done_skipped_and_redone_replace_each_other(accepted, pre_mortem):
    for value in ("done", "skipped", "done"):
        response = act(accepted, pre_mortem.pk, "practice", {"practice": value})
        assert response.status_code == 200
        assert response.json()["practice"] == value
    assert FacilitatorInvite.objects.get().practice == "done"


@pytest.mark.parametrize("payload", [{}, {"practice": "maybe"}, {"practice": ""}, []])
def test_any_other_practice_is_refused(accepted, pre_mortem, payload):
    response = act(accepted, pre_mortem.pk, "practice", payload)
    assert response.status_code == 400
    assert FacilitatorInvite.objects.get().practice == ""


def test_confirming_keeps_the_first_time(accepted, pre_mortem, at):
    assert act(accepted, pre_mortem.pk, "confirm", {"confirm": True}).json()["confirmed_at"] == (
        SAVED_AT.isoformat()
    )
    at.return_value = SAVED_AT + timedelta(hours=1)
    act(accepted, pre_mortem.pk, "confirm", {"confirm": True})
    assert FacilitatorInvite.objects.get().confirmed_at == SAVED_AT


@pytest.mark.parametrize("payload", [{}, {"confirm": False}, {"confirm": "true"}])
def test_any_other_confirm_is_refused(accepted, pre_mortem, payload):
    assert act(accepted, pre_mortem.pk, "confirm", payload).status_code == 400
    assert FacilitatorInvite.objects.get().confirmed_at is None


def test_the_detail_names_the_room_and_owner_without_emails_or_relationships(accepted, pre_mortem):
    detail = accepted.get(facilitator_url(pre_mortem.pk)).json()
    assert detail["owner"] == "Dana Ortiz"
    assert detail["room"] == [{"name": m["name"], "team": m["team"]} for m in THREE]
    assert detail["skeptic"] == "Sam Lee"
    assert detail["outsider"] is None
    assert detail["holds"] == [{"id": "R4", "reason": "No one outside knows billing"}]
    assert detail["schedule"] == {
        "date": None,
        "start": None,
        "minutes": None,
        "gap_reason": "",
        "length_reason": "",
        "n": 4,
        "budget_minutes": 47,
    }
    assert (detail["practice"], detail["confirmed_at"]) == ("", None)
    assert detail["story_passed"] == 8
    assert detail["writing_seconds"] == settings.WRITING_SECONDS
    text = json.dumps(detail)
    for hidden in ("dana@example.com", "kitt@example.com", "reports", "peer", "relationship"):
        assert hidden not in text


def test_the_list_shows_what_this_account_facilitates(accepted, owner, pre_mortem):
    assert accepted.get("/api/facilitating/").json() == {
        "pre_mortems": [
            {
                "id": pre_mortem.pk,
                "name": "Usage-based pricing launch",
                "owner": "Dana Ortiz",
                "press_date": None,
                "press_start": None,
                "press_minutes": None,
                "n": 4,
                "confirmed": False,
            }
        ]
    }
    assert owner.get("/api/facilitating/").json() == {"pre_mortems": []}


def test_another_account_and_a_replaced_facilitator_are_not_found(accepted, owner, pre_mortem):
    other = other_owners_pre_mortem()
    assert accepted.get(facilitator_url(other.pk)).status_code == 404
    assert owner.get(facilitator_url(pre_mortem.pk)).status_code == 404
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    assert accepted.get(facilitator_url(pre_mortem.pk)).status_code == 404
    assert act(accepted, pre_mortem.pk, "confirm", {"confirm": True}).status_code == 404


def test_signed_out_asks_to_sign_in(pre_mortem):
    assert Client().get("/api/facilitating/").status_code == 401
    assert Client().get(facilitator_url(pre_mortem.pk)).status_code == 401
    assert act(Client(), pre_mortem.pk, "practice", {"practice": "done"}).status_code == 401


def test_the_facilitators_writes_need_a_csrf_token(accepted, pre_mortem):
    strict = Client(enforce_csrf_checks=True)
    strict.force_login(FacilitatorInvite.objects.get().accepted_by)
    assert act(strict, pre_mortem.pk, "confirm", {"confirm": True}).status_code == 403
    assert act(strict, pre_mortem.pk, "practice", {"practice": "done"}).status_code == 403
    assert FacilitatorInvite.objects.get().confirmed_at is None
    strict.get("/api/csrf/")
    csrf = strict.cookies["csrftoken"].value
    response = act(strict, pre_mortem.pk, "confirm", {"confirm": True}, HTTP_X_CSRFTOKEN=csrf)
    assert response.status_code == 200


# The owner's schedule.


def test_the_read_before_acceptance_and_after_locking(owner, pre_mortem, token, kitt):
    empty = {
        "facilitator": None,
        "date": None,
        "start": None,
        "minutes": None,
        "gap_reason": "",
        "length_reason": "",
        "n": 4,
        "budget_minutes": 47,
    }
    assert owner.get(schedule_url(pre_mortem.pk)).json() == empty
    accept(kitt, token)
    act(kitt, pre_mortem.pk, "confirm", {"confirm": True})
    response = lock(owner, pre_mortem.pk)
    assert response.status_code == 200
    assert response.json() == {
        **empty,
        "facilitator": {
            "name": "Kitt Morgan",
            "confirmed_at": SAVED_AT.isoformat(),
            "practice": "",
        },
        "date": "2026-12-03",
        "start": "10:00",
        "minutes": 60,
    }
    moved = lock(owner, pre_mortem.pk, {**LOCK, "date": "2026-12-10", "start": "14:30"}).json()
    assert (moved["date"], moved["start"]) == ("2026-12-10", "14:30")


def test_f1_refuses_until_the_facilitator_accepts_and_confirms(owner, pre_mortem, token, kitt):
    refused = "Scheduling opens once Kitt Morgan accepts and confirms the story."
    assert lock(owner, pre_mortem.pk).json() == {"error": refused}
    accept(kitt, token)
    assert lock(owner, pre_mortem.pk).json() == {"error": refused}
    act(kitt, pre_mortem.pk, "confirm", {"confirm": True})
    assert lock(owner, pre_mortem.pk).status_code == 200
    assert PreMortem.objects.get().press_date == date(2026, 12, 3)


def test_a_replaced_facilitator_must_confirm_again_and_the_date_stays(owner, pre_mortem, confirmed):
    lock(owner, pre_mortem.pk)
    save_roles(owner, pre_mortem.pk, roles({"name": "Ade Bello", "sign_in": "ade@example.com"}))
    assert lock(owner, pre_mortem.pk).status_code == 400
    assert PreMortem.objects.get().press_date == date(2026, 12, 3)
    assert owner.get(schedule_url(pre_mortem.pk)).json()["facilitator"] is None


def test_r2_reappearing_refuses_scheduling(owner, pre_mortem, confirmed):
    members = save_room(owner, pre_mortem.pk, body(THREE)).json()["members"]
    added = [*members, {"name": "Kitt Morgan", "team": "", "relationship": "other"}]
    assert save_room(owner, pre_mortem.pk, body(added)).status_code == 200
    assert lock(owner, pre_mortem.pk).json() == {"error": ROLES_NEEDED}


@pytest.mark.parametrize(
    ("day", "saved"), [(TODAY - timedelta(days=1), True), (TODAY - timedelta(days=2), False)]
)
def test_only_the_day_before_the_servers_today_is_let_through(
    owner, pre_mortem, confirmed, day, saved
):
    response = lock(owner, pre_mortem.pk, {**LOCK, "date": day.isoformat()})
    assert (response.status_code == 200) is saved
    if not saved:
        assert response.json() == {"error": PAST}


def test_s1_refuses_a_date_on_or_after_commitment(owner, pre_mortem, confirmed):
    for day in ("2027-01-15", "2027-01-16"):
        assert lock(owner, pre_mortem.pk, {**LOCK, "date": day}).json() == {"error": AFTER_COMMIT}
    assert PreMortem.objects.get().press_date is None


def test_s2_at_14_and_13_days(owner, pre_mortem, confirmed):
    assert lock(owner, pre_mortem.pk, {**LOCK, "date": "2027-01-01"}).status_code == 200
    late = {**LOCK, "date": "2027-01-02"}
    assert lock(owner, pre_mortem.pk, late).json() == {
        "error": "Only 13 days before commitment. Say why it works anyway, in 3 or more characters."
    }
    assert lock(owner, pre_mortem.pk, {**late, "gap_reason": " ab "}).status_code == 400
    assert lock(owner, pre_mortem.pk, {**late, "gap_reason": "Board moved"}).status_code == 200
    assert PreMortem.objects.get().gap_reason == "Board moved"
    assert lock(owner, pre_mortem.pk, {**LOCK, "gap_reason": "Board moved"}).status_code == 200
    assert PreMortem.objects.get().gap_reason == ""


def test_s3_at_the_budget_and_one_under(owner, pre_mortem, confirmed):
    members = save_room(owner, pre_mortem.pk, body(THREE)).json()["members"]
    six = [*members, *crowd(2)]  # 6 people: the budget is 55
    save_room(owner, pre_mortem.pk, body(six))
    short = {**LOCK, "minutes": 45}
    assert lock(owner, pre_mortem.pk, short).json() == {
        "error": "45 min is short for 6 people. Say why it works anyway, in 3 or more characters."
    }
    assert lock(owner, pre_mortem.pk, {**short, "length_reason": "ab"}).status_code == 400
    assert lock(owner, pre_mortem.pk, {**short, "length_reason": "Top 3 only"}).status_code == 200
    assert lock(owner, pre_mortem.pk, {**LOCK, "length_reason": "Top 3 only"}).status_code == 200
    assert PreMortem.objects.get().length_reason == ""
    save_room(owner, pre_mortem.pk, body([*six, *crowd(10)[2:6]]))  # 10 people: 71 needed
    assert progress(owner, pre_mortem.pk)["open"] == []  # C3 needs its reason first
    save_room(owner, pre_mortem.pk, body([*six, *crowd(10)[2:6]], "Every lead"))
    assert progress(owner, pre_mortem.pk)["open"] == ["S3"]
    assert owner.get(schedule_url(pre_mortem.pk)).json()["budget_minutes"] == 90


INVALID = [
    ({**LOCK, "date": "2026-12-3"}, "date must be a date as YYYY-MM-DD"),
    ({**LOCK, "date": "2026-02-30"}, "date must be a date as YYYY-MM-DD"),
    ({**LOCK, "start": "9:00"}, "start must be a time as HH:MM"),
    ({**LOCK, "start": "25:00"}, "start must be a time as HH:MM"),
    ({**LOCK, "minutes": 50}, "minutes must be one of 45, 60, 75, 90"),
    ({**LOCK, "minutes": "60"}, "minutes must be one of 45, 60, 75, 90"),
    ({**LOCK, "gap_reason": None}, "gap_reason must be text of at most 500 characters"),
    ({**LOCK, "length_reason": "x" * 501}, "length_reason must be text of at most 500 characters"),
    ([], "body must be a JSON object"),
]


@pytest.mark.parametrize(("payload", "error"), INVALID)
def test_invalid_input_is_refused_and_changes_nothing(owner, pre_mortem, confirmed, payload, error):
    assert lock(owner, pre_mortem.pk, payload).json() == {"error": error}
    assert PreMortem.objects.get().press_date is None


def test_progress_follows_practice_confirming_and_locking(owner, pre_mortem, accepted):
    assert progress(owner, pre_mortem.pk) is None
    act(accepted, pre_mortem.pk, "practice", {"practice": "skipped"})
    assert progress(owner, pre_mortem.pk) == {
        "confirmed_at": None,
        "practice": "skipped",
        "date": None,
        "start": None,
        "minutes": None,
        "gap_reason": "",
        "length_reason": "",
        "open": [],
    }
    act(accepted, pre_mortem.pk, "confirm", {"confirm": True})
    lock(owner, pre_mortem.pk)
    assert progress(owner, pre_mortem.pk)["date"] == "2026-12-03"
    PreMortem.objects.update(commitment_date=date(2026, 12, 3))
    assert progress(owner, pre_mortem.pk)["open"] == ["S1"]


def test_the_schedule_is_the_owners_alone(owner, pre_mortem, accepted):
    other = other_owners_pre_mortem()
    assert owner.get(schedule_url(other.pk)).status_code == 404
    assert lock(owner, other.pk).status_code == 404
    assert accepted.get(schedule_url(pre_mortem.pk)).status_code == 404
    assert Client().get(schedule_url(pre_mortem.pk)).status_code == 401


def test_locking_needs_a_csrf_token(pre_mortem, confirmed):
    strict = Client(enforce_csrf_checks=True)
    strict.force_login(pre_mortem.owner)
    assert lock(strict, pre_mortem.pk).status_code == 403
    assert PreMortem.objects.get().press_date is None


def test_another_account_sees_no_facilitators_progress(owner, pre_mortem, accepted):
    other = account("jo@example.com", "Jo Park")
    assert other.get(facilitator_url(pre_mortem.pk)).status_code == 404


def test_the_detail_lists_the_press_days_holds_and_the_pledge(owner, pre_mortem, confirmed):
    pledge(owner, pre_mortem.pk)
    late = {**LOCK, "date": "2027-01-05", "minutes": 45}
    assert (
        lock(
            owner, pre_mortem.pk, {**late, "gap_reason": "Board", "length_reason": "Top 3"}
        ).status_code
        == 200
    )
    detail = confirmed.get(facilitator_url(pre_mortem.pk)).json()
    assert detail["holds"][-2:] == [
        {"id": "S2", "reason": "Board"},
        {"id": "S3", "reason": "Top 3"},
    ]
    assert detail["pledged"] is True
