"""A demo of a whole press day from one machine: six scripted contributors (the cast), each its
own phone session over HTTP, and in fast-forward a scripted facilitator too.

Everything goes through the API the browsers use, so every rule the app enforces holds in a
demo. One loop runs the room: each step the facilitator acts (fast-forward only), then each cast
member reads its state and makes at most one write.
"""

from __future__ import annotations

import json
import random
import secrets
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from http.cookiejar import CookieJar
from typing import TextIO

from django.contrib.auth import get_user_model

WEB_URL = "http://localhost:5173"
API_URL = "http://127.0.0.1:8000"
FACILITATOR = "demo"
API_WAIT_SECONDS = 30
# An answer for a question the scenario doesn't expect.
FALLBACK_ANSWER = "I'd put it the same way: it's what I saw happen."
MAX_ON_ONE = 2


# The scenario


@dataclass(frozen=True)
class Person:
    name: str
    confidence: int
    # Each note by its key; the key is how the rest of the scenario names it.
    notes: dict[str, str]
    # The notes shared on the round, one per turn, in order.
    shares: tuple[str, ...] = ()
    # A note moved to the top of the list while writing, as the one to share first.
    first: str | None = None
    # A note of this person's, marked already said against another person's note.
    already_said: dict[str, str] = field(default_factory=dict)
    # Votes by note key: they go on whichever board item holds that piece.
    votes: dict[str, int] = field(default_factory=dict)
    # The quick revote, by note key: the item holding that piece.
    revote: str = ""
    answer: str = FALLBACK_ANSWER
    # Percent, as the slider takes it.
    closing_confidence: int = 50
    # 1 (held a lot back) to 5 (said it all).
    said_everything: int = 4
    owner: bool = False


@dataclass(frozen=True)
class Correction:
    # The fix or, for an accepted risk, the reason to accept it.
    fix: str
    owner: str
    sign: str
    accepted: bool = False


@dataclass(frozen=True)
class OwnerStory:
    """The owner's side of the demo window's story, before and after press day. Statuses go by
    rank: the fixes are the top items that aren't accepted risks, the signs every printed item."""

    account_name: str
    email: str
    # The story's name, which press day takes as the decision's: at most 40 characters.
    story_name: str
    # Each room member by cast name: the team and how they relate to the owner.
    room: dict[str, tuple[str, str]]
    skeptic: str
    outsider_reason: str
    facilitator_name: str
    # The facilitator's practice run: done or skipped.
    practice: str
    start: str
    minutes: int
    follow_up: tuple[str, ...]
    gonogo_signs: tuple[str, ...]
    gonogo_fixes: tuple[str, ...]
    gonogo_call: str
    gonogo_note: str
    edition_day_signs: tuple[str, ...]
    unpredicted: tuple[str, ...]
    summary: str


@dataclass(frozen=True)
class Scenario:
    decision_name: str
    edition_date: str
    story: str
    success: str
    cast: tuple[Person, ...]
    owners_call: str
    # Fast-forward's board: the groups it builds, each titled by its first piece's key.
    groups: tuple[tuple[str, ...], ...]
    titles: dict[str, str]
    # Fast-forward's one question: the piece it's asked about, and the question.
    question: tuple[str, str]
    # The correction for each top item, the lead first.
    corrections: tuple[Correction, ...]
    # The sign to watch for the first item on the watch list.
    watch_sign: str
    owner_story: OwnerStory

    def text(self, key: str) -> str:
        return next(p.notes[key] for p in self.cast if key in p.notes)

    @property
    def owner(self) -> Person:
        return next(p for p in self.cast if p.owner)


