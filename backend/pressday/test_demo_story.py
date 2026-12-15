import json

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client

from premortems.models import FixStatus, PreMortem, SignCheck

from .demo import FACILITATOR, SCENARIO, Http, ensure_facilitator
from .demo_story import DONE, Step, Story, by_rank
from .models import DemoState, PressDay
from .test_demo import PASSWORD, Room


@pytest.fixture
def story(live_server, clock, settings, transactional_db):
    settings.DEBUG = True
    ensure_facilitator(PASSWORD)
    room = Room(live_server, clock)
    played = Story(room.demo)
    played.start()
    return room, played


class Window:
    """The demo window: a browser signed in as nobody, with a CSRF token."""

    def __init__(self, room: Room, played: Story) -> None:
        self.room = room
        self.played = played
        self.http = Http(room.demo.api)
        self.http.get("/api/csrf/")

    def state(self) -> dict:
        return self.http.get("/api/demo/")[1]

    def next(self, ticks: int = 400) -> dict:
        status, reply = self.http.post("/api/demo/next/")
        assert status == 202, reply
        for _ in range(ticks):
            self.played.step()
            state = self.state()
            if not state["busy"]:
                return state
        raise AssertionError(f"the step never finished:\n{self.room.printed[-2000:]}")


def panel(name: str, path: str) -> dict:
    return Client(HTTP_X_DEMO_PANEL=name).get(path).json()


def test_the_story_plays_from_the_owners_story_to_a_closed_edition_day(story):
    room, played = story
    window = Window(room, played)
    assert "Demo window: http://localhost:5173/demo/" in room.printed
    state = window.state()
    assert (state["step"], state["of"], state["act"], state["actor"]) == (0, 22, "setup", "owner")
    assert state["panels"]["owner"] == "/"
    assert state["caption"].endswith("Next: Morgan writes the story and makes an account.")
    # Nothing happens until Next.
    played.step()
    assert not PreMortem.objects.exists()

    for _ in range(4):
        state = window.next()
    pre_mortem = PreMortem.objects.get()
    assert pre_mortem.owner.username == SCENARIO.owner_story.email
    assert pre_mortem.pledged_at is not None
    room_names = sorted(pre_mortem.room.values_list("name", flat=True))
    assert room_names == ["Ana", "Ben", "Chloe", "Dev", "Ezra"]
    assert (state["act"], state["actor"]) == ("setup", "owner")
    assert state["panels"]["owner"] == f"/pre-mortems/{pre_mortem.pk}/roles/"
    assert panel("owner", "/api/auth/me/")["username"] == SCENARIO.owner_story.email

    # The facilitator's turn, scripted too: the frame switches to the facilitator's laptop.
    state = window.next()
    assert (state["actor"], state["panels"]["console"]) == ("facilitator", played.invite_url)
    assert panel("console", "/api/auth/me/")["username"] == FACILITATOR
    window.next()
    state = window.next()
    assert state["panels"]["console"] == f"/facilitating/{pre_mortem.pk}/practice/"
    invite = pre_mortem.invites.get()
    assert (invite.practice, invite.confirmed_at is not None) == ("done", True)
    state = window.next()
    assert (state["actor"], state["panels"]["owner"]) == (
        "owner",
        f"/pre-mortems/{pre_mortem.pk}/schedule/",
    )

    state = window.next()
    press_day = PressDay.objects.get()
    assert (state["act"], state["actor"]) == ("press_day", "facilitator")
    assert state["panels"] == {
        "console": f"/press-days/{press_day.pk}/",
        "screen": f"/screen/{press_day.screen_token}/",
        "phone": "/join/",
        "owner": "/join/",
    }
    # The owner joined from its own account, by its email, so press day recognised it.
    press_day.refresh_from_db()
    assert press_day.owner.name == SCENARIO.owner.name
    assert panel("owner", "/api/phone/")["name"] == SCENARIO.owner.name
    first_contributor = next(p.name for p in SCENARIO.cast if not p.owner)
    assert panel("phone", "/api/phone/")["name"] == first_contributor

    # One press per phase.
    for code in ("03", "04", "05", "06b", "07", "08", "10"):
        state = window.next()
        assert (state["act"], state["actor"]) == ("press_day", "room")
        assert room.phase() == code
    state = window.next()
    press_day.refresh_from_db()
    assert press_day.printed_at is not None
    assert press_day.owners_call == SCENARIO.owners_call
    assert (state["act"], state["panels"]["owner"]) == ("after", f"/pre-mortems/{pre_mortem.pk}/")
    assert state["panels"]["console"] is None

    for _ in range(5):
        state = window.next()
    assert state["finished"] and state["step"] == state["of"]
    assert state["panels"]["owner"] == f"/pre-mortems/{pre_mortem.pk}/edition-day/"
    pre_mortem.refresh_from_db()
    assert pre_mortem.follow_ups_sent_at is not None
    assert pre_mortem.gonogo_call == SCENARIO.owner_story.gonogo_call
    assert pre_mortem.closed_at is not None
    follow_up = FixStatus.objects.filter(stage="follow_up").order_by("edition_item__rank")
    assert list(follow_up.values_list("status", flat=True)) == list(SCENARIO.owner_story.follow_up)
    assert SignCheck.objects.filter(stage="edition_day").exists()
    assert window.http.post("/api/demo/next/")[0] == 409


