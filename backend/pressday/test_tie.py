"""Choosing the lead (07): settling a tie by carrying a pair at third place or by a quick
revote between the two."""

import json

import pytest
from django.test import Client

from .conftest import email_for, join, let_in, post, printed, refusals
from .models import Contributor, RevoteVote, Seat, Session
from .test_round import base, person
from .test_vote import Tally, Voting
from .views import actions

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


class Revoting(Tally):
    """A Tally whose room can revote: each revoter is in the room with no phone, and casts by
    writing the row, as only the counts matter here."""

    def __init__(self, console: Client, press_day: dict, totals: list[int]) -> None:
        super().__init__(console, press_day, totals)
        self.session = Session.objects.get(press_day_id=press_day["id"])
        self.voter = Contributor.objects.get(name="Voter")

    def revoter(self, name: str) -> Contributor:
        """Someone in the room, joined after the votes were cast."""
        someone = Contributor.objects.create(
            press_day_id=self.press_day["id"], name=name, email=email_for(name), joined_phase="02"
        )
        Seat.objects.create(contributor=someone, session=self.session, rejoin_code="VOTE45")
        return someone

    def revotes(self, *names: str) -> None:
        """Each revoter yet to revote votes in turn for the item named, the Voter first."""
        people = Contributor.objects.filter(seat__revote__isnull=True).order_by("id")
        for someone, name in zip(people, names, strict=False):
            RevoteVote.objects.create(seat=someone.seat, item_id=self.ids[name])

    def state(self) -> dict:
        return self.console.get(f"{base(self.press_day)}/").json()["vote"]

    def screen(self) -> dict:
        return Client().get(f"/api{self.press_day['screen_url']}").json()["vote"]

    def call(self, action: str):
        return post(self.console, f"{base(self.press_day)}/{action}/")

    def tie(self) -> dict | None:
        tie = self.state()["tie"]
        return tie and tie | {"items": "".join(self.names(tie["items"]))}


@pytest.fixture
def revoting(console, press_day):
    return lambda totals: Revoting(console, press_day, totals)


def tie(place: str, items: str, votes: int, carry: bool, revote: bool) -> dict:
    return {"place": place, "items": items, "votes": votes, "carry": carry, "revote": revote}


# Which tie, and what it offers


@pytest.mark.parametrize(
    ("totals", "expected"),
    [
        ([5, 3, 1], None),
        ([5, 3, 2, 2], tie("third", "cd", 2, True, True)),
        ([5, 5, 3], tie("lead", "ab", 5, False, True)),
        ([2, 2], tie("lead", "ab", 2, False, True)),
        ([5, 5, 5, 1], tie("lead", "abc", 5, False, False)),
        ([5, 3, 3, 3], tie("third", "bcd", 3, False, False)),
        ([5, 4, 2, 2, 2], tie("third", "cde", 2, False, False)),
        ([5, 5, 3, 3], tie("lead", "ab", 5, False, True)),
    ],
)
def test_the_tie_is_the_first_tied_place_with_what_it_offers(revoting, totals, expected):
    room = revoting(totals)
    room.reveal()
    assert room.tie() == expected


def test_before_the_reveal_no_surface_learns_of_a_tie(revoting):
    room = revoting([5, 3, 2, 2])
    phone = Client()
    join(phone, room.press_day["join_code"], "Dee")
    let_in(room.console, room.press_day, "Dee")
    for vote in [room.state(), room.screen(), phone.get("/api/phone/").json()["vote"]]:
        assert (vote["tie"], vote["revote"]) == (None, None)


def test_once_the_top_items_are_settled_there_is_no_tie(revoting):
    room = revoting([5, 3, 2, 2])
    room.reveal()
    assert room.tie_break(room.top("abc")).status_code == 200
    assert room.tie() is None


def test_after_a_won_lead_revote_the_third_place_tie_follows(revoting):
    room = revoting([5, 5, 3, 3])
    room.reveal()
    room.call("revote")
    room.revotes("b")
    assert room.call("revote/show").status_code == 200
    assert room.tie() == tie("third", "cd", 3, True, False)
    vote = room.state()
    assert room.places(vote) == ["b", "a", "cd"]
    assert [r["title"] for r in vote["results"]][:2] == ["b", "a"]
    assert vote["top"] is None
    response = room.call("carry")
    assert room.names(response.json()["vote"]["top"]) == list("bacd")


