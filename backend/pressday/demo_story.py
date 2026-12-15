"""The demo window's story: the owner's whole pre-mortem around one press day, played at /demo/.

Every actor is scripted and acts only through the API the browsers use: the owner with its own
account, the facilitator `demo`, and the cast on their phones. The window's "Next step" asks for
one step; the story runs it, which on press day means playing the room to the start of the next
phase. The story's state, and the sessions the read-only panels borrow, live in the one DemoState
row, which the window's API reads and writes.
"""

from __future__ import annotations

import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta
from http.cookiejar import CookieJar

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone

from .demo import FACILITATOR, Demo, Facilitator, Http, Member
from .models import DemoState, PressDay

COMMITMENT_DAYS = 30
EDITION_DAYS = 120
UNSURE = "early"
# Press day, one step per phase: the room is played to the start of each.
PHASE_STEPS = (
    ("03", "The headline"),
    ("04", "Off the record"),
    ("05", "On the record"),
    ("06b", "Putting it together"),
    ("07", "Choosing the lead"),
    ("08", "The correction"),
    ("10", "Corrected edition"),
)
DONE = "done"
RUNNING = "running"


@dataclass(frozen=True)
class Step:
    act: str  # setup, press_day or after
    actor: str  # owner, facilitator or room
    title: str
    # DONE, RUNNING (call again on the next tick) or the error that stopped it.
    run: Callable[[], str]


def session_key(jar: CookieJar) -> str | None:
    return next((c.value for c in jar if c.name == settings.SESSION_COOKIE_NAME), None)


def by_rank(statuses: tuple[str, ...], items: list[dict]) -> dict[str, str]:
    """Each item's status by its id, in rank order; items past the scenario's list are unsure."""
    ranked = sorted(items, key=lambda i: i["rank"])
    return {
        str(i["id"]): (statuses[n] if n < len(statuses) else UNSURE) for n, i in enumerate(ranked)
    }


def fixes(items: list[dict]) -> list[dict]:
    return [i for i in items if not i["watch"] and not i["accepted"]]


def closing_answered(console: dict) -> bool:
    closing = console["closing"]
    return bool(
        closing
        and closing["confidence_in"] == closing["confidence_of"]
        and closing["said_in"] == closing["said_of"]
        and closing["call_made"]
    )