def test_restart_deletes_only_the_storys_data_and_plays_again(story):
    room, played = story
    window = Window(room, played)
    elsewhere = get_user_model().objects.create_user("someone@example.com", password=PASSWORD)
    for _ in range(9):
        window.next()
    # A press day the story didn't open stays.
    body = {
        "decision_name": "Another decision",
        "edition_date": "2027-06-01",
        "story": "Another story.",
        "success": "It works.",
    }
    status, other = room.demo.console.post("/api/press-days/", body)
    assert status == 201, other
    assert PressDay.objects.count() == 2
    status, _ = window.http.post("/api/demo/restart/")
    assert status == 202
    assert window.state()["busy"]
    played.step()
    state = window.state()
    assert (state["step"], state["act"], state["busy"]) == (0, "setup", False)
    assert list(PressDay.objects.values_list("pk", flat=True)) == [other["id"]]
    assert not PreMortem.objects.exists()
    users = set(get_user_model().objects.values_list("username", flat=True))
    assert users == {FACILITATOR, elsewhere.username}
    # And it plays again from the first step.
    for _ in range(9):
        window.next()
    assert PressDay.objects.count() == 2
    replayed = PressDay.objects.exclude(pk=other["id"]).get()
    assert replayed.owner.name == SCENARIO.owner.name


def test_restart_mid_step_lets_the_step_finish_first(story):
    room, played = story
    window = Window(room, played)
    for _ in range(9):
        window.next()
    # 03 takes several ticks: the cast seals its confidences first.
    assert window.http.post("/api/demo/next/")[0] == 202
    played.step()
    assert played.running
    assert window.http.post("/api/demo/restart/")[0] == 202
    played.step()
    assert PressDay.objects.exists()
    for _ in range(400):
        if not played.running:
            break
        played.step()
    assert room.phase() == "03"
    played.step()
    assert not PressDay.objects.exists()
    assert window.state()["step"] == 0


def test_no_second_press_is_taken_while_a_step_starts(story):
    room, played = story
    window = Window(room, played)
    pressed_during: list[int] = []

    def slow() -> str:
        pressed_during.append(window.http.post("/api/demo/next/")[0])
        return DONE

    played.steps[0] = Step("setup", "owner", "A step", slow)
    assert window.http.post("/api/demo/next/")[0] == 202
    played.step()
    assert pressed_during == [409]
    played.step()
    assert played.done == 1


def test_a_refused_step_is_said_and_tried_again(story):
    room, played = story
    window = Window(room, played)
    for _ in range(4):
        window.next()
    # Skipping the facilitator's turn: scheduling is refused until the setup is confirmed.
    played.done = 7
    state = window.next()
    assert state["step"] == 7
    assert "was refused" in state["caption"]
    assert "Press Next to try again." in state["caption"]
    played.done = 4
    for _ in range(4):
        state = window.next()
    assert state["step"] == 8


