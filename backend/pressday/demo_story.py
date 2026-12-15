"""The demo window's story: the owner's whole pre-mortem around one press day, played at /demo/.

Every actor is scripted and acts only through the API the browsers use: the owner with its own
account, the facilitator `demo`, and the cast on their phones. The story has ten steps. The window
lands on a step and says why it matters; "Play" runs the step's calls in order (on press day,
playing the room to the start of a phase or two), and "Next step" lands on the next one. The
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


# The least time a substep's note stays up, so the presenter can read it before the next.
NOTE_SECONDS = 3.0


@dataclass(frozen=True)
class Sub:
    """One part of a step: a note for the window, and the call that plays it."""

    note: str
    # DONE, RUNNING (call again on the next tick) or the error that stopped it; a refused call is
    # tried again by the next Play, not the whole step.
    run: Callable[[], str]


@dataclass(frozen=True)
class Step:
    actor: str  # owner, facilitator or room
    what: str
    why: str
    # The panels the window shows for this step, in order: one or two of console, screen,
    # phone and owner.
    shown: tuple[str, ...]
    # The step's parts, in order. A step of one part plays as soon as the window lands on it, so
    # it has no Play.
    subs: tuple[Sub, ...]

    @property
    def has_play(self) -> bool:
        return len(self.subs) > 1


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
    def __init__(
        self, demo: Demo, today: date | None = None, note_seconds: float = NOTE_SECONDS
    ) -> None:
        self.demo = demo
        self.note_seconds = note_seconds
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
        # The step the window shows, and how many steps have been played: the shown step has
        # been played once done passes it.
        self.at = 0
        self.done = 0
        # The next call of the running (or refused) step.
        self.call = 0
        # When the running part began, and once it's done, when its note may give way.
        self.began: float | None = None
        self.until: float | None = None
        self.running = False
        self.refused = ""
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
        self.demo.say("  Play, then Next step (→ or space presses either). Restart plays it again.")
        self.demo.say("")

    @property
    def played(self) -> bool:
        return self.done > self.at

    @property
    def finished(self) -> bool:
        return self.done >= len(self.steps)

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
            note=self._note(),
            # A refused step offers Play again, even a step of one part.
            has_play=shown.has_play or bool(self.refused),
            busy=self.running,
            played=self.played,
            finished=self.finished,
            shown=list(shown.shown),
            panels={name: self.panels[name] for name in shown.shown},
            sessions=self._sessions(),
        )

    def _note(self) -> str:
        """The part playing, or the last one once the step has played; nothing before Play."""
        step = self.steps[self.at]
        if self.played:
            return step.subs[-1].note
        if self.running or self.call or self.refused:
            return step.subs[self.call].note
        return ""

    def step(self) -> None:
        """One tick: take a restart, a Play or a Next step, or carry on with the running step."""
        state = DemoState.objects.get()
        if not self.running and state.restart_requested:
            self._restart()
            DemoState.objects.update(
                restart_requested=False, play_requested=False, next_requested=False
            )
        elif not self.running and state.play_requested and not self.played:
            self.running = True
            # Busy in the same write, so no second press is taken while this step starts.
            DemoState.objects.update(play_requested=False, busy=True)
        elif not self.running and state.next_requested:
            if self.played and not self.finished:
                self.at += 1
                # A step of one part plays as it lands.
                self.running = not self.steps[self.at].has_play
            # Busy in the same write, as for Play.
            DemoState.objects.update(next_requested=False, busy=self.running)
        if self.running:
            self._run(self.steps[self.at])
        self._save()

    def _run(self, step: Step) -> None:
        now = time.monotonic()
        if self.until is not None:
            # The part is done; its note stays up for the rest of its time.
            if now >= self.until:
                self._next_part(step)
            return
        if self.began is None:
            self.began = now
        self.refused = ""
        outcome = step.subs[self.call].run()
        if outcome == RUNNING:
            return
        if outcome != DONE:
            self.running = False
            self.began = None
            reason = outcome.rstrip(".")
            self.refused = f"Refused: {reason}. Press Play to try again."
            self.demo.say(f"Refused: {outcome}")
            return
        self.until = self.began + self.note_seconds
        if now >= self.until:
            self._next_part(step)

    def _next_part(self, step: Step) -> None:
        self.began = self.until = None
        self.call += 1
        if self.call == len(step.subs):
            self.running = False
            self.call = 0
            self.done += 1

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
