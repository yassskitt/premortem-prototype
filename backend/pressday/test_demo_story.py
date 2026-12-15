import json

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client

from premortems.models import FixStatus, PreMortem, SignCheck

from .demo import FACILITATOR, SCENARIO, Http, ensure_facilitator
from .demo_story import DONE, Step, Story, Sub, by_rank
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

    def press(self, button: str = "next", ticks: int = 400) -> dict:
        """One press of the space bar (or Restart), played until it's done."""
        status, reply = self.http.post(f"/api/demo/{button}/")
        assert status == 202, reply
        for _ in range(ticks):
            self.played.step()
            state = self.state()
            if not state["busy"]:
                return state
        raise AssertionError(f"the part never finished:\n{self.room.printed[-2000:]}")

    def next(self) -> dict:
        """Presses on to the end of the next step: lands on it, then plays each of its parts."""
        state = self.press()
        while not done(state):
            assert not state["why"].startswith("Refused"), state
            state = self.press()
        return state


def done(state: dict) -> bool:
    """The step shown has played all its parts."""
    shown = state["progress"][state["step"] - 1]
    return shown["done"] == shown["parts"]


def finish(window: Window) -> dict:
    """Presses to the end of the step shown, without landing on the next."""
    state = window.state()
    while not done(state):
        state = window.press()
    return state


def panel(name: str, path: str) -> dict:
    return Client(HTTP_X_DEMO_PANEL=name).get(path).json()