def test_by_rank_reads_statuses_in_rank_order_and_is_unsure_past_them():
    items = [{"id": 7, "rank": 2}, {"id": 3, "rank": 1}, {"id": 9, "rank": 3}]
    assert by_rank(("done", "under_way"), items) == {"3": "done", "7": "under_way", "9": "early"}


# The window's API


@pytest.fixture
def running(db, settings):
    settings.DEBUG = True
    return DemoState.objects.create(label="Next: the story.", of=21, panels={"owner": "/"})


@pytest.fixture
def window() -> Client:
    """The window's browser: signed in as nobody, holding a CSRF token."""
    client = Client(enforce_csrf_checks=True)
    client.get("/api/csrf/")
    return client


def press(client: Client, button: str = "next"):
    token = client.cookies["csrftoken"].value
    return client.post(f"/api/demo/{button}/", HTTP_X_CSRFTOKEN=token)


def test_the_window_reads_where_the_story_stands(running):
    body = Client().get("/api/demo/").json()
    assert body == {
        "step": 0,
        "of": 21,
        "act": "setup",
        "actor": "owner",
        "caption": "Next: the story.",
        "busy": False,
        "finished": False,
        "panels": {"console": None, "screen": None, "phone": None, "owner": "/"},
    }


@pytest.mark.django_db
def test_the_window_is_not_found_without_a_running_demo(settings, window):
    settings.DEBUG = True
    assert Client().get("/api/demo/").status_code == 404
    assert press(window).status_code == 404
    assert press(window, "restart").status_code == 404


def test_the_window_is_not_found_outside_development(running, settings, window):
    settings.DEBUG = False
    assert Client().get("/api/demo/").status_code == 404
    assert press(window).status_code == 404
    assert press(window, "restart").status_code == 404


def test_next_step_asks_once_until_the_step_is_done(running, window):
    response = press(window)
    assert response.status_code == 202
    assert response.json()["busy"]
    assert DemoState.objects.get().next_requested
    again = press(window)
    assert again.status_code == 409
    assert again.json() == {"error": "The last step is still running."}


@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"busy": True}, "The last step is still running."),
        ({"restart_requested": True}, "The last step is still running."),
        ({"finished": True}, "The story is over. Restart to play it again."),
    ],
)
def test_next_step_is_refused_while_a_step_runs_or_after_the_end(running, window, change, error):
    DemoState.objects.update(**change)
    response = press(window)
    assert response.status_code == 409
    assert response.json() == {"error": error}
    assert not DemoState.objects.get().next_requested


def test_restart_is_asked_for_even_after_the_end(running, window):
    DemoState.objects.update(finished=True)
    response = press(window, "restart")
    assert response.status_code == 202
    assert DemoState.objects.get().restart_requested


def test_the_buttons_need_the_csrf_token(running):
    for button in ("next", "restart"):
        assert Client(enforce_csrf_checks=True).post(f"/api/demo/{button}/").status_code == 403
    state = DemoState.objects.get()
    assert not state.next_requested and not state.restart_requested


def test_the_window_is_laptop_only_through_the_tunnel(running, settings):
    settings.ALLOWED_HOSTS = [*settings.ALLOWED_HOSTS, ".trycloudflare.com"]
    tunnel = Client(HTTP_HOST="demo.trycloudflare.com")
    assert tunnel.get("/api/demo/").status_code == 404
    assert tunnel.get("/demo/").status_code == 404


# The panels' borrowed sessions


@pytest.fixture
def owner_session(running) -> str:
    owner = Client()
    owner.force_login(get_user_model().objects.create_user("owner@example.com", password=PASSWORD))
    key = owner.cookies["sessionid"].value
    DemoState.objects.update(sessions={"owner": key, "phone": None, "console": None})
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


def test_a_panel_header_is_ignored_through_the_tunnel(owner_session, settings):
    settings.ALLOWED_HOSTS = [*settings.ALLOWED_HOSTS, ".trycloudflare.com"]
    tunnel = Client(HTTP_HOST="demo.trycloudflare.com", HTTP_X_DEMO_PANEL="owner")
    assert tunnel.get("/api/auth/me/").json()["username"] is None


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
