import json

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client

from premortems.models import FixStatus, PreMortem, SignCheck

from .demo import FACILITATOR, SCENARIO, Facilitator, Http, ensure_facilitator
from .demo_story import Story, by_rank
from .models import DemoState, PressDay
from .test_demo import PASSWORD, Room, closing_answered


@pytest.fixture
def story(live_server, clock, settings, transactional_db):
    settings.DEBUG = True
    ensure_facilitator(PASSWORD)
    room = Room(live_server, clock)
    played = Story(room.demo)
    played.start()
    return room, played


def next_step(room: Room, played: Story) -> None:
    status, reply = room.demo.console.post("/api/demo/next/")
    assert status == 202, reply
    played.step()


def window(room: Room) -> dict:
    return Http(room.demo.api).get("/api/demo/")[1]


def as_facilitator(room: Room, path: str, body: object = None) -> dict:
    status, reply = room.demo.console.post(path, body)
    assert status < 300, reply
    return reply


def test_the_story_runs_from_the_owners_story_to_a_closed_edition_day(story):
    room, played = story
    assert "Demo window ready" in room.printed
    assert "/demo/" in room.printed
    assert window(room)["panels"] == {
        "console": "/console/",
        "screen": None,
        "phone": None,
        "owner": "/",
    }
    # The owner waits for Next step.
    played.step()
    assert not PreMortem.objects.exists()
    for _ in range(4):
        next_step(room, played)
    pre_mortem = PreMortem.objects.get()
    assert pre_mortem.owner.username == SCENARIO.owner_story.email
    assert pre_mortem.pledged_at is not None
    room_names = sorted(pre_mortem.room.values_list("name", flat=True))
    assert room_names == ["Ana", "Ben", "Chloe", "Dev", "Ezra"]
    state = window(room)
    assert state["waiting_on_console"]
    assert state["panels"]["owner"] == f"/pre-mortems/{pre_mortem.pk}/roles/"
    token = state["panels"]["console"].removeprefix("/invites/").strip("/")
    assert room.demo.console.post("/api/demo/next/")[0] == 409

    # The console's turn: accept, practise and confirm; the story waits until then.
    as_facilitator(room, f"/api/invites/{token}/accept/")
    played.step()
    assert window(room)["waiting_on_console"]
    as_facilitator(room, f"/api/facilitating/{pre_mortem.pk}/practice/", {"practice": "done"})
    as_facilitator(room, f"/api/facilitating/{pre_mortem.pk}/confirm/", {"confirm": True})
    played.step()
    assert not window(room)["waiting_on_console"]
    next_step(room, played)
    assert window(room)["panels"]["console"] == f"/facilitating/{pre_mortem.pk}/proofs/"

    opened = as_facilitator(room, f"/api/facilitating/{pre_mortem.pk}/press-day/")
    played.step()
    press_day = PressDay.objects.get(pk=opened["press_day"])
    assert window(room)["panels"] == {
        "console": f"/press-days/{press_day.pk}/",
        "screen": opened["screen_url"],
        "phone": "/join/",
        "owner": "/join/",
    }
    # The owner joined from its own account, by its email, so press day recognised it.
    press_day.refresh_from_db()
    assert press_day.owner.name == SCENARIO.owner.name
    assert "joined with their account email" in room.printed
    # The owner's panel shows the owner's own phone; the phone panel shows a cast member's.
    owner_phone = Client(HTTP_X_DEMO_PANEL="owner").get("/api/phone/").json()
    assert owner_phone["name"] == SCENARIO.owner.name
    phone = Client(HTTP_X_DEMO_PANEL="phone").get("/api/phone/").json()
    assert phone["name"] == next(p.name for p in SCENARIO.cast if not p.owner)

    # The story's own loop runs the cast; the test plays the facilitator.
    room.demo.facilitator = Facilitator(room.demo, room.demo.console, "10")
    for _ in range(400):
        if room.phase() == "10" and closing_answered(room):
            break
        played.step()
    else:
        raise AssertionError(f"press day never reached 10:\n{room.printed[-2000:]}")
    as_facilitator(room, room.demo.base_path + "/close/")
    played.step()
    assert not window(room)["waiting_on_console"]

    for _ in range(5):
        next_step(room, played)
    state = window(room)
    assert state["finished"]
    assert state["panels"]["owner"] == f"/pre-mortems/{pre_mortem.pk}/edition-day/"
    pre_mortem.refresh_from_db()
    assert pre_mortem.follow_ups_sent_at is not None
    assert pre_mortem.gonogo_call == SCENARIO.owner_story.gonogo_call
    assert pre_mortem.closed_at is not None
    follow_up = FixStatus.objects.filter(stage="follow_up").order_by("edition_item__rank")
    assert list(follow_up.values_list("status", flat=True)) == list(SCENARIO.owner_story.follow_up)
    assert SignCheck.objects.filter(stage="edition_day").exists()
    assert room.demo.console.post("/api/demo/next/")[0] == 409


def test_a_refused_owner_step_is_said_and_can_be_tried_again(story):
    room, played = story
    for _ in range(4):
        next_step(room, played)
    # Scheduling before the facilitator confirms is refused by the API.
    played.stage += 1
    played.step()
    next_step(room, played)
    assert "Morgan:" in room.printed
    assert window(room)["step"] == played.stage
    assert not DemoState.objects.get().next_requested


