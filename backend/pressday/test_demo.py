import io
import socket

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

from .demo import SCENARIO, Demo, Facilitator, Http, ballot, ensure_facilitator, wait_for_api
from .models import Contributor, PressDay

PASSWORD = "a demo passphrase"


class Room:
    """A demo against the live server, on Django's held clock, with no waits."""

    def __init__(self, live_server, clock, *, to=None, pace=0.0, now=None, tick=0.0) -> None:
        self.clock = clock
        self.elapsed = 0.0
        # Seconds that pass on every step, on Django's clock and the cast's alike.
        self.tick = tick
        self.out = io.StringIO()
        options = {"now": now} if now else {"now": lambda: self.elapsed} if tick else {}
        self.demo = Demo(
            api=live_server.url,
            password=PASSWORD,
            to=to,
            pace=pace,
            wait=self.wait,
            out=self.out,
            **options,
        )

    def wait(self, seconds: float) -> None:
        self.elapsed += seconds + 1
        self.clock.at(self.elapsed)

    def console(self) -> dict:
        return self.demo.console.get(self.demo.base_path + "/")[1]

    def phase(self) -> str:
        return self.console()["phase"]["code"]

    def run_until(self, done, steps: int = 400) -> None:
        for _ in range(steps):
            if done():
                return
            if self.tick:
                self.elapsed += self.tick
                self.clock.at(self.elapsed)
            self.demo.step()
        raise AssertionError(f"never got there; last lines:\n{self.out.getvalue()[-2000:]}")

    @property
    def printed(self) -> str:
        return self.out.getvalue()


@pytest.fixture
def room(live_server, clock, settings, transactional_db):
    settings.DEBUG = True
    ensure_facilitator(PASSWORD)

    def make(**options) -> Room:
        made = Room(live_server, clock, **options)
        made.demo.start()
        return made

    return make


def closing_answered(room: Room) -> bool:
    closing = room.console()["closing"]
    return bool(
        closing
        and closing["confidence_in"] == closing["confidence_of"]
        and closing["said_in"] == closing["said_of"]
        and closing["call_made"]
    )


def test_the_scenario_runs_to_a_printed_corrected_edition(room):
    demo = room(to="10")
    assert "Demo ready" in demo.printed
    press_day = demo.demo.press_day
    assert f"/press-days/{press_day['id']}/" in demo.printed
    assert f"code {press_day['join_code']}" in demo.printed
    for member in demo.demo.cast:
        assert f"{member.name:<6}  {member.rejoin_code}" in demo.printed

    demo.run_until(lambda: demo.phase() == "10" and closing_answered(demo))
    assert "Over to you at 10" in demo.printed
    status, state = demo.demo.console.post(demo.demo.base_path + "/close/")
    assert status == 200

    assert len(state["contributors"]) == 6
    titles = [item["title"] for item in state["correction"]["items"]]
    assert titles == [
        "We rushed to hit the date",
        "No real-world test and no way back",
        SCENARIO.text("a2"),
    ]
    assert [item["owner"] for item in state["correction"]["items"]] == ["Morgan", "Ben", "Chloe"]
    assert state["closing"]["call"] == "hold"
    totals = state["closing"]["totals"]
    assert totals and all(value is not None for value in totals.values())
    # Every planned share and already-said mark made it onto the record; Ben's spare note didn't.
    pieces = [p["text"] for item in state["correction"]["items"] for p in item["pieces"]]
    assert SCENARIO.text("d2") in pieces
    deleted = dict(Contributor.objects.values_list("name", "deleted_notes"))
    assert deleted == {"Ana": 0, "Ben": 1, "Chloe": 0, "Dev": 0, "Ezra": 0, "Morgan": 0}


def test_paced_fast_forward_waits_for_the_cast(room, settings):
    settings.WRITING_SECONDS = 20
    demo = room(to="06b", pace=1.0, tick=0.5)
    demo.run_until(lambda: demo.phase() == "06b", steps=3000)
    pieces = [p["text"] for item in demo.console()["board"]["items"] for p in item["pieces"]]
    assert len(pieces) == 9
    deleted = dict(Contributor.objects.values_list("name", "deleted_notes"))
    assert deleted == {"Ana": 0, "Ben": 1, "Chloe": 0, "Dev": 0, "Ezra": 0, "Morgan": 0}


def test_fast_forward_hands_over_at_the_phase_and_the_cast_carries_on(room):
    demo = room(to="07")
    demo.run_until(lambda: demo.phase() == "07")
    demo.run_until(lambda: demo.console()["vote"]["in"] == 6)
    for _ in range(3):
        demo.demo.step()
    vote = demo.console()["vote"]
    assert not vote["revealed"]
    assert demo.phase() == "07"
    assert "Over to you at 07" in demo.printed


def test_on_autopilot_the_cast_never_plays_the_facilitator(room):
    demo = room()
    demo.run_until(lambda: demo.console()["confidence_sealed"] == 6)
    for _ in range(3):
        demo.demo.step()
    state = demo.console()
    assert state["phase"]["code"] == "02"
    assert not any(c["owner"] for c in state["contributors"])
    assert "Mark Morgan as the owner" in demo.printed