SCENARIO = Scenario(
    decision_name="Move checkout to the new payments provider",
    edition_date="2027-03-01",
    story=(
        "In March we move every checkout from our old payments provider to a new one. It is "
        "cheaper per transaction, supports the wallets customers keep asking for, and the old "
        "contract ends in April. Six weeks after the switch, the move has failed."
    ),
    success=(
        "Every checkout runs on the new provider by the end of March, with no more failed "
        "payments than today."
    ),
    cast=(
        Person(
            "Ana",
            confidence=60,
            notes={
                "a1": "We switched during the spring sales peak, so every glitch hit at the "
                "worst time.",
                "a2": "Nobody owned the refund flow, so refunds failed silently for two weeks.",
            },
            shares=("a1", "a2"),
            votes={"a1": 2, "b1": 1},
            revote="a2",
            closing_confidence=75,
        ),
        Person(
            "Ben",
            confidence=35,
            notes={
                "b1": "The provider's sandbox didn't match production, so our tests passed and "
                "launch broke.",
                "b2": "We never rehearsed a rollback, so when payments failed we had no way back.",
                "b3": "Support wasn't trained on the new error codes.",
            },
            shares=("b1", "b2"),
            votes={"b1": 2, "a2": 1},
            revote="a2",
            closing_confidence=50,
        ),
        Person(
            "Chloe",
            confidence=55,
            notes={
                "c1": "Refunds broke because no one owned them end to end.",
                "c2": "Fraud rules from the old provider weren't carried over, so chargebacks "
                "spiked.",
            },
            shares=("c2",),
            already_said={"c1": "a2"},
            votes={"a2": 2, "a1": 1},
            revote="a2",
            closing_confidence=70,
        ),
        Person(
            "Dev",
            confidence=30,
            notes={
                "d1": "We had no rollback plan.",
                "d2": "We cut the parallel run to hit the date, so we never compared the two "
                "providers on real orders.",
            },
            shares=("d2",),
            first="d2",
            already_said={"d1": "b2"},
            votes={"a1": 2, "b1": 1},
            revote="e1",
            closing_confidence=45,
            said_everything=2,
        ),
        Person(
            "Ezra",
            confidence=70,
            notes={
                "e1": "Finance found out about the fee change after launch, and margins dropped.",
                "e2": "We only tested in the sandbox; production behaved differently.",
            },
            shares=("e1",),
            already_said={"e2": "b1"},
            votes={"e1": 2, "a1": 1},
            revote="e1",
            answer="The per-transaction fee went up for international cards.",
            closing_confidence=80,
        ),
        Person(
            "Morgan",
            confidence=75,
            notes={
                "m1": "I held the date because of the contract renewal, and nobody felt they "
                "could push back.",
                "m2": "We measured success on launch day, not by failed payments in the first "
                "month.",
            },
            shares=("m1", "m2"),
            votes={"b1": 1, "e1": 1, "c2": 1},
            revote="a2",
            closing_confidence=40,
            owner=True,
        ),
    ),
    owners_call="modify",
    groups=(("a1", "m1", "d2"), ("b1", "b2")),
    titles={"a1": "We rushed to hit the date", "b1": "No real-world test and no way back"},
    question=("e1", "Which fee change do you mean?"),
    corrections=(
        Correction(
            fix="Move the switch past the sales peak, and agree the date with the team in writing.",
            owner="Morgan",
            sign="The date is set without a written go or no-go from the team.",
        ),
        Correction(
            fix="Run both providers side by side on live orders for two weeks, with a "
            "rehearsed rollback.",
            owner="Ben",
            sign="The side-by-side run is cut short or the rollback isn't rehearsed.",
        ),
        Correction(
            fix="Refunds are rare in the first month, and handling each by hand costs less than "
            "delaying the switch to build the flow.",
            owner="Chloe",
            sign="A refund older than three days with no status.",
            accepted=True,
        ),
    ),
    watch_sign="A fee change reaches the invoices before finance has seen it.",
    owner_story=OwnerStory(
        account_name="Morgan Reyes",
        email="morgan.reyes@example.com",
        story_name="Checkout on the new payments provider",
        room={
            "Ana": ("Checkout", "reports"),
            "Ben": ("Payments Eng", "peer"),
            "Chloe": ("Support", "other"),
            "Dev": ("Payments Eng", "reports"),
            "Ezra": ("Finance", "peer"),
        },
        skeptic="Ben",
        outsider_reason="Everyone in the room works on checkout day to day",
        facilitator_name="Demo Facilitator",
        practice="done",
        start="10:00",
        minutes=90,
        follow_up=("under_way", "done"),
        gonogo_signs=("no", "partly"),
        gonogo_fixes=("done", "done"),
        gonogo_call="modify",
        gonogo_note="The switch moves to after the sales peak, with a two-week side-by-side run.",
        edition_day_signs=("no", "no"),
        unpredicted=("Two wallets launched late, after the provider's own review.",),
        summary="The move held: no peak-season glitches, and refunds were handled by hand.",
    ),
)


