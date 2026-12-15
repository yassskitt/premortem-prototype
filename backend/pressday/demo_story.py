"""The demo window's story: the owner's whole pre-mortem around one press day, shown at /demo/.

A scripted owner, with its own account and session, acts through the owner's API one step each
time the window's "Next step" is pressed. Between its steps the person runs the console: accepts
the invite, practises and confirms, opens press day from proofs and runs it with the cast on
autopilot. The story's state, and the sessions the read-only panels borrow, are kept in the one
DemoState row, which the window's API reads.
"""

from __future__ import annotations

import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta
from http.cookiejar import CookieJar

from django.conf import settings
from django.utils import timezone

from .demo import FACILITATOR, Demo, Http, Member
from .models import DemoState

COMMITMENT_DAYS = 30
EDITION_DAYS = 120
UNSURE = "early"


@dataclass(frozen=True)
class Stage:
    # Who moves the story on: "owner" on Next step, "console" when the person has done its part.
    by: str
    label: str
    act: Callable[[], bool]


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


class Story:
    def __init__(self, demo: Demo, today: date | None = None) -> None:
        self.demo = demo
        self.scenario = demo.scenario
        self.owner_story = demo.scenario.owner_story
        self.today = today or timezone.localdate()
        self.owner = Http(demo.api)
        self.password = secrets.token_urlsafe(12)
        self.pre_mortem: int | None = None
        self.invite_url = ""
        self.room: dict[str, int] = {}
        self.items: list[dict] = []
        self.seated = False
        self.printed = False
        self.stage = 0
        name = self.scenario.owner.name
        self.demo.cast = [
            Member(demo, m.person, http=self.owner, email=self.owner_story.email)
            if m.person.name == name
            else m
            for m in demo.cast
        ]
        self.stages = self._stages()

    def _stages(self) -> list[Stage]:
        owner = self.scenario.owner.name
        return [
            Stage("owner", f"Next: {owner} writes the story and makes an account.", self._story),
            Stage("owner", f"Next: {owner} agrees to go last and not to rebut.", self._pledge),
            Stage("owner", f"Next: {owner} lists who's in the room.", self._room),
            Stage("owner", f"Next: {owner} tags the skeptic and invites you.", self._roles),
            Stage(
                "console",
                f"In the console: sign in as {FACILITATOR}, accept the invite, run the practice "
                "and confirm.",
                self._confirmed,
            ),
            Stage("owner", f"Next: {owner} schedules press day for today.", self._schedule),
            Stage("console", "In the console: open press day from proofs.", self._opened),
            Stage(
                "console",
                "Press day: run the room in the console, through to print.",
                self._printed,
            ),
            Stage("owner", f"Next: {owner} reads the private debrief.", self._debrief),
            Stage("owner", f"Next: {owner} sends the follow-ups.", self._follow_ups),
            Stage("owner", f"Next: {owner} saves the follow-up edition.", self._follow_up_edition),
            Stage("owner", f"Next: {owner} makes the go/no-go call.", self._go_no_go),
            Stage(
                "owner", f"Next: {owner} marks edition day and closes the story.", self._edition_day
            ),
        ]

    # The demo's state, for the window

    def start(self) -> None:
        self.demo.sign_in()
        self.panels = {"console": "/console/", "screen": None, "phone": None, "owner": "/"}
        DemoState.objects.all().delete()
        DemoState.objects.create(label=self.stages[0].label, panels=self.panels)
        self.demo.say("")
        self.demo.say("Demo window ready")
        self.demo.say(f"  Open:     {self.demo.web}/demo/")
        self.demo.say(f"  Sign in:  {FACILITATOR} / {self.demo.password}  (in the console panel)")
        self.demo.say("")

    def _save(self, **fields: object) -> None:
        DemoState.objects.update(**fields)

    def _sessions(self) -> dict:
        phone = next(m for m in self.demo.cast if not m.person.owner)
        return {"phone": session_key(phone.http.jar), "owner": session_key(self.owner.jar)}

    @property
    def finished(self) -> bool:
        return self.stage >= len(self.stages)

    def step(self) -> None:
        state = DemoState.objects.get()
        if not self.finished:
            stage = self.stages[self.stage]
            if stage.by == "console" or state.next_requested:
                if stage.act():
                    self.stage += 1
                if stage.by == "owner":
                    # Only the press this step answered: a later one waits for the next step.
                    DemoState.objects.filter(pk=state.pk).update(next_requested=False)
        if self.seated and not self.printed:
            self.demo.step()
        done = self.finished
        label = (
            "The story is closed. That's the whole demo." if done else self.stages[self.stage].label
        )
        waiting = not done and self.stages[self.stage].by == "console"
        self._save(
            step=self.stage,
            label=label,
            waiting_on_console=waiting,
            finished=done,
            panels=self.panels,
            sessions=self._sessions(),
        )

    def run(self, stop: Callable[[], bool] = lambda: False, poll: float = 1.0) -> None:
        while not stop():
            self.step()
            if poll:
                time.sleep(poll)

    # The owner, through the owner's API

    def _owner(self, method: str, path: str, body: object, done: str) -> dict | None:
        status, reply = self.owner.request(method, path, body)
        who = self.scenario.owner.name
        if status == 0 or status >= 400:
            self.demo.say(f"{who}: {reply.get('error', status)}")
            return None
        self.demo.say(f"{who} {done}")
        return reply

    def _path(self, page: str = "") -> str:
        return f"/pre-mortems/{self.pre_mortem}/" + (f"{page}/" if page else "")

    def _api(self, page: str = "") -> str:
        return "/api" + self._path(page)

    def _story(self) -> bool:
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
        reply = self._owner("POST", "/api/owners/", body, "wrote the story and made an account")
        if reply is None:
            return False
        self.pre_mortem = reply["pre_mortem"]["id"]
        self.panels["owner"] = self._path()
        return True

    def _pledge(self) -> bool:
        body = {"go_last": True, "no_rebuttal": True}
        if self._owner("POST", self._api("pledge"), body, "signed the pledge") is None:
            return False
        self.panels["owner"] = self._path("pledge")
        return True

    def _room(self) -> bool:
        members = [
            {"name": name, "team": team, "relationship": relationship}
            for name, (team, relationship) in self.owner_story.room.items()
        ]
        body = {"members": members, "hold_reason": ""}
        reply = self._owner("PUT", self._api("room"), body, "listed the room")
        if reply is None:
            return False
        self.room = {m["name"]: m["id"] for m in reply["members"]}
        self.panels["owner"] = self._path("room")
        return True

    def _roles(self) -> bool:
        story = self.owner_story
        body = {
            "facilitator": {"name": story.facilitator_name, "sign_in": FACILITATOR},
            "skeptic_id": self.room[story.skeptic],
            "outsider_id": None,
            "skeptic_reason": "",
            "outsider_reason": story.outsider_reason,
            "remove_member_id": None,
        }
        reply = self._owner("PUT", self._api("roles"), body, "tagged the skeptic and invited you")
        if reply is None:
            return False
        self.invite_url = reply["facilitator"]["invite_url"]
        self.panels["owner"] = self._path("roles")
        self.panels["console"] = self.invite_url
        return True

    def _schedule(self) -> bool:
        story = self.owner_story
        body = {
            "date": self.today.isoformat(),
            "start": story.start,
            "minutes": story.minutes,
            "gap_reason": "",
            "length_reason": "",
        }
        if self._owner("PUT", self._api("schedule"), body, "scheduled press day") is None:
            return False
        self.panels["owner"] = self._path("schedule")
        self.panels["console"] = f"/facilitating/{self.pre_mortem}/proofs/"
        return True

    def _debrief(self) -> bool:
        reply = self._owner("GET", self._api("debrief"), None, "read the debrief")
        if reply is None:
            return False
        self.items = reply["items"]
        self.panels["owner"] = self._path("debrief")
        return True

    def _follow_ups(self) -> bool:
        if self._owner("POST", self._api("follow-ups"), None, "sent the follow-ups") is None:
            return False
        self.panels["owner"] = self._path("follow-ups")
        return True

    def _follow_up_edition(self) -> bool:
        body = {"fixes": by_rank(self.owner_story.follow_up, fixes(self.items))}
        done = "saved the follow-up edition"
        if self._owner("PUT", self._api("follow-up-edition"), body, done) is None:
            return False
        self.panels["owner"] = self._path("follow-up-edition")
        return True

    def _go_no_go(self) -> bool:
        story = self.owner_story
        body = {
            "signs": by_rank(story.gonogo_signs, self.items),
            "fixes": by_rank(story.gonogo_fixes, fixes(self.items)),
            "call": story.gonogo_call,
            "note": story.gonogo_note,
        }
        if self._owner("PUT", self._api("go-no-go"), body, "made the go/no-go call") is None:
            return False
        self.panels["owner"] = self._path("go-no-go")
        return True

    def _edition_day(self) -> bool:
        story = self.owner_story
        body = {
            "signs": by_rank(story.edition_day_signs, self.items),
            "notes": {},
            "unpredicted": list(story.unpredicted),
            "summary": story.summary,
        }
        if self._owner("PUT", self._api("edition-day"), body, "marked edition day") is None:
            return False
        if self._owner("POST", self._api("edition-day/finish"), None, "closed the story") is None:
            return False
        self.panels["owner"] = self._path("edition-day")
        return True

    # The console's turns, read as the facilitator

    def _facilitating(self) -> dict | None:
        status, reply = self.demo.console.get(f"/api/facilitating/{self.pre_mortem}/")
        return reply if status == 200 else None

    def _confirmed(self) -> bool:
        detail = self._facilitating()
        return detail is not None and detail["confirmed_at"] is not None

    def _opened(self) -> bool:
        detail = self._facilitating()
        press_day = detail and detail["press_day"]
        if not press_day:
            return False
        self.demo.owner_joins_by_email = True
        self.demo.seat(press_day)
        self.seated = True
        self.panels.update(
            console=f"/press-days/{press_day['id']}/",
            screen=press_day["screen_url"],
            phone="/join/",
            owner="/join/",
        )
        return True

    def _printed(self) -> bool:
        detail = self._facilitating()
        if detail is None or detail["press_day"]["join_code"] is not None:
            return False
        self.printed = True
        self.panels["owner"] = self._path()
        return True