def test_the_story_plays_from_the_owners_story_to_a_closed_edition_day(story):
    room, played = story
    window = Window(room, played)
    assert "Demo window: http://localhost:5173/demo/" in room.printed
    # The window lands on the first step and says why, before anything happens.
    state = window.state()
    assert (state["step"], state["of"], state["actor"]) == (1, 10, "owner")
    assert state["what"] == "Morgan puts a decision to the test."
    assert (state["shown"], state["panels"]) == (["owner"], {"owner": "/story/"})
    assert state["log"] == [
        {"kind": "step", "step": 1, "actor": "owner", "text": "Morgan puts a decision to the test."}
    ]
    assert [p["parts"] for p in state["progress"]] == [4, 3, 2, 1, 1, 2, 2, 2, 3, 2]
    assert not any(p["done"] for p in state["progress"])
    played.step()
    assert not PreMortem.objects.exists()

    # 1. The owner sets up the test, a part a press, each logged as the owner's.
    state = window.press()
    pre_mortem = PreMortem.objects.get()
    assert pre_mortem.owner.username == SCENARIO.owner_story.email
    assert not pre_mortem.pledged_at
    assert state["log"][-1] == {
        "kind": "part",
        "step": 1,
        "actor": "owner",
        "who": "Morgan",
        "text": played.steps[0].subs[0].note,
    }
    assert state["progress"][0] == {"parts": 4, "done": 1}
    # Each part shows its own page: the written-up decision on the completed form, then the
    # pledge, then the room, then (below) the roles.
    assert state["panels"] == {"owner": f"/pre-mortems/{pre_mortem.pk}/edit/"}
    assert window.press()["panels"] == {"owner": f"/pre-mortems/{pre_mortem.pk}/pledge/"}
    assert window.press()["panels"] == {"owner": f"/pre-mortems/{pre_mortem.pk}/room/"}
    state = finish(window)
    pre_mortem.refresh_from_db()
    assert pre_mortem.pledged_at is not None
    room_names = sorted(pre_mortem.room.values_list("name", flat=True))
    assert room_names == ["Ana", "Ben", "Chloe", "Dev", "Ezra"]
    assert len(state["log"]) == 5
    assert (state["step"], state["actor"]) == (1, "owner")
    assert state["panels"] == {"owner": f"/pre-mortems/{pre_mortem.pk}/roles/"}
    assert panel("owner", "/api/auth/me/")["username"] == SCENARIO.owner_story.email

    # 2. The facilitator takes it on: the next press lands on the invite, with nothing played.
    landed = window.press()
    assert (landed["step"], landed["actor"]) == (2, "facilitator")
    assert landed["log"][-1]["kind"] == "step"
    assert landed["panels"] == {"console": played.invite_url}
    assert not pre_mortem.invites.get().accepted_at
    state = finish(window)
    assert state["log"][-1]["who"] == "The facilitator"
    assert state["panels"] == {"console": f"/facilitating/{pre_mortem.pk}/practice/"}
    invite = pre_mortem.invites.get()
    assert (invite.practice, invite.confirmed_at is not None) == ("done", True)
    assert panel("console", "/api/auth/me/")["username"] == FACILITATOR

    # 3. Press day opens: the console and the shared screen. Morgan schedules it.
    state = window.next()
    assert [line.get("who") for line in state["log"][-3:]] == [None, "Morgan", "The facilitator"]
    press_day = PressDay.objects.get()
    assert state["actor"] == "facilitator"
    assert state["panels"] == {
        "console": f"/press-days/{press_day.pk}/",
        "screen": f"/screen/{press_day.screen_token}/",
    }
    # The owner joined from its own account, by its email, so press day recognised it.
    press_day.refresh_from_db()
    assert press_day.owner.name == SCENARIO.owner.name
    assert panel("owner", "/api/phone/")["name"] == SCENARIO.owner.name
    first_contributor = next(p.name for p in SCENARIO.cast if not p.owner)
    assert panel("phone", "/api/phone/")["name"] == first_contributor

    # 4 and 5 play as they land: one press each, logged as the room's.
    state = window.press()
    assert (state["step"], room.phase(), done(state)) == (4, "03", True)
    assert [line["kind"] for line in state["log"][-2:]] == ["step", "part"]
    assert state["log"][-1]["who"] == "The room"

    # 4 to 7. The room, a phase a press, with the screen and one more frame.
    for code, shown in (
        ("04", ["screen", "phone"]),
        ("06b", ["screen", "console"]),
        ("08", ["screen", "phone"]),
    ):
        state = window.next()
        assert (state["actor"], state["shown"], room.phase()) == ("room", shown, code)
        assert list(state["panels"]) == shown

    # 8. The corrected edition is printed: the screen and the owner's laptop.
    state = window.next()
    press_day.refresh_from_db()
    assert press_day.printed_at is not None
    assert press_day.owners_call == SCENARIO.owners_call
    assert state["panels"] == {
        "screen": f"/screen/{press_day.screen_token}/",
        "owner": f"/pre-mortems/{pre_mortem.pk}/",
    }

    # 9 and 10. The owner acts on it and makes the call.
    state = window.next()
    pre_mortem.refresh_from_db()
    assert pre_mortem.follow_ups_sent_at is not None
    follow_up = FixStatus.objects.filter(stage="follow_up").order_by("edition_item__rank")
    assert list(follow_up.values_list("status", flat=True)) == list(SCENARIO.owner_story.follow_up)
    state = window.next()
    assert state["finished"] and state["step"] == state["of"] == 10
    assert all(p["done"] == p["parts"] for p in state["progress"])
    # A line for each step and each part.
    assert len(state["log"]) == 10 + 22
    assert state["panels"] == {"owner": f"/pre-mortems/{pre_mortem.pk}/edition-day/"}
    pre_mortem.refresh_from_db()
    assert pre_mortem.gonogo_call == SCENARIO.owner_story.gonogo_call
    assert pre_mortem.closed_at is not None
    assert SignCheck.objects.filter(stage="edition_day").exists()
    assert window.http.post("/api/demo/next/")[1] == {
        "error": "The story is over. Restart to play it again."
    }


def test_no_step_says_what_comes_next(story):
    _, played = story
    for step in played.steps:
        assert 1 <= len(step.shown) <= 2
        assert step.why and "next" not in f"{step.what} {step.why}".lower()


def test_restart_deletes_only_the_storys_data_and_plays_again(story):
    room, played = story
    window = Window(room, played)
    elsewhere = get_user_model().objects.create_user("someone@example.com", password=PASSWORD)
    finish(window)
    for _ in range(2):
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
    assert (state["step"], state["busy"], len(state["log"])) == (1, False, 1)
    assert not any(p["done"] for p in state["progress"])
    assert list(PressDay.objects.values_list("pk", flat=True)) == [other["id"]]
    assert not PreMortem.objects.exists()
    users = set(get_user_model().objects.values_list("username", flat=True))
    assert users == {FACILITATOR, elsewhere.username}
    # And it plays again from the first step.
    finish(window)
    for _ in range(2):
        window.next()
    assert PressDay.objects.count() == 2
    replayed = PressDay.objects.exclude(pk=other["id"]).get()
    assert replayed.owner.name == SCENARIO.owner.name