# HTTP, the way a browser does it: a session cookie and a CSRF token


class Http:
    def __init__(self, base: str) -> None:
        self.base = base.rstrip("/")
        self.jar = CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def _csrf(self) -> str | None:
        # Read afresh each time: signing in rotates the token.
        return next((c.value for c in self.jar if c.name == "csrftoken"), None)

    def request(self, method: str, path: str, body: object = None) -> tuple[int, dict]:
        """The status and the reply; status 0 when the API didn't answer (it restarts when a
        backend file is saved)."""
        headers = {"Content-Type": "application/json"}
        token = self._csrf()
        if token:
            headers["X-CSRFToken"] = token
        request = urllib.request.Request(  # noqa: S310 (the base URL is http(s), set by the demo)
            self.base + path,
            method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers=headers,
        )
        try:
            with self.opener.open(request, timeout=10) as response:
                return response.status, json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as error:
            try:
                return error.code, json.loads(error.read() or b"{}")
            except ValueError:
                return error.code, {"error": f"{method} {path} returned {error.code}"}
        except OSError as error:
            return 0, {"error": f"the API didn't answer ({error})"}

    def get(self, path: str) -> tuple[int, dict]:
        return self.request("GET", path)

    def post(self, path: str, body: object = None) -> tuple[int, dict]:
        return self.request("POST", path, body)


def wait_for_api(base: str, seconds: float = API_WAIT_SECONDS) -> None:
    deadline = time.monotonic() + seconds
    while Http(base).get("/api/csrf/")[0] == 0:
        if time.monotonic() >= deadline:
            raise RuntimeError(f"the API didn't answer at {base}")
        time.sleep(0.5)


def ensure_facilitator(password: str | None) -> str:
    """The demo facilitator in this database, with `password`, or a random one; returns it."""
    password = password or secrets.token_urlsafe(9)
    user, _ = get_user_model().objects.get_or_create(username=FACILITATOR)
    user.set_password(password)
    user.save()
    return password


# The ballot: valid for whatever board the cast sees


def ballot(wanted: dict[int, int], board: list[int], due: int) -> dict[str, int]:
    """Votes by item id: `wanted` first, at most MAX_ON_ONE on an item, then what's left on the
    first other items on the board, adding up to `due`."""
    votes: dict[int, int] = {}
    left = due
    for item, count in wanted.items():
        put = min(count, MAX_ON_ONE - votes.get(item, 0), left)
        if put > 0:
            votes[item] = votes.get(item, 0) + put
            left -= put
    for item in board:
        if left == 0:
            break
        put = min(MAX_ON_ONE - votes.get(item, 0), left)
        if put > 0:
            votes[item] = votes.get(item, 0) + put
            left -= put
    return {str(item): count for item, count in votes.items()}


def item_holding(board: list[dict], text: str) -> dict | None:
    return next((i for i in board if any(p["text"] == text for p in i["pieces"])), None)


# The room