def test_the_panels_borrow_the_actors_sessions(story):
    room, played = story
    next_step(room, played)
    state = DemoState.objects.get()
    assert state.sessions["owner"]
    owner_panel = Client(HTTP_X_DEMO_PANEL="owner")
    assert owner_panel.get("/api/auth/me/").json()["username"] == SCENARIO.owner_story.email
    assert Client().get("/api/auth/me/").json()["username"] is None


def test_by_rank_reads_statuses_in_rank_order_and_is_unsure_past_them():
    items = [{"id": 7, "rank": 2}, {"id": 3, "rank": 1}, {"id": 9, "rank": 3}]
    assert by_rank(("done", "under_way"), items) == {"3": "done", "7": "under_way", "9": "early"}


# The window's API


@pytest.fixture
def running(db, settings):
    settings.DEBUG = True
    return DemoState.objects.create(label="Next: the story.", panels={"console": "/console/"})


@pytest.fixture
def facilitator() -> Client:
    client = Client(enforce_csrf_checks=True)
    user = get_user_model().objects.create_user(FACILITATOR, password=PASSWORD)
    client.force_login(user)
    client.get("/api/csrf/")
    return client


def press(client: Client):
    token = client.cookies["csrftoken"].value
    return client.post("/api/demo/next/", HTTP_X_CSRFTOKEN=token)


def test_the_window_reads_where_the_story_stands(running):
    body = Client().get("/api/demo/").json()
    assert body == {
        "step": 0,
        "label": "Next: the story.",
        "waiting_on_console": False,
        "finished": False,
        "panels": {"console": "/console/", "screen": None, "phone": None, "owner": None},
    }


@pytest.mark.django_db
def test_the_window_is_not_found_without_a_running_demo(settings, facilitator):
    settings.DEBUG = True
    assert Client().get("/api/demo/").status_code == 404
    assert press(facilitator).status_code == 404


def test_the_window_is_not_found_outside_development(running, settings, facilitator):
    settings.DEBUG = False
    assert Client().get("/api/demo/").status_code == 404
    assert press(facilitator).status_code == 404


def test_next_step_asks_once_until_the_step_is_done(running, facilitator):
    response = press(facilitator)
    assert response.status_code == 202
    assert DemoState.objects.get().next_requested
    again = press(facilitator)
    assert again.status_code == 409
    assert again.json() == {"error": "The owner is still on the last step."}


@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"waiting_on_console": True}, "The console's turn: carry on there."),
        ({"finished": True}, "The story is over."),
    ],
)
def test_next_step_is_refused_while_the_console_has_the_turn_or_after_the_end(
    running, facilitator, change, error
):
    DemoState.objects.update(**change)
    response = press(facilitator)
    assert response.status_code == 409
    assert response.json() == {"error": error}
    assert not DemoState.objects.get().next_requested


def test_next_step_needs_the_demo_facilitator(running):
    client = Client()
    other = get_user_model().objects.create_user("someone", password=PASSWORD)
    client.force_login(other)
    assert client.post("/api/demo/next/").status_code == 403
    assert Client().post("/api/demo/next/").status_code == 403
    assert not DemoState.objects.get().next_requested


def test_next_step_needs_the_csrf_token(running, facilitator):
    assert facilitator.post("/api/demo/next/").status_code == 403
    assert not DemoState.objects.get().next_requested


# The panels' borrowed sessions


@pytest.fixture
def owner_session(running) -> str:
    owner = Client()
    owner.force_login(get_user_model().objects.create_user("owner@example.com", password=PASSWORD))
    key = owner.cookies["sessionid"].value
    DemoState.objects.update(sessions={"owner": key, "phone": None})
    return key


def test_a_panel_reads_as_its_actor_and_sets_no_cookies(owner_session):
    response = Client().get("/api/auth/me/", HTTP_X_DEMO_PANEL="owner")
    assert response.json()["username"] == "owner@example.com"
    assert not response.cookies
    assert not Client().get("/api/csrf/", HTTP_X_DEMO_PANEL="owner").cookies


def test_a_panel_never_writes(owner_session):
    response = Client().post(
        "/api/pre-mortems/1/pledge/",
        data=json.dumps({"go_last": True, "no_rebuttal": True}),
        content_type="application/json",
        HTTP_X_DEMO_PANEL="owner",
    )
    assert response.status_code == 403
    assert response.json() == {"error": "A demo panel only reads."}


def test_a_panel_without_a_session_reads_as_the_browser(owner_session):
    response = Client().get("/api/auth/me/", HTTP_X_DEMO_PANEL="phone")
    assert response.json()["username"] is None


def test_the_panel_header_is_ignored_without_a_demo_or_outside_development(owner_session, settings):
    settings.DEBUG = False
    assert Client().get("/api/auth/me/", HTTP_X_DEMO_PANEL="owner").json()["username"] is None
    settings.DEBUG = True
    DemoState.objects.all().delete()
    assert Client().get("/api/auth/me/", HTTP_X_DEMO_PANEL="owner").json()["username"] is None


# The command


@pytest.mark.django_db
def test_the_story_cant_fast_forward(settings):
    settings.DEBUG = True
    with pytest.raises(CommandError, match="--to"):
        call_command("demo", "--story", "--to", "07")
    assert not get_user_model().objects.exists()
    assert not DemoState.objects.exists()