def test_a_taken_seat_and_a_removed_member_stop_acting(room):
    demo = room()
    ana = demo.demo.cast[0]
    browser = Http(demo.demo.api)
    browser.get("/api/csrf/")
    taken = browser.post(
        "/api/join/",
        {"code": demo.demo.press_day["join_code"], "name": "Ana", "rejoin_code": ana.rejoin_code},
    )
    assert taken[0] == 200
    demo.demo.console.post(f"{demo.demo.base_path}/contributors/{_id('Ben')}/remove/")
    for _ in range(3):
        demo.demo.step()
    assert "Ana's seat was taken from a browser" in demo.printed
    assert "Ben was removed" in demo.printed
    assert Contributor.objects.get(name="Ana").confidence is None
    assert Contributor.objects.get(name="Chloe").confidence is not None


def _id(name: str) -> int:
    return Contributor.objects.get(name=name).id


def test_a_refused_write_is_reported_and_the_cast_carries_on(room):
    demo = room()
    ana = demo.demo.cast[0]
    real = ana.http.request
    refusals = []

    def refuse_once(method, path, body=None):
        if method == "POST" and not refusals:
            refusals.append(path)
            return 409, {"error": "The turn has moved on."}
        return real(method, path, body)

    ana.http.request = refuse_once
    demo.demo.step()
    assert "Ana: The turn has moved on." in demo.printed
    assert Contributor.objects.get(name="Ana").confidence is None
    demo.demo.step()
    assert Contributor.objects.get(name="Ana").confidence == 3


def test_paced_the_cast_waits_between_actions_and_spreads_its_notes(room):
    seconds = [0.0]
    demo = room(pace=1.0, now=lambda: seconds[0])
    demo.demo.step()
    assert not Contributor.objects.filter(confidence__isnull=False).exists()

    seconds[0] = 3.01
    demo.demo.step()
    assert Contributor.objects.filter(confidence__isnull=False).count() == 6

    base = demo.demo.base_path
    morgan = _id("Morgan")
    demo.demo.console.post(f"{base}/owner/", {"contributor": morgan})
    for phase in ("02", "03"):
        demo.demo.console.post(f"{base}/advance/", {"phase": phase})
    seconds[0] = 6.02
    demo.demo.step()
    seconds[0] = 9.03
    demo.demo.step()
    # Writing has only just started, so each has written its first note and waits for the rest.
    assert all(c.notes.count() == 1 for c in Contributor.objects.all())

    demo.clock.at(demo.demo.console.get(base + "/")[1]["prompt_at_seconds_left"])
    for _ in range(3):
        seconds[0] += 3.01
        demo.demo.step()
    assert all(
        c.notes.count() == len(p.notes)
        for c, p in zip(Contributor.objects.order_by("id"), SCENARIO.cast, strict=True)
    )


# The facilitator in the sharing round


def _round(speaker: str, also_said: list[dict]) -> dict:
    piece = {"id": 1, "speaker": "Ben", "text": SCENARIO.text("b2"), "also_said": also_said}
    return {
        "speaker": {"id": 9, "name": speaker},
        "chosen": True,
        "turn": 4,
        "over": False,
        "pieces": [piece],
    }


@pytest.mark.parametrize(
    ("speaker", "also_said", "presses_next"),
    [
        ("Ben", [], False),  # Dev still has to mark "We had no rollback plan."
        ("Ben", [{"name": "Dev", "text": SCENARIO.text("d1")}], True),
        ("Dev", [], True),  # Dev can't mark on Dev's own turn
    ],
)
def test_next_waits_for_a_mark_against_a_piece_on_the_record(speaker, also_said, presses_next):
    writes = []

    class Console:
        def request(self, method, path, body=None):
            writes.append(path)
            return 200, {}

    demo = Demo(password="", out=io.StringIO())
    demo.press_day = {"id": 1}
    Facilitator(demo, Console(), "06b")._on_the_record({"round": _round(speaker, also_said)})
    assert writes == (["/api/press-days/1/turn/next/"] if presses_next else [])


# The ballot


def test_a_ballot_stays_valid_when_chosen_pieces_share_an_item():
    # Two pieces wanted 2 + 1 votes, merged into item 7.
    votes = ballot({7: 3}, [5, 7, 9], 3)
    assert votes == {"7": 2, "5": 1}


def test_a_ballot_on_a_one_item_board_puts_what_is_due_there():
    assert ballot({}, [4], 2) == {"4": 2}


# The command


def test_waiting_for_the_api_gives_up_naming_the_address():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    with pytest.raises(RuntimeError, match=f"http://127.0.0.1:{port}"):
        wait_for_api(f"http://127.0.0.1:{port}", seconds=0.5)


@pytest.mark.django_db
def test_an_unknown_phase_is_refused_before_anything_is_created(settings):
    settings.DEBUG = True
    with pytest.raises(CommandError, match="10"):
        call_command("demo", "--to", "09")
    assert not PressDay.objects.exists()
    assert not get_user_model().objects.exists()


@pytest.mark.django_db
def test_the_demo_runs_only_in_development(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError, match="DJANGO_DEBUG=1"):
        call_command("demo")
    assert not get_user_model().objects.exists()


@pytest.mark.django_db
def test_the_facilitator_gets_the_given_password_or_a_random_one():
    assert ensure_facilitator("chosen words") == "chosen words"
    user = get_user_model().objects.get(username="demo")
    assert user.check_password("chosen words")
    first, second = ensure_facilitator(None), ensure_facilitator(None)
    assert first != second
    user.refresh_from_db()
    assert user.check_password(second)