class Member:
    """One cast member: one phone."""

    def __init__(
        self, demo: Demo, person: Person, http: Http | None = None, email: str | None = None
    ) -> None:
        self.demo = demo
        self.person = person
        # In the demo window's story the owner joins from its own account's session.
        self.http = http or Http(demo.api)
        self._email = email
        self.gone = False
        self.rejoin_code = ""
        self.ready_at = 0.0
        # Whether the note to share first is at the top of this phone's list.
        self.ordered = person.first is None

    @property
    def name(self) -> str:
        return self.person.name

    @property
    def email(self) -> str:
        return self._email or f"{self.name.lower()}@example.com"

    def join(self, code: str) -> None:
        self.http.get("/api/csrf/")
        body = {"code": code, "name": self.name, "email": self.email}
        status, state = self.http.post("/api/join/", body)
        if status != 201:
            raise RuntimeError(f"{self.name} couldn't join: {state.get('error')}")
        self.rejoin_code = state["rejoin_code"]
        self.ready_at = self.demo.now() + self.demo.pause()

    def _write(self, method: str, path: str, body: object, done: str) -> None:
        status, reply = self.http.request(method, path, body)
        if status == 0 or status >= 400:
            self.demo.say(f"{self.name}: {reply.get('error', status)}")
        else:
            self.demo.say(f"{self.name} {done}")
        self.ready_at = self.demo.now() + self.demo.pause()

    def step(self) -> None:
        if self.gone or self.demo.now() < self.ready_at:
            return
        state = self.demo.read(self.http, "/api/phone/", self.name)
        if state is None:
            return
        if state.get("moved"):
            self.gone = True
            self.demo.say(f"{self.name}'s seat was taken from a browser")
            return
        if state.get("removed"):
            self.gone = True
            self.demo.say(f"{self.name} was removed")
            return
        act = {
            "02": self._before_we_start,
            "04": self._off_the_record,
            "05": self._on_the_record,
            "06b": self._putting_it_together,
            "07": self._choosing_the_lead,
            "10": self._corrected_edition,
        }.get(state["phase"]["code"])
        if act:
            act(state)

    def _before_we_start(self, state: dict) -> None:
        if not state["confidence_sealed"]:
            body = {"confidence": self.person.confidence}
            self._write("POST", "/api/phone/confidence/", body, "sealed a confidence")

    def _off_the_record(self, state: dict) -> None:
        if not state["seconds_left"]:
            return
        written = {n["text"] for n in state["notes"]}
        todo = [t for t in self.person.notes.values() if t not in written]
        if not todo:
            self._put_first(state)
            return
        if self.demo.pace:
            # All but the last spread over the time before the prompt; the last waits for it.
            prompt_at = state["prompt_at_seconds_left"]
            if len(todo) == 1:
                if state["seconds_left"] > prompt_at:
                    return
            else:
                elapsed = prompt_at * 2 - state["seconds_left"]
                if elapsed < len(written) * prompt_at / (len(self.person.notes) - 1):
                    return
        self._write("POST", "/api/phone/notes/", {"text": todo[0]}, "wrote a note")

    def _put_first(self, state: dict) -> None:
        if self.ordered:
            return
        note = self._note_id(state, self.person.first)
        if note is not None and state["notes"][0]["id"] == note["id"]:
            self.ordered = True
        elif note is not None:
            path = f"/api/phone/notes/{note['id']}/position/"
            self._write("POST", path, {"position": 1}, "moved a note to the top")

    def _note_id(self, state: dict, key: str) -> dict | None:
        text = self.person.notes[key]
        return next((n for n in state["notes"] if n["text"] == text), None)

    def _on_the_record(self, state: dict) -> None:
        round_ = state["round"]
        speaker = round_["speaker"]
        if speaker and speaker["id"] == state["id"]:
            if round_["chosen"]:
                return
            for key in self.person.shares:
                note = self._note_id(state, key)
                if note and not note["shared"] and not note["already_said"]:
                    body = {"turn": round_["turn"], "note": note["id"]}
                    self._write("POST", "/api/phone/turn/", body, "shared a note")
                    return
            self._write(
                "POST", "/api/phone/turn/", {"turn": round_["turn"], "pass": True}, "passed"
            )
            return
        for mine, theirs in self.person.already_said.items():
            note = self._note_id(state, mine)
            if not note or note["shared"] or note["already_said"]:
                continue
            text = self.demo.scenario.text(theirs)
            piece = next((p for p in round_["pieces"] if p["text"] == text), None)
            if piece:
                path = f"/api/phone/notes/{note['id']}/already-said/"
                self._write("POST", path, {"piece": piece["id"]}, "marked a note already said")
                return

    def _putting_it_together(self, state: dict) -> None:
        question = state["question"]
        if not question:
            return
        mine = question["piece"] in self.person.notes.values()
        answer = self.person.answer if mine else FALLBACK_ANSWER
        path = f"/api/phone/questions/{question['id']}/answer/"
        self._write("POST", path, {"text": answer}, "answered a question")

    def _choosing_the_lead(self, state: dict) -> None:
        vote = state["vote"]
        revote = vote["revote"]
        if revote is not None and revote["mine"] is None:
            self._revote(revote)
            return
        if vote["mine"] is not None or vote["revealed"]:
            return
        screen = self.demo.screen(self.name)
        if screen is None:
            return
        board = screen["board"]["items"]
        wanted: dict[int, int] = {}
        for key, count in self.person.votes.items():
            item = item_holding(board, self.demo.scenario.text(key))
            if item:
                wanted[item["id"]] = wanted.get(item["id"], 0) + count
        votes = ballot(wanted, [i["id"] for i in board], vote["due"])
        self._write("POST", "/api/phone/votes/", {"votes": votes}, "voted")

    def _revote(self, revote: dict) -> None:
        screen = self.demo.screen(self.name)
        if screen is None:
            return
        pair = [i["id"] for i in revote["items"]]
        item = item_holding(screen["board"]["items"], self.demo.scenario.text(self.person.revote))
        # The person's choice when it is one of the two, else the first.
        choice = item["id"] if item and item["id"] in pair else pair[0]
        self._write("POST", "/api/phone/revote/", {"item": choice}, "revoted")

    def _corrected_edition(self, state: dict) -> None:
        closing = state["closing"]
        if closing["printed"]:
            return
        if not closing["said_sealed"]:
            body: dict = {"said_everything": self.person.said_everything}
            if closing["ask_confidence"] and not closing["confidence_sealed"]:
                body["confidence"] = self.person.closing_confidence
            self._write("POST", "/api/phone/closing/", body, "sealed the closing answers")
        elif closing["call_made"] is False:
            body = {"call": self.demo.scenario.owners_call}
            self._write("POST", "/api/phone/owners-call/", body, "made the owner's call")