def test_restart_mid_step_lets_the_step_finish_first(story):
    room, played = story
    window = Window(room, played)
    finish(window)
    for _ in range(2):
        window.next()
    # 03 plays as it lands, and takes several ticks: the cast seals its confidences first.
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
    assert window.state()["step"] == 1


def test_no_second_press_is_taken_while_a_part_plays(story):
    room, played = story
    window = Window(room, played)
    pressed_during: list[int] = []

    def slow() -> str:
        pressed_during.append(window.http.post("/api/demo/next/")[0])
        return DONE

    played.steps[0] = Step("owner", "A step.", "Why.", ("owner",), (Sub("A", slow), Sub("B", slow)))
    assert window.http.post("/api/demo/next/")[0] == 202
    played.step()
    assert pressed_during == [409]
    assert played.call == 1
    assert window.http.post("/api/demo/next/")[0] == 202
    played.step()
    assert pressed_during == [409, 409]
    assert played.call == 2 and played.at == 0


def test_a_refused_part_is_said_and_tried_again_from_itself(story):
    room, played = story
    window = Window(room, played)
    finish(window)
    calls: list[str] = []
    answers = iter(["The room is full.", DONE])

    def first() -> str:
        calls.append("first")
        return DONE

    def flaky() -> str:
        calls.append("flaky")
        return next(answers)

    played.steps[1] = Step(
        "facilitator", "A step.", "Why.", ("console",), (Sub("First.", first), Sub("Flaky.", flaky))
    )
    window.press()
    window.press()
    state = window.press()
    assert (state["step"], state["progress"][1]) == (2, {"parts": 2, "done": 1})
    assert state["why"] == "Refused: The room is full. Press space to try again."
    state = window.press()
    assert (state["step"], state["progress"][1], state["why"]) == (
        2,
        {"parts": 2, "done": 2},
        "Why.",
    )
    assert calls == ["first", "flaky", "flaky"]
    # The retry adds no second line to the log.
    assert [line["text"] for line in state["log"][-3:]] == ["A step.", "First.", "Flaky."]


def test_a_step_of_one_part_plays_as_it_lands(story):
    room, played = story
    window = Window(room, played)
    finish(window)
    window.next()
    window.next()
    assert window.http.post("/api/demo/next/")[0] == 202
    played.step()
    state = window.state()
    # 03: the window lands on the headline already playing, its line in the log.
    assert (state["step"], state["busy"], played.running) == (4, True, True)
    assert state["log"][-1]["text"] == played.steps[3].subs[0].note
    assert window.http.post("/api/demo/next/")[1] == {"error": "The last part is still playing."}


def test_by_rank_reads_statuses_in_rank_order_and_is_unsure_past_them():
    items = [{"id": 7, "rank": 2}, {"id": 3, "rank": 1}, {"id": 9, "rank": 3}]
    assert by_rank(("done", "under_way"), items) == {"3": "done", "7": "under_way", "9": "early"}


# The window's API


@pytest.fixture
def running(db, settings):
    settings.DEBUG = True
    return DemoState.objects.create(
        what="The story.", why="Because.", of=10, shown=["owner"], panels={"owner": "/"}
    )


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
        "of": 10,
        "actor": "owner",
        "what": "The story.",
        "why": "Because.",
        "busy": False,
        "finished": False,
        "shown": ["owner"],
        "panels": {"owner": "/"},
        "log": [],
        "progress": [],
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


def test_a_press_is_asked_once_until_the_part_has_played(running, window):
    response = press(window)
    assert response.status_code == 202
    assert response.json()["busy"]
    assert DemoState.objects.get().next_requested
    again = press(window)
    assert again.status_code == 409
    assert again.json() == {"error": "The last part is still playing."}


@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"busy": True}, "The last part is still playing."),
        ({"restart_requested": True}, "The last part is still playing."),
        ({"finished": True}, "The story is over. Restart to play it again."),
    ],
)
def test_a_press_is_refused_while_a_part_plays_or_after_the_end(running, window, change, error):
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