class Story:
    def __init__(self, demo: Demo, today: date | None = None) -> None:
        self.demo = demo
        self.scenario = demo.scenario
        self.owner_story = demo.scenario.owner_story
        self.today = today or timezone.localdate()
        self.steps = self._steps()
        self._fresh()

    def _fresh(self) -> None:
        """Everything a replay starts again from: new actors and no progress."""
        self.owner = Http(self.demo.api)
        self.password = secrets.token_urlsafe(12)
        self.pre_mortem: int | None = None
        self.room: dict[str, int] = {}
        self.invite_url = ""
        self.items: list[dict] = []
        self.done = 0
        self.running = False
        self.last = "The story starts."
        self.panels: dict[str, str | None] = {
            "console": None,
            "screen": None,
            "phone": None,
            "owner": "/",
        }
        name = self.scenario.owner.name
        self.demo.cast = [
            Member(self.demo, p, http=self.owner, email=self.owner_story.email)
            if p.name == name
            else Member(self.demo, p)
            for p in self.scenario.cast
        ]
        self.demo.facilitator = None
        self.demo.press_day = {}
        self.demo.owner_joins_by_email = True

    def _steps(self) -> list[Step]:
        owner = self.scenario.owner.name
        steps = [
            Step("setup", "owner", f"{owner} writes the story and makes an account", self._story),
            Step("setup", "owner", f"{owner} agrees to go last and not to rebut", self._pledge),
            Step("setup", "owner", f"{owner} lists who's in the room", self._room),
            Step(
                "setup", "owner", f"{owner} tags the skeptic and invites a facilitator", self._roles
            ),
            Step("setup", "facilitator", "The facilitator accepts the invite", self._accept),
            Step("setup", "facilitator", "The facilitator runs the practice", self._practice),
            Step("setup", "facilitator", "The facilitator confirms the setup", self._confirm),
            Step("setup", "owner", f"{owner} schedules press day for today", self._schedule),
            Step("press_day", "facilitator", "The facilitator opens press day", self._open),
        ]
        steps += [
            Step("press_day", "room", f"The room moves on to {code} · {name}", self._phase(code))
            for code, name in PHASE_STEPS
        ]
        owners = (
            ("reads the private debrief", self._debrief),
            ("sends the follow-ups", self._follow_ups),
            ("saves the follow-up edition", self._follow_up_edition),
            ("makes the go/no-go call", self._go_no_go),
            ("marks edition day and closes the story", self._edition_day),
        )
        steps.append(
            Step(
                "after", "facilitator", "The facilitator prints the corrected edition", self._print
            )
        )
        steps += [Step("after", "owner", f"{owner} {what}", run) for what, run in owners]
        return steps

    # The demo's state, for the window

    def start(self) -> None:
        self.demo.sign_in()
        DemoState.objects.all().delete()
        DemoState.objects.create(label="", panels=self.panels)
        self._save()
        self.demo.say("")
        self.demo.say(f"Demo window: {self.demo.web}/demo/")
        self.demo.say("  Next step, → or space moves the story on; Restart plays it again.")
        self.demo.say("")

    @property
    def finished(self) -> bool:
        return self.done >= len(self.steps)

    def _shown(self) -> Step:
        """The step whose screen the window shows: the last one done, or the first."""
        return self.steps[max(self.done - 1, 0)]

    def _caption(self) -> str:
        if self.finished:
            return f"{self.last} That's the whole story."
        return f"{self.last} Next: {self.steps[self.done].title}."

    def _sessions(self) -> dict:
        phone = next(m for m in self.demo.cast if not m.person.owner)
        return {
            "console": session_key(self.demo.console.jar),
            "phone": session_key(phone.http.jar),
            "owner": session_key(self.owner.jar),
        }

    def _save(self) -> None:
        shown = self._shown()
        DemoState.objects.update(
            step=self.done,
            of=len(self.steps),
            act=shown.act,
            actor=shown.actor,
            label=self._caption(),
            busy=self.running,
            finished=self.finished,
            panels=self.panels,
            sessions=self._sessions(),
        )

    def step(self) -> None:
        """One tick: take a restart or a Next, or carry on with the running step."""
        state = DemoState.objects.get()
        if not self.running and state.restart_requested:
            self._restart()
            DemoState.objects.update(restart_requested=False, next_requested=False)
        elif not self.running and state.next_requested and not self.finished:
            self.running = True
            # Busy in the same write, so no second press is taken while this step starts.
            DemoState.objects.update(next_requested=False, busy=True)
        if self.running:
            self._run(self.steps[self.done])
        self._save()

    def _run(self, step: Step) -> None:
        outcome = step.run()
        if outcome == RUNNING:
            return
        self.running = False
        if outcome == DONE:
            self.done += 1
            self.last = f"{step.title}."
        else:
            self.last = f"{step.title} was refused: {outcome}. Press Next to try again."
            self.demo.say(f"Refused: {outcome}")

    def _restart(self) -> None:
        """Deletes only what the story made, then starts it again with fresh actors."""
        if self.pre_mortem is not None:
            PressDay.objects.filter(pre_mortem_id=self.pre_mortem).delete()
        get_user_model().objects.filter(username=self.owner_story.email).delete()
        self._fresh()
        self.demo.say("Restarted the story")

    def run(self, stop: Callable[[], bool] = lambda: False, poll: float = 1.0) -> None:
        while not stop():
            self.step()
            if poll:
                time.sleep(poll)

    # The calls each step makes

    def _call(self, http: Http, method: str, path: str, body: object = None) -> tuple[dict, str]:
        """The reply and DONE, or {} and the error."""
        status, reply = http.request(method, path, body)
        if status == 0 or status >= 400:
            return {}, str(reply.get("error", status))
        return reply, DONE

    def _path(self, page: str = "") -> str:
        return f"/pre-mortems/{self.pre_mortem}/" + (f"{page}/" if page else "")

    def _api(self, page: str = "") -> str:
        return "/api" + self._path(page)

    def _as_owner(self, method: str, page: str, body: object = None, show: str = "") -> str:
        _, outcome = self._call(self.owner, method, self._api(page), body)
        if outcome == DONE:
            self.panels["owner"] = self._path(show or page)
        return outcome

    # Setup: the owner

    def _story(self) -> str:
        scenario, story = self.scenario, self.owner_story
        self.owner.get("/api/csrf/")
        body = {
            "name": story.account_name,
            "email": story.email,
            "password": self.password,
            "story": {
                "name": story.story_name,
                "decision": scenario.story,
                "success": scenario.success,
                "commitment_date": (self.today + timedelta(days=COMMITMENT_DAYS)).isoformat(),
                "edition_date": (self.today + timedelta(days=EDITION_DAYS)).isoformat(),
                "status": "approved",
                "committed_reason": "",
            },
        }
        reply, outcome = self._call(self.owner, "POST", "/api/owners/", body)
        if outcome == DONE:
            self.pre_mortem = reply["pre_mortem"]["id"]
            self.panels["owner"] = self._path()
        return outcome

    def _pledge(self) -> str:
        return self._as_owner("POST", "pledge", {"go_last": True, "no_rebuttal": True})

    def _room(self) -> str:
        members = [
            {"name": name, "team": team, "relationship": relationship}
            for name, (team, relationship) in self.owner_story.room.items()
        ]
        body = {"members": members, "hold_reason": ""}
        reply, outcome = self._call(self.owner, "PUT", self._api("room"), body)
        if outcome == DONE:
            self.room = {m["name"]: m["id"] for m in reply["members"]}
            self.panels["owner"] = self._path("room")
        return outcome

    def _roles(self) -> str:
        story = self.owner_story
        body = {
            "facilitator": {"name": story.facilitator_name, "sign_in": FACILITATOR},
            "skeptic_id": self.room[story.skeptic],
            "outsider_id": None,
            "skeptic_reason": "",
            "outsider_reason": story.outsider_reason,
            "remove_member_id": None,
        }
        reply, outcome = self._call(self.owner, "PUT", self._api("roles"), body)
        if outcome == DONE:
            self.panels["owner"] = self._path("roles")
            self.invite_url = reply["facilitator"]["invite_url"]
        return outcome

    def _schedule(self) -> str:
        story = self.owner_story
        body = {
            "date": self.today.isoformat(),
            "start": story.start,
            "minutes": story.minutes,
            "gap_reason": "",
            "length_reason": "",
        }
        return self._as_owner("PUT", "schedule", body)

    # Setup: the facilitator

    def _as_facilitator(self, path: str, body: object, show: str) -> str:
        _, outcome = self._call(self.demo.console, "POST", path, body)
        if outcome == DONE:
            self.panels["console"] = show
        return outcome

    def _practice_page(self) -> str:
        return f"/facilitating/{self.pre_mortem}/practice/"

    def _accept(self) -> str:
        token = self.invite_url.removeprefix("/invites/").strip("/")
        return self._as_facilitator(f"/api/invites/{token}/accept/", None, self.invite_url)

    def _practice(self) -> str:
        page = self._practice_page()
        return self._as_facilitator(f"/api{page}", {"practice": self.owner_story.practice}, page)

    def _confirm(self) -> str:
        path = f"/api/facilitating/{self.pre_mortem}/confirm/"
        return self._as_facilitator(path, {"confirm": True}, self._practice_page())

    def _open(self) -> str:
        api = f"/api/facilitating/{self.pre_mortem}/"
        _, outcome = self._call(self.demo.console, "POST", api + "press-day/")
        if outcome != DONE:
            return outcome
        detail, outcome = self._call(self.demo.console, "GET", api)
        if outcome != DONE:
            return outcome
        press_day = detail["press_day"]
        self.demo.seat(press_day)
        self.panels.update(
            console=f"/press-days/{press_day['id']}/",
            screen=press_day["screen_url"],
            phone="/join/",
            owner="/join/",
        )
        return DONE

    # Press day: the room, a phase at a time

    def _phase(self, code: str) -> Callable[[], str]:
        def play() -> str:
            if self.demo.facilitator is None or self.demo.facilitator.to != code:
                self.demo.facilitator = Facilitator(self.demo, self.demo.console, code)
            self.demo.step()
            return DONE if self.demo.facilitator.done else RUNNING

        return play

    def _print(self) -> str:
        """Waits for the room's closing answers and the owner's call, then prints."""
        self.demo.step()
        console, outcome = self._call(self.demo.console, "GET", self.demo.base_path + "/")
        if outcome != DONE:
            return outcome
        if not closing_answered(console):
            return RUNNING
        _, outcome = self._call(self.demo.console, "POST", self.demo.base_path + "/close/")
        if outcome == DONE:
            self.panels.update(console=None, screen=None, phone=None, owner=self._path())
        return outcome

    # After print: the owner

    def _debrief(self) -> str:
        reply, outcome = self._call(self.owner, "GET", self._api("debrief"))
        if outcome == DONE:
            self.items = reply["items"]
            self.panels["owner"] = self._path("debrief")
        return outcome

    def _follow_ups(self) -> str:
        return self._as_owner("POST", "follow-ups")

    def _follow_up_edition(self) -> str:
        body = {"fixes": by_rank(self.owner_story.follow_up, fixes(self.items))}
        return self._as_owner("PUT", "follow-up-edition", body)

    def _go_no_go(self) -> str:
        story = self.owner_story
        body = {
            "signs": by_rank(story.gonogo_signs, self.items),
            "fixes": by_rank(story.gonogo_fixes, fixes(self.items)),
            "call": story.gonogo_call,
            "note": story.gonogo_note,
        }
        return self._as_owner("PUT", "go-no-go", body)

    def _edition_day(self) -> str:
        story = self.owner_story
        body = {
            "signs": by_rank(story.edition_day_signs, self.items),
            "notes": {},
            "unpredicted": list(story.unpredicted),
            "summary": story.summary,
        }
        outcome = self._as_owner("PUT", "edition-day", body)
        if outcome != DONE:
            return outcome
        return self._as_owner("POST", "edition-day/finish", show="edition-day")