class Facilitator:
    """Fast-forward's facilitator: plays the console up to the start of `to`."""

    def __init__(self, demo: Demo, http: Http, to: str) -> None:
        self.demo = demo
        self.http = http
        self.to = to
        self.done = False

    def _write(self, method: str, path: str, body: object = None) -> None:
        status, reply = self.http.request(method, self.demo.base_path + path, body)
        if status == 0 or status >= 400:
            self.demo.say(f"Facilitator: {reply.get('error', status)}")

    def _advance(self, state: dict) -> None:
        self._write("POST", "/advance/", {"phase": state["phase"]["code"]})

    def step(self) -> None:
        if self.done:
            return
        state = self.demo.read(self.http, self.demo.base_path + "/", "Facilitator")
        if state is None:
            return
        phase = state["phase"]["code"]
        if phase == self.to:
            self.done = True
            self.demo.say(f"Over to you at {phase}, {state['phase']['name']}")
            return
        act = {
            "02": self._before_we_start,
            "03": self._advance,
            "04": self._off_the_record,
            "05": self._on_the_record,
            "06b": self._putting_it_together,
            "07": self._choosing_the_lead,
            "08": self._correction,
        }[phase]
        act(state)

    def _contributor_id(self, state: dict, name: str) -> int:
        return next(c["id"] for c in state["contributors"] if c["name"] == name)

    def _before_we_start(self, state: dict) -> None:
        everyone = len(self.demo.scenario.cast)
        if state["here"] < everyone or state["confidence_sealed"] < everyone:
            return
        if not any(c["owner"] for c in state["contributors"]):
            owner = self._contributor_id(state, self.demo.scenario.owner.name)
            self._write("POST", "/owner/", {"contributor": owner})
            return
        self._advance(state)

    def _off_the_record(self, state: dict) -> None:
        written = {c["name"]: c["notes"] for c in state["contributors"]}
        if any(written.get(p.name, 0) < len(p.notes) for p in self.demo.scenario.cast):
            return
        if not all(m.ordered or m.gone for m in self.demo.cast):
            return
        # Everyone has written: writing may end as soon as the prompt is out.
        until_prompt = state["seconds_left"] - state["prompt_at_seconds_left"]
        if until_prompt > 0:
            self.demo.wait(until_prompt)
            return
        self._advance(state)

    def _marks_waiting(self, round_: dict) -> bool:
        """A cast member still has a note to mark already said against a piece on the record."""
        speaker = (round_["speaker"] or {}).get("name")
        scenario = self.demo.scenario
        for person in scenario.cast:
            for mine, theirs in person.already_said.items():
                piece = next(
                    (p for p in round_["pieces"] if p["text"] == scenario.text(theirs)), None
                )
                if piece is None or person.name == speaker:
                    continue
                said = {"name": person.name, "text": person.notes[mine]}
                if said not in piece["also_said"]:
                    return True
        return False

    def _on_the_record(self, state: dict) -> None:
        round_ = state["round"]
        if self._marks_waiting(round_):
            return
        if round_["over"]:
            self._advance(state)
        elif round_["chosen"]:
            self._write("POST", "/turn/next/", {"turn": round_["turn"]})

    def _putting_it_together(self, state: dict) -> None:
        scenario = self.demo.scenario
        board = state["board"]
        version = board["version"]
        for group in scenario.groups:
            texts = {scenario.text(key) for key in group}
            held = [
                (i["id"], p["id"])
                for i in board["items"]
                for p in i["pieces"]
                if p["text"] in texts
            ]
            if len({item for item, _ in held}) < 2:
                continue
            body = {
                "version": version,
                "pieces": [piece for _, piece in held],
                "title": scenario.titles[group[0]],
            }
            self._write("POST", "/board/group/", body)
            return
        key, question = scenario.question
        item = item_holding(board["items"], scenario.text(key))
        piece = next(p for p in item["pieces"] if p["text"] == scenario.text(key))
        if not piece["questions"]:
            self._write("POST", "/board/questions/", {"piece": piece["id"], "question": question})
            return
        if piece["questions"][0]["answer"] is None:
            return
        self._advance(state)

    def _choosing_the_lead(self, state: dict) -> None:
        vote = state["vote"]
        if not vote["revealed"]:
            if vote["in"] == vote["of"]:
                self._write("POST", "/reveal/")
            return
        if vote["top"] is not None:
            self._advance(state)
            return
        revote = vote["revote"]
        if revote is None and vote["tie"]["revote"]:
            self._write("POST", "/revote/")
        elif revote is not None and not revote["shown"]:
            if revote["in"] == revote["of"]:
                self._write("POST", "/revote/show/")
        else:
            raise RuntimeError("the scenario's revote tied; fast-forward can't break a tie")

    def _correction(self, state: dict) -> None:
        items = state["correction"]["items"]
        for item, correction in zip(items, self.demo.scenario.corrections, strict=False):
            path = f"/correction/{item['id']}/"
            if item["accepted"] != correction.accepted:
                self._write("PATCH", path, {"accepted": correction.accepted})
                return
            if "fix" in item["missing"]:
                self._write("PATCH", path, {"fix": correction.fix})
                return
            if "owner" in item["missing"]:
                owner = self._contributor_id(state, correction.owner)
                self._write("PATCH", path, {"owner_id": owner})
                return
            if "sign" in item["missing"]:
                self._write("PATCH", path, {"sign": correction.sign})
                return
        watch = state["correction"]["watch"]
        if watch and not watch[0]["sign"]:
            sign = {"sign": self.demo.scenario.watch_sign}
            self._write("PATCH", f"/correction/{watch[0]['id']}/", sign)
            return
        self._advance(state)


