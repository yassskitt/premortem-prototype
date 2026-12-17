"""The demo window's story: the owner's whole pre-mortem around one press day, played at /demo/.

Every actor is scripted and acts only through the API the browsers use: the owner with its own
account, the facilitator `demo`, and the cast on their phones. The story has ten steps of one to
four parts. Each press of the window's space bar plays the step's next part (on press day, playing
the room to the start of a phase), or once all have played, lands on the next step. The
story's state, and the sessions the read-only panels borrow, live in the one DemoState row, which
the window's API reads and writes.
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
DONE = "done"
RUNNING = "running"


@dataclass(frozen=True)
class Sub:
    """One part of a step: who does it, its line in the window's log, and the call that plays it."""

    note: str
    # DONE, RUNNING (call again on the next tick) or the error that stopped it; a refused call is
    # tried again by the next press, not the whole step.
    run: Callable[[], str]
    # owner, facilitator or room; the step's actor when empty.
    who: str = ""


@dataclass(frozen=True)
class Step:
    actor: str  # owner, facilitator or room
    what: str
    why: str
    # The panels the window shows for this step, in order: one or two of console, screen,
    # phone and owner.
    shown: tuple[str, ...]
    # The step's parts, in order, a press each. A step of one part plays as the window lands on
    # it, in the same press.
    subs: tuple[Sub, ...]

    @property
    def plays_on_landing(self) -> bool:
        return len(self.subs) == 1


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
        # The step the window shows, and how many of its parts have played.
        self.at = 0
        self.call = 0
        self.running = False
        self.refused = ""
        # The window's running log: a line for each step landed on and each part played.
        self.log: list[dict] = []
        self.panels: dict[str, str | None] = {
            "console": None,
            "screen": None,
            "phone": None,
            # The new story form the owner starts on.
            "owner": "/story/",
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
        self._land()

    def _steps(self) -> list[Step]:
        owner = self.scenario.owner.name
        return [
            Step(
                "owner",
                f"{owner} puts a decision to the test.",
                f"{owner} names the bet, promises to listen last without rebutting, and invites "
                "the people most likely to see it fail, a skeptic among them.",
                ("owner",),
                (
                    Sub(
                        f"{owner} writes up the decision: what's changing, by when, and what "
                        "success looks like.",
                        self._story,
                    ),
                    Sub(
                        f"{owner} promises to speak last on press day and not to rebut.",
                        self._pledge,
                    ),
                    Sub(
                        f"{owner} lists the room: {len(self.owner_story.room)} people from the "
                        "teams the decision touches.",
                        self._room,
                    ),
                    Sub(
                        f"{owner} tags {self.owner_story.skeptic} as the skeptic and invites a "
                        "facilitator.",
                        self._roles,
                    ),
                ),
            ),
            Step(
                "facilitator",
                "A neutral facilitator takes it on.",
                f"{owner} doesn't run the session, so the room can speak without managing "
                "the owner's reaction.",
                ("console",),
                (
                    Sub(f"The facilitator accepts {owner}'s invite.", self._accept),
                    Sub(
                        "They run a short practice of the moments where the facilitator's "
                        "voice matters.",
                        self._practice,
                    ),
                    Sub(
                        f"They confirm the setup, so {owner} can schedule press day.",
                        self._confirm,
                    ),
                ),
            ),
            Step(
                "facilitator",
                "Press day opens.",
                "Everyone joins on their own phone, and the shared screen keeps the room on one "
                "question at a time.",
                ("console", "screen"),
                (
                    Sub(
                        f"{owner} schedules press day for today, "
                        f"{self.owner_story.minutes} minutes.",
                        self._schedule,
                        who="owner",
                    ),
                    Sub(
                        "The facilitator opens press day, and everyone joins on their phone "
                        "with a code.",
                        self._open,
                    ),
                ),
            ),
            Step(
                "room",
                "The headline: it has already failed.",
                "Imagining the failure as fact makes people name risks they would otherwise "
                "keep quiet.",
                ("screen", "phone"),
                (
                    Sub(
                        "Every screen shows the same headline, in the past tense: the decision "
                        "has failed.",
                        self._phase("03"),
                    ),
                ),
            ),
            Step(
                "room",
                "Off the record.",
                "Each person writes their reasons privately first, so the loudest voice can't "
                "set the agenda.",
                ("screen", "phone"),
                (
                    Sub(
                        "Each person writes their reasons on their own phone; nobody sees "
                        "anyone else's.",
                        self._phase("04"),
                    ),
                ),
            ),
            Step(
                "room",
                "On the record.",
                "Reasons are read aloud and grouped, so the room sees which risks many people "
                "share.",
                ("screen", "console"),
                (
                    Sub(
                        f"In turn, each person reads one reason aloud while {owner} stays silent.",
                        self._phase("05"),
                    ),
                    Sub(
                        "The facilitator groups the reasons that say the same thing.",
                        self._phase("06b"),
                        who="facilitator",
                    ),
                ),
            ),
            Step(
                "room",
                "The lead and the correction.",
                f"The room votes for the risk that matters most and agrees on a fix, while "
                f"{owner} listens instead of rebutting.",
                ("screen", "phone"),
                (
                    Sub(
                        "The room votes on which risk leads the corrected edition.",
                        self._phase("07"),
                    ),
                    Sub(
                        "Together they write the correction: what changes, who owns it, and "
                        "the sign to watch.",
                        self._phase("08"),
                    ),
                ),
            ),
            Step(
                "room",
                "The corrected edition is printed.",
                "The decision now carries its biggest risks and their fixes, in writing, for "
                f"{owner} to act on.",
                ("screen", "owner"),
                (
                    Sub(
                        "The corrected edition is set: a new headline, the old one struck through.",
                        self._phase("10"),
                    ),
                    Sub(
                        f"The room gives its closing confidence, {owner} makes the call, and "
                        "the edition prints.",
                        self._print,
                    ),
                ),
            ),
            Step(
                "owner",
                f"{owner} acts on it.",
                "The private debrief and the follow-ups turn what the room said into work "
                "someone owns.",
                ("owner",),
                (
                    Sub(
                        f"{owner} reads the private debrief: every risk the room raised, ranked.",
                        self._debrief,
                    ),
                    Sub(
                        f"{owner} sends each fix's owner a follow-up.",
                        self._follow_ups,
                    ),
                    Sub(
                        f"A month on, {owner} records how each fix is going.",
                        self._follow_up_edition,
                    ),
                ),
            ),
            Step(
                "owner",
                f"{owner} makes the call.",
                "Go, no-go or modify is decided with the evidence in hand, and edition day "
                "later checks which risks came true.",
                ("owner",),
                (
                    Sub(
                        f"{owner} makes the go/no-go call, with the evidence in hand.",
                        self._go_no_go,
                    ),
                    Sub(
                        f"On edition day, {owner} checks which risks came true and closes "
                        "the story.",
                        self._edition_day,
                    ),
                ),
            ),
        ]

    # The demo's state, for the window

    def start(self) -> None:
        self.demo.sign_in()
        DemoState.objects.all().delete()
        DemoState.objects.create()
        self._save()
        self.demo.say("")
        self.demo.say(f"Demo window: {self.demo.web}/demo/")
        self.demo.say(
            "  Space (or →) moves the story on, a part at a time. Restart plays it again."
        )
        self.demo.say("")

    @property
    def step_done(self) -> bool:
        return self.call == len(self.steps[self.at].subs)

    @property
    def finished(self) -> bool:
        return self.at == len(self.steps) - 1 and self.step_done

    def _who(self, actor: str) -> str:
        return {"owner": self.scenario.owner.name, "facilitator": "The facilitator"}.get(
            actor, "The room"
        )

    def _land(self) -> None:
        step = self.steps[self.at]
        self.log.append(
            {"kind": "step", "step": self.at + 1, "actor": step.actor, "text": step.what}
        )

    def _start_part(self) -> None:
        """Starts the next part, and logs it once: a retry after a refusal adds no line."""
        step = self.steps[self.at]
        sub = step.subs[self.call]
        line = {
            "kind": "part",
            "step": self.at + 1,
            "actor": sub.who or step.actor,
            "who": self._who(sub.who or step.actor),
            "text": sub.note,
        }
        if not self.log or self.log[-1] != line:
            self.log.append(line)
        self.running = True

    def _sessions(self) -> dict:
        phone = next(m for m in self.demo.cast if not m.person.owner)
        return {
            "console": session_key(self.demo.console.jar),
            "phone": session_key(phone.http.jar),
            "owner": session_key(self.owner.jar),
        }

    def _save(self) -> None:
        shown = self.steps[self.at]
        DemoState.objects.update(
            step=self.at + 1,
            of=len(self.steps),
            actor=shown.actor,
            what=shown.what,
            why=self.refused or shown.why,
            busy=self.running,
            finished=self.finished,
            shown=list(shown.shown),
            panels={name: self.panels[name] for name in shown.shown},
            log=self.log,
            progress=[
                {
                    "parts": len(step.subs),
                    "done": len(step.subs) if n < self.at else self.call if n == self.at else 0,
                }
                for n, step in enumerate(self.steps)
            ],
            sessions=self._sessions(),
        )

    def step(self) -> None:
        """One tick: take a restart or a press, or carry on with the running part."""
        state = DemoState.objects.get()
        if not self.running and state.restart_requested:
            self._restart()
            DemoState.objects.update(restart_requested=False, next_requested=False)
        elif not self.running and state.next_requested and not self.finished:
            self._press()
            # Busy in the same write that takes the press, so no second press slips in.
            DemoState.objects.update(next_requested=False, busy=self.running)
        if self.running:
            self._run(self.steps[self.at])
        self._save()

    def _press(self) -> None:
        """Plays the step's next part, or once all have played, lands on the next step (and
        plays it, if it has one part)."""
        if self.step_done:
            self.at += 1
            self.call = 0
            self._land()
            if not self.steps[self.at].plays_on_landing:
                return
        self._start_part()

    def _run(self, step: Step) -> None:
        self.refused = ""
        outcome = step.subs[self.call].run()
        if outcome == RUNNING:
            return
        self.running = False
        if outcome == DONE:
            self.call += 1
            return
        reason = outcome.rstrip(".")
        self.refused = f"Refused: {reason}. Press space to try again."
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
            # The written-up decision, on the now-completed story form.
            self.panels["owner"] = self._path("edit")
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
            # Where the facilitator's turn starts: the invite, before it's accepted.
            self.panels["console"] = self.invite_url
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
            owner=self._path(),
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
            self.panels["owner"] = self._path()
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