# Carry both


def test_carrying_a_pair_at_third_gives_four_top_items_in_board_order(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    response = room.call("carry")
    assert response.status_code == 200
    assert room.names(response.json()["vote"]["top"]) == list("abcd")
    assert response.json()["vote"]["tie"] is None
    assert refusals(room.console, room.press_day) == []


@pytest.mark.parametrize("totals", [[5, 5, 3], [5, 3, 3, 3], [5, 5, 3, 3]])
def test_carrying_is_refused_unless_a_pair_at_third_is_offered(revoting, totals):
    room = revoting(totals)
    room.reveal()
    response = room.call("carry")
    assert response.status_code == 409
    assert response.json()["error"] == "Only a pair tied at third place can be carried."
    assert Session.objects.get().top_items is None


def test_carrying_is_refused_with_no_tie_and_outside_07(revoting):
    room = revoting([5, 4, 2, 2])
    assert room.call("carry").json()["error"] == "There is no tie to break."
    room.reveal()
    Session.objects.update(phase="08")
    response = room.call("carry")
    assert response.status_code == 409
    assert response.json()["error"] == "Ties are broken only while choosing the lead."


def test_of_a_carry_and_a_tie_break_the_first_wins(revoting, monkeypatch):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    real = actions._places

    def the_chooser_lands_first(press_day):
        Session.objects.update(top_items=room.top("abd"))
        return real(press_day)

    monkeypatch.setattr(actions, "_places", the_chooser_lands_first)
    response = room.call("carry")
    assert response.status_code == 409
    assert response.json()["error"] == "There is no tie to break."
    assert Session.objects.get().top_items == room.top("abd")


def test_carrying_or_choosing_waits_while_a_revote_runs(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    room.call("revote")
    assert room.call("carry").json()["error"] == "Wait for the revote."
    assert room.tie_break(room.top("abc")).json()["error"] == "Wait for the revote."
    assert Session.objects.get().top_items is None


def test_a_carry_cannot_land_once_a_revote_is_called(revoting, monkeypatch):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    real = actions._places

    def the_revote_lands_first(press_day):
        Session.objects.update(revote_items=room.top("cd"))
        return real(press_day)

    monkeypatch.setattr(actions, "_places", the_revote_lands_first)
    assert room.call("carry").status_code == 409
    assert Session.objects.get().top_items is None


# Quick revote, opened and shown


def test_a_revote_opens_between_the_pair_once(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    response = room.call("revote")
    assert response.status_code == 200
    assert response.json()["vote"]["revote"] == {
        "items": room.top("cd"),
        "in": 0,
        "of": 1,
        "shown": False,
        "counts": None,
    }
    again = room.call("revote")
    assert again.status_code == 409
    assert again.json()["error"] == "The revote has already been called."
    assert room.tie()["revote"] is False


@pytest.mark.parametrize(
    ("totals", "error"),
    [
        ([5, 3, 1], "There is no tie to break."),
        ([5, 3, 3, 3], "A revote is only between two tied items."),
    ],
)
def test_a_revote_is_refused_unless_offered(revoting, totals, error):
    room = revoting(totals)
    room.reveal()
    response = room.call("revote")
    assert response.status_code == 409
    assert response.json()["error"] == error
    assert Session.objects.get().revote_items is None


def test_a_revote_checks_the_tie_again_under_the_lock(revoting, monkeypatch):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    real = actions._locked

    def settled_meanwhile(press_day, **kwargs):
        Session.objects.update(top_items=room.top("abc"))
        return real(press_day, **kwargs)

    monkeypatch.setattr(actions, "_locked", settled_meanwhile)
    response = room.call("revote")
    assert response.json()["error"] == "There is no tie to break."
    assert Session.objects.get().revote_items is None


def test_a_revote_is_shown_only_once_everyone_in_the_room_has_revoted(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    room.revoter("Dee")
    room.call("revote")
    room.revotes("d")
    refused = room.call("revote/show")
    assert refused.status_code == 409
    assert refused.json()["error"] == "Not everyone has revoted."
    room.revotes("c")
    vote = room.call("revote/show").json()["vote"]
    assert vote["revote"]["counts"] == {str(room.ids["c"]): 1, str(room.ids["d"]): 1}
    assert room.call("revote/show").json()["error"] == "There is no revote to show."


def test_a_won_revote_settles_the_top_items_winner_first(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    room.revoter("Dee")
    room.revoter("Eve")
    room.call("revote")
    room.revotes("d", "c", "d")
    vote = room.call("revote/show").json()["vote"]
    assert room.names(vote["top"]) == list("abd")
    assert vote["tie"] is None
    assert vote["revote"]["shown"] is True
    assert refusals(room.console, room.press_day) == []


def test_a_won_lead_revote_settles_the_lead(revoting):
    room = revoting([5, 5, 3])
    room.reveal()
    room.call("revote")
    room.revotes("b")
    assert room.names(room.call("revote/show").json()["vote"]["top"]) == list("bac")


def test_an_even_revote_leaves_the_tie_without_another_revote(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    room.revoter("Dee")
    room.call("revote")
    room.revotes("c", "d")
    vote = room.call("revote/show").json()["vote"]
    assert vote["top"] is None
    assert room.tie() == tie("third", "cd", 2, True, False)
    assert refusals(room.console, room.press_day) == ["Break the tie first"]
    assert room.names(room.call("carry").json()["vote"]["top"]) == list("abcd")


def test_someone_removed_while_owing_a_revote_no_longer_owes_one(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    dee = room.revoter("Dee")
    room.call("revote")
    room.revotes("c")
    assert room.state()["revote"]["of"] == 2
    post(room.console, f"{base(room.press_day)}/contributors/{dee.id}/remove/")
    assert (room.state()["revote"]["in"], room.state()["revote"]["of"]) == (1, 1)
    assert room.call("revote/show").status_code == 200


def test_a_cast_revote_stays_counted_after_its_voter_is_removed(revoting):
    room = revoting([5, 4, 2, 2])
    room.reveal()
    room.revoter("Dee")
    room.call("revote")
    room.revotes("d", "d")
    post(room.console, f"{base(room.press_day)}/contributors/{room.voter.id}/remove/")
    assert room.names(room.call("revote/show").json()["vote"]["top"]) == list("abd")


# Quick revote, cast from a phone


@pytest.fixture
def lead_pair(console, press_day, clock) -> Voting:
    """B1 4, A1 4, A2 1: a pair tied for the lead, revealed."""
    voting = Voting(console, press_day, clock)
    voting.vote(voting.ana, B1=2, A1=1)
    voting.vote(voting.ben, A1=2, B1=1)
    voting.vote(voting.cy, B1=1, A1=1, A2=1)
    voting.reveal()
    return voting


def revote_cast(phone: Client, item: object):
    return post(phone, "/api/phone/revote/", {"item": item})


def open_revote(voting: Voting):
    return post(voting.console, f"{base(voting.press_day)}/revote/")


def test_a_phone_revotes_once_and_sees_only_its_own_choice(lead_pair):
    open_revote(lead_pair)
    b1, a1 = lead_pair.item("B1"), lead_pair.item("A1")
    assert lead_pair.phone_vote(lead_pair.ana)["revote"] == {
        "items": [{"id": b1, "title": "B1"}, {"id": a1, "title": "A1"}],
        "mine": None,
    }
    response = revote_cast(lead_pair.ana, a1)
    assert response.status_code == 201
    assert response.json()["vote"]["revote"]["mine"] == a1
    again = revote_cast(lead_pair.ana, b1)
    assert again.status_code == 409
    assert again.json()["error"] == "Your revote is already in."
    assert lead_pair.phone_vote(lead_pair.ben)["revote"]["mine"] is None
    assert lead_pair.screen()["vote"]["revote"] == {"in": 1, "of": 3}


@pytest.mark.parametrize("item", ["A2", None, "x", True, 1.5, -1, 2**31])
def test_a_revote_for_anything_but_the_pair_is_refused(lead_pair, item):
    open_revote(lead_pair)
    if item == "A2":
        item = lead_pair.item("A2")
    response = revote_cast(lead_pair.ana, item)
    assert response.status_code == 400
    assert "error" in response.json()
    assert not RevoteVote.objects.exists()


def test_a_revote_with_none_open_is_refused_before_the_item_is_checked(lead_pair):
    response = revote_cast(lead_pair.ana, "x")
    assert response.status_code == 409
    assert response.json()["error"] == "No revote is open."
    open_revote(lead_pair)
    for phone, item in [(lead_pair.ana, "B1"), (lead_pair.ben, "B1"), (lead_pair.cy, "A1")]:
        revote_cast(phone, lead_pair.item(item))
    post(lead_pair.console, f"{base(lead_pair.press_day)}/revote/show/")
    assert revote_cast(lead_pair.ana, "x").json()["error"] == "No revote is open."


def test_a_revote_that_loses_the_race_with_the_showing_is_refused(lead_pair, monkeypatch):
    open_revote(lead_pair)
    real = actions._locked

    def shown_meanwhile(press_day, **kwargs):
        Session.objects.update(revote_shown=True)
        return real(press_day, **kwargs)

    monkeypatch.setattr(actions, "_locked", shown_meanwhile)
    response = revote_cast(lead_pair.ana, lead_pair.item("B1"))
    assert response.json()["error"] == "No revote is open."
    assert not RevoteVote.objects.exists()


def test_two_revotes_at_once_from_one_phone_keep_one(lead_pair, monkeypatch):
    open_revote(lead_pair)
    real = actions._locked

    def the_other_lands_first(press_day, **kwargs):
        RevoteVote.objects.create(seat=person("Ana").seat, item_id=lead_pair.item("A1"))
        return real(press_day, **kwargs)

    monkeypatch.setattr(actions, "_locked", the_other_lands_first)
    response = revote_cast(lead_pair.ana, lead_pair.item("B1"))
    assert response.status_code == 409
    assert response.json()["error"] == "Your revote is already in."
    assert RevoteVote.objects.get().item_id == lead_pair.item("A1")


def test_a_late_joiner_let_in_during_the_revote_owes_one(lead_pair):
    open_revote(lead_pair)
    dee = Client()
    join(dee, lead_pair.press_day["join_code"], "Dee")
    assert lead_pair.vote_state()["revote"]["of"] == 3
    let_in(lead_pair.console, lead_pair.press_day, "Dee")
    assert lead_pair.vote_state()["revote"]["of"] == 4
    assert lead_pair.phone_vote(dee)["revote"]["mine"] is None
    assert revote_cast(dee, lead_pair.item("A1")).status_code == 201


def test_no_surface_carries_a_revote_count_before_it_is_shown(lead_pair):
    open_revote(lead_pair)
    revote_cast(lead_pair.ana, lead_pair.item("A1"))
    revote_cast(lead_pair.ben, lead_pair.item("A1"))
    states = {
        "console": lead_pair.state(),
        "screen": lead_pair.screen(),
        "ana": lead_pair.ana.get("/api/phone/").json(),
        "cy": lead_pair.cy.get("/api/phone/").json(),
    }
    assert states["console"]["vote"]["revote"]["counts"] is None
    assert states["screen"]["vote"]["revote"] == {"in": 2, "of": 3}
    # Ana's choice shows on her phone alone, and no count of two appears for A1 anywhere.
    a1 = lead_pair.item("A1")
    assert states["ana"]["vote"]["revote"]["mine"] == a1
    assert states["cy"]["vote"]["revote"]["mine"] is None
    for name, state in states.items():
        text = json.dumps(state)
        assert f'"{a1}": 2' not in text, name
        assert f'"mine": {a1}' not in text or name == "ana", name


def test_after_the_revote_is_shown_only_the_console_keeps_it(lead_pair):
    open_revote(lead_pair)
    for phone, item in [(lead_pair.ana, "B1"), (lead_pair.ben, "B1"), (lead_pair.cy, "A1")]:
        revote_cast(phone, lead_pair.item(item))
    shown = post(lead_pair.console, f"{base(lead_pair.press_day)}/revote/show/").json()["vote"]
    b1, a1 = lead_pair.item("B1"), lead_pair.item("A1")
    assert shown["revote"] == {
        "items": [b1, a1],
        "in": 3,
        "of": 3,
        "shown": True,
        "counts": {str(b1): 2, str(a1): 1},
    }
    assert shown["top"][:2] == [b1, a1]
    assert lead_pair.screen()["vote"]["revote"] is None
    assert lead_pair.phone_vote(lead_pair.ana)["revote"] is None


def test_printing_deletes_the_revotes(lead_pair):
    open_revote(lead_pair)
    revote_cast(lead_pair.ana, lead_pair.item("A1"))
    assert RevoteVote.objects.exists()
    printed(lead_pair.press_day)
    assert not RevoteVote.objects.exists()