class Demo:
    def __init__(
        self,
        *,
        api: str = API_URL,
        web: str = WEB_URL,
        password: str,
        to: str | None = None,
        pace: float = 1.0,
        wait: Callable[[float], None] = time.sleep,
        now: Callable[[], float] = time.monotonic,
        out: TextIO,
        scenario: Scenario = SCENARIO,
    ) -> None:
        self.api = api
        self.web = web
        self.password = password
        self.to = to
        self.pace = pace
        self.wait = wait
        self.now = now
        self.out = out
        self.scenario = scenario
        self.console = Http(api)
        self.cast = [Member(self, person) for person in scenario.cast]
        self.facilitator: Facilitator | None = None
        self.press_day: dict = {}
        # The press day recognises the owner by its account email, so nobody marks it.
        self.owner_joins_by_email = False

    @property
    def base_path(self) -> str:
        return f"/api/press-days/{self.press_day['id']}"

    def say(self, line: str) -> None:
        self.out.write(line + "\n")
        self.out.flush()

    def read(self, http: Http, path: str, who: str) -> dict | None:
        """A state, or None, with a line saying why, when the API is down or refuses; the next
        step reads again."""
        status, state = http.get(path)
        if status == 0 or status >= 400:
            self.say(f"{who}: {state.get('error', status)}; trying again")
            return None
        return state

    def pause(self) -> float:
        return random.uniform(1, 3) * self.pace  # noqa: S311 (pacing, not security)

    def screen(self, who: str) -> dict | None:
        token = self.press_day["screen_url"].removeprefix("/screen/").strip("/")
        return self.read(Http(self.api), f"/api/screen/{token}/", who)

    def sign_in(self) -> None:
        self.console.get("/api/csrf/")
        status, reply = self.console.post(
            "/api/auth/sign-in/", {"username": FACILITATOR, "password": self.password}
        )
        if status != 200:
            raise RuntimeError(f"couldn't sign in as {FACILITATOR}: {reply.get('error')}")

    def start(self) -> None:
        """Sign in, create the press day, seat the cast and print where everything is."""
        self.sign_in()
        scenario = self.scenario
        status, press_day = self.console.post(
            "/api/press-days/",
            {
                "decision_name": scenario.decision_name,
                "edition_date": scenario.edition_date,
                "story": scenario.story,
                "success": scenario.success,
            },
        )
        if status != 201:
            raise RuntimeError(f"couldn't create the press day: {press_day.get('error')}")
        self.seat(press_day)

    def seat(self, press_day: dict) -> None:
        """Join the cast to `press_day` (its id, join code and screen URL) and print where
        everything is."""
        self.press_day = press_day
        code = press_day["join_code"]
        for member in self.cast:
            member.join(code)
        if self.to is not None:
            self.facilitator = Facilitator(self, self.console, self.to)
        self._print_ready(code)

    def _print_ready(self, code: str) -> None:
        width = max(len(m.email) for m in self.cast)
        lines = [
            "",
            "Demo ready",
            f"  Sign in:  {FACILITATOR} / {self.password}",
            f"  Console:  {self.web}/press-days/{self.press_day['id']}/",
            f"  Screen:   {self.web}{self.press_day['screen_url']}",
            f"  Join:     {self.web}/join/?code={code}  (code {code})",
            "",
            "  The cast (take a seat: join with the name, email and rejoin code, one private window"
            " each)",
        ]
        for member in self.cast:
            role = "owner" if member.person.owner else ""
            seat = f"{member.name:<6}  {member.email:<{width}}  {member.rejoin_code}  {role}"
            lines.append(f"    {seat}".rstrip())
        owner = self.scenario.owner.name
        if self.owner_joins_by_email:
            lines.append(
                f"  {owner} joined with their account email, so is the owner. Run the room."
            )
        elif self.to is None:
            lines.append(f"  Mark {owner} as the owner, then run the room.")
        else:
            lines.append(f"  Fast-forwarding to {self.to}…")
        lines.append("")
        for line in lines:
            self.say(line)

    def step(self) -> None:
        if self.facilitator:
            self.facilitator.step()
        for member in self.cast:
            member.step()

    def run(self, stop: Callable[[], bool] = lambda: False, poll: float = 1.0) -> None:
        while not stop():
            self.step()
            if poll:
                time.sleep(poll)
