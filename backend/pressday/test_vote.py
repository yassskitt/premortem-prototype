"""Choosing the lead (07): sealed votes, the hidden tally, the reveal, top items and ties."""

import json

import pytest
from django.test import Client

from .conftest import PASSWORD, Clock, advance_to, facilitator_client, join, let_in, post, refusals
from .models import Ballot, BoardItem, Contributor, PressDay, Seat, Session, Vote
from .test_board import Board, elsewhere
from .test_round import Room, base, console_state, person
from .views import actions

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


class Voting(Board):
    """The board's room in 07: Ana (the owner), Ben and Cy, and the items B1, A1 and A2 in that
    board order, unless `merged` names pieces merged into one item in 06b."""

    def __init__(
        self, console: Client, press_day: dict, clock: Clock, merged: tuple[str, ...] = ()
    ) -> None:
        super().__init__(console, press_day, clock)
        if merged:
            self.merge(*merged)
        advance_to(console, press_day, "07")

    def ballot(self, **votes: int) -> dict:
        return {str(self.item(text)): n for text, n in votes.items()}

    def vote(self, phone: Client, **votes: int):
        return cast(phone, self.ballot(**votes))

    def everyone_votes(self) -> None:
        """B1 5, A1 3, A2 1: no tie."""
        self.vote(self.ana, B1=2, A1=1)
        self.vote(self.ben, B1=2, A2=1)
        self.vote(self.cy, B1=1, A1=2)

    def vote_state(self) -> dict:
        return self.state()["vote"]

    def reveal(self):
        return post(self.console, f"{base(self.press_day)}/reveal/")

    def phone_vote(self, phone: Client) -> dict:
        return phone.get("/api/phone/").json()["vote"]

    def remove(self, name: str):
        url = f"{base(self.press_day)}/contributors/{person(name).id}/remove/"
        return post(self.console, url)

    def advance(self):
        return post(self.console, f"{base(self.press_day)}/advance/", {"phase": "07"})


def cast(phone: Client, votes: object):
    return post(phone, "/api/phone/votes/", {"votes": votes})


@pytest.fixture
def board(console, press_day, clock) -> Board:
    return Board(console, press_day, clock)


@pytest.fixture
def voting(console, press_day, clock) -> Voting:
    return Voting(console, press_day, clock)


# Votes


def test_a_ballot_is_sealed_and_the_phone_shows_its_own_votes(voting):
    response = voting.vote(voting.ana, B1=2, A1=1)
    assert response.status_code == 201
    vote = response.json()["vote"]
    assert vote["mine"] == [
        {"item": voting.item("B1"), "votes": 2},
        {"item": voting.item("A1"), "votes": 1},
    ]
    assert vote["items"] == [
        {"id": voting.item(text), "title": text} for text in ["B1", "A1", "A2"]
    ]
    assert vote["due"] == 3
    rows = Vote.objects.filter(ballot__seat__contributor=person("Ana"))
    assert sorted((v.item.title, v.count) for v in rows) == [("A1", 1), ("B1", 2)]


def test_the_owner_votes_like_anyone(voting):
    assert PressDay.objects.get().owner == person("Ana")
    assert voting.vote_state()["of"] == 3
    assert voting.vote(voting.ana, B1=1, A1=1, A2=1).status_code == 201
    assert voting.vote_state()["in"] == 1


@pytest.mark.parametrize(
    "votes",
    [
        {"B1": 3},
        {"B1": 2, "A1": 2},
        {"B1": 1, "A1": 1},
        {"B1": 2, "A1": 1, "A2": 0},
        {"B1": True, "A1": 2},
        {"B1": 1.0, "A1": 2},
        {"B1": "2", "A1": 1},
        {"B1": -1, "A1": 2, "A2": 2},
        {},
    ],
)
def test_a_ballot_that_breaks_the_rules_is_refused(voting, votes):
    response = cast(voting.ana, voting.ballot(**votes))
    assert response.status_code == 400
    assert "error" in response.json()
    assert not Ballot.objects.exists()


@pytest.mark.parametrize("key", ["x", "", " 1", "1.0", "99999999999999999999", "unknown"])
def test_a_key_that_is_not_an_item_on_this_board_is_refused(voting, key):
    if key == "unknown":
        key = str(BoardItem.objects.order_by("-id")[0].id + 1)
    assert cast(voting.ana, voting.ballot(B1=2) | {key: 1}).status_code == 400
    assert not Ballot.objects.exists()


def test_an_item_on_another_press_days_board_is_refused(voting):
    other = facilitator_client("subeditor")
    elsewhere = post(other, "/api/press-days/", {
        "decision_name": "Other", "edition_date": "2027-04-01", "story": "Other.",
    }).json()  # fmt: skip
    theirs = BoardItem.objects.create(
        session=Session.objects.get(press_day_id=elsewhere["id"]), title="Theirs"
    )
    assert cast(voting.ana, voting.ballot(B1=2) | {str(theirs.id): 1}).status_code == 400
    assert not Ballot.objects.exists()


def test_another_press_days_ballots_are_not_counted(voting):
    dee = elsewhere("07")
    theirs = {
        str(BoardItem.objects.get(pieces__text=text).id): n for text, n in (("D1", 2), ("D2", 1))
    }
    assert cast(dee, theirs).status_code == 201
    vote = voting.vote_state()
    assert (vote["in"], vote["of"], vote["voted"]) == (0, 3, [])


@pytest.mark.parametrize("body", [{"votes": [1, 2]}, {"votes": None}, {}, [], "votes"])
def test_a_body_without_a_ballot_is_refused(voting, body):
    assert post(voting.ana, "/api/phone/votes/", body).status_code == 400


def test_two_votes_are_due_on_a_one_item_board(console, press_day, clock):
    room = Voting(console, press_day, clock, merged=("B1", "A1", "A2"))
    assert room.vote_state()["due"] == 2
    assert room.vote(room.ana, B1=1).status_code == 400
    assert room.vote(room.ana, B1=2).status_code == 201


def test_three_votes_split_two_and_one_on_a_two_item_board(console, press_day, clock):
    room = Voting(console, press_day, clock, merged=("B1", "A1"))
    assert room.vote_state()["due"] == 3
    assert room.vote(room.ana, B1=2).status_code == 400
    assert room.vote(room.ana, B1=2, A2=1).status_code == 201


def test_a_second_ballot_is_refused_before_its_body_is_read(voting):
    voting.vote(voting.ana, B1=2, A1=1)
    again = cast(voting.ana, {"not": "a ballot"})
    assert again.status_code == 409
    assert again.json()["error"] == "Your votes are already in."
    assert Vote.objects.count() == 2


def test_voting_outside_07_is_refused_before_the_body_is_read(board):
    response = cast(board.ana, {"not": "a ballot"})
    assert response.status_code == 409
    assert not Ballot.objects.exists()


def test_voting_after_the_reveal_is_refused_before_the_body_is_read(voting):
    voting.everyone_votes()
    voting.reveal()
    dee = Client()
    join(dee, voting.press_day["join_code"], "Dee")
    let_in(voting.console, voting.press_day, "Dee")
    response = cast(dee, {"not": "a ballot"})
    assert response.status_code == 409
    assert response.json()["error"] == "The votes have been revealed."


def test_voting_on_an_empty_board_is_refused(empty):
    response = cast(empty.ana, {"not": "a ballot"})
    assert response.status_code == 409
    assert response.json()["error"] == "There's nothing to vote on."


def test_of_two_ballots_at_once_one_is_refused(voting, monkeypatch):
    real = actions._ballot

    def the_other_lands_first(*args):
        Ballot.objects.create(seat=person("Ana").seat)
        return real(*args)

    monkeypatch.setattr(actions, "_ballot", the_other_lands_first)
    response = voting.vote(voting.ana, B1=2, A1=1)
    assert response.status_code == 409
    assert Ballot.objects.count() == 1
    assert not Vote.objects.exists()


@pytest.mark.parametrize("change", [{"revealed": True}, {"phase": "08"}])
def test_a_ballot_cannot_land_after_a_reveal_or_advance_that_counted_the_rest(
    voting, monkeypatch, change
):
    real = actions._ballot

    def closed_meanwhile(*args):
        Session.objects.update(**change)
        return real(*args)

    monkeypatch.setattr(actions, "_ballot", closed_meanwhile)
    assert voting.vote(voting.ana, B1=2, A1=1).status_code == 409
    assert not Ballot.objects.exists()


# Hidden


def test_before_the_reveal_no_state_endpoint_carries_a_tally(voting):
    voting.vote(voting.ana, B1=2, A1=1)
    voting.vote(voting.ben, B1=2, A2=1)
    assert voting.vote_state() == {
        "due": 3,
        "in": 2,
        "of": 3,
        "revealed": False,
        "results": None,
        "top": None,
        "voted": ["Ana", "Ben"],
    }
    assert voting.screen()["vote"] == {
        "due": 3,
        "in": 2,
        "of": 3,
        "revealed": False,
        "results": None,
        "top": None,
    }
    ben = voting.phone_vote(voting.ben)
    assert ben["mine"] == [
        {"item": voting.item("B1"), "votes": 2},
        {"item": voting.item("A2"), "votes": 1},
    ]
    assert ben["results"] is None
    assert voting.phone_vote(voting.cy)["mine"] is None
    # Not anywhere else in the state either: Ana's vote on A1 shows on her phone alone.
    ana_on_a1 = f'"item": {voting.item("A1")}'
    assert ana_on_a1 in json.dumps(voting.ana.get("/api/phone/").json())
    for state in [voting.state(), voting.screen(), voting.ben.get("/api/phone/").json()]:
        assert ana_on_a1 not in json.dumps(state)


# Reveal


def test_the_reveal_waits_for_everyone_and_happens_once(voting):
    voting.vote(voting.ana, B1=2, A1=1)
    voting.vote(voting.ben, B1=2, A2=1)
    refused = voting.reveal()
    assert refused.status_code == 409
    assert refused.json()["error"] == "Not everyone has voted."
    voting.vote(voting.cy, B1=1, A1=2)
    assert voting.reveal().status_code == 200
    assert voting.reveal().status_code == 409
    assert Session.objects.get().revealed


def test_the_reveal_is_refused_outside_07(board):
    response = post(board.console, f"{base(board.press_day)}/reveal/")
    assert response.status_code == 409
    assert response.json()["error"] == "Votes are revealed only while choosing the lead."
    assert not Session.objects.get().revealed


def test_after_the_reveal_every_state_endpoint_carries_the_totals(voting):
    voting.everyone_votes()
    revealed = voting.reveal().json()["vote"]
    results = [
        {"id": voting.item("B1"), "title": "B1", "votes": 5, "tied": False},
        {"id": voting.item("A1"), "title": "A1", "votes": 3, "tied": False},
        {"id": voting.item("A2"), "title": "A2", "votes": 1, "tied": False},
    ]
    top = [voting.item("B1"), voting.item("A1"), voting.item("A2")]
    assert revealed["results"] == results
    assert revealed["top"] == top
    for vote in [voting.vote_state(), voting.screen()["vote"], voting.phone_vote(voting.cy)]:
        assert vote["revealed"] is True
        assert vote["results"] == results
        assert vote["top"] == top


def test_results_are_highest_first_in_board_order_among_equals(voting):
    voting.vote(voting.ana, A2=2, A1=1)
    voting.vote(voting.ben, A2=1, A1=2)
    voting.vote(voting.cy, B1=2, A2=1)
    # A2 4, A1 3, B1 2: highest first, though board order is B1, A1, A2.
    titles = [r["title"] for r in voting.reveal().json()["vote"]["results"]]
    assert titles == ["A2", "A1", "B1"]


def test_a_late_joiner_during_07_owes_votes_before_the_reveal(voting):
    voting.everyone_votes()
    dee = Client()
    join(dee, voting.press_day["join_code"], "Dee")
    # Waiting to be let in, Dee owes nothing yet.
    assert voting.vote_state()["of"] == 3
    let_in(voting.console, voting.press_day, "Dee")
    assert voting.vote_state()["of"] == 4
    assert voting.reveal().status_code == 409
    assert voting.vote(dee, B1=1, A1=1, A2=1).status_code == 201
    assert voting.reveal().status_code == 200


def test_from_the_reveal_a_late_joiner_owes_nothing_and_sees_the_results(voting):
    voting.everyone_votes()
    voting.reveal()
    dee = Client()
    join(dee, voting.press_day["join_code"], "Dee")
    assert (voting.vote_state()["in"], voting.vote_state()["of"]) == (3, 3)
    vote = voting.phone_vote(dee)
    assert vote["mine"] is None
    assert [r["votes"] for r in vote["results"]] == [5, 3, 1]


# An empty board


@pytest.fixture
def empty(console, press_day, clock) -> Room:
    """Ana, Ben and Cy in 07 with nothing shared on the record."""
    room = Room(console, press_day)
    advance_to(console, press_day, "07")
    return room


def test_on_an_empty_board_nobody_owes_votes_and_the_reveal_has_no_top_items(empty):
    state = console_state(empty.console, empty.press_day)["vote"]
    assert (state["due"], state["in"], state["of"]) == (0, 0, 0)
    revealed = post(empty.console, f"{base(empty.press_day)}/reveal/")
    assert revealed.status_code == 200
    assert revealed.json()["vote"]["results"] == []
    assert revealed.json()["vote"]["top"] == []
    advanced = post(empty.console, f"{base(empty.press_day)}/advance/", {"phase": "07"})
    assert advanced.status_code == 200


# Removing someone


def test_removing_someone_who_has_not_voted_lowers_m(voting):
    voting.vote(voting.ana, B1=2, A1=1)
    voting.vote(voting.ben, B1=2, A2=1)
    voting.remove("Cy")
    assert (voting.vote_state()["in"], voting.vote_state()["of"]) == (2, 2)
    assert voting.reveal().status_code == 200


def test_removing_voters_before_the_reveal_keeps_their_votes(voting):
    voting.everyone_votes()
    voting.remove("Ben")
    voting.remove("Cy")
    assert (voting.vote_state()["in"], voting.vote_state()["of"]) == (3, 3)
    assert voting.vote_state()["voted"] == ["Ana", "Ben", "Cy"]
    results = voting.reveal().json()["vote"]["results"]
    assert [(r["title"], r["votes"]) for r in results] == [("B1", 5), ("A1", 3), ("A2", 1)]


def test_removing_a_voter_after_the_reveal_changes_nothing(voting):
    voting.everyone_votes()
    revealed = voting.reveal().json()["vote"]
    voting.remove("Ben")
    after = voting.vote_state()
    assert after["results"] == revealed["results"]
    assert (after["in"], after["of"], after["top"]) == (3, 3, revealed["top"])


def test_advancing_from_07_waits_for_the_reveal(voting):
    voting.everyone_votes()
    assert refusals(voting.console, voting.press_day) == ["Reveal the votes first"]
    refused = voting.advance()
    assert refused.status_code == 409
    assert refused.json()["error"] == "Reveal the votes first"
    voting.reveal()
    assert refusals(voting.console, voting.press_day) == []
    assert voting.advance().status_code == 200
    assert Session.objects.get().phase == "08"


# Top items and ties


class Tally:
    """A press day in 07 with items "a", "b", … in that board order, given the totals to have;
    one contributor's ballot holds them all, as only the totals matter here."""

    def __init__(self, console: Client, press_day: dict, totals: list[int]) -> None:
        self.console = console
        self.press_day = press_day
        session = Session.objects.get(press_day_id=press_day["id"])
        voter = Contributor.objects.create(
            press_day_id=press_day["id"], name="Voter", joined_phase="02"
        )
        seat = Seat.objects.create(contributor=voter, session=session, rejoin_code="VOTE23")
        ballot = Ballot.objects.create(seat=seat)
        self.ids = {}
        for name, total in zip("abcdefgh", totals, strict=False):
            item = BoardItem.objects.create(session=session, title=name)
            self.ids[name] = item.id
            if total:
                Vote.objects.create(ballot=ballot, item=item, count=total)
        Session.objects.filter(pk=session.pk).update(phase="07")

    def reveal(self) -> dict:
        response = post(self.console, f"{base(self.press_day)}/reveal/")
        assert response.status_code == 200
        return response.json()["vote"]

    def names(self, ids: list[int] | None) -> list[str] | None:
        by_id = {i: name for name, i in self.ids.items()}
        return None if ids is None else [by_id[i] for i in ids]

    def places(self, vote: dict) -> list[str]:
        return ["".join(self.names(place)) for place in vote.get("places", [])]

    def tie_break(self, top: object):
        return post(self.console, f"{base(self.press_day)}/tie-break/", {"top": top})

    def top(self, names: str) -> list[int]:
        return [self.ids[n] for n in names]


@pytest.fixture
def tally(console, press_day):
    return lambda totals: Tally(console, press_day, totals)


@pytest.mark.parametrize(
    ("totals", "top", "places", "tied"),
    [
        ([5, 3, 1], "abc", [], ""),
        ([5, 3, 3, 1], "abc", [], ""),
        ([3, 0, 0], "a", [], ""),
        ([1, 2], "ba", [], ""),
        ([5, 5, 3], None, ["ab", "ab", "c"], "ab"),
        ([5, 5, 5, 1], None, ["abc", "abc", "abc"], "abc"),
        ([5, 3, 3, 3], None, ["a", "bcd", "bcd"], "bcd"),
        ([5, 5, 3, 3], None, ["ab", "ab", "cd"], "abcd"),
        ([4, 4, 4, 4], None, ["abcd", "abcd", "abcd"], "abcd"),
        ([2, 2], None, ["ab", "ab"], "ab"),
    ],
)
def test_the_top_items_are_the_three_with_most_votes_and_a_tie_waits(
    tally, totals, top, places, tied
):
    room = tally(totals)
    vote = room.reveal()
    assert room.names(vote["top"]) == (None if top is None else list(top))
    assert room.places(vote) == places
    assert "".join(r["title"] for r in vote["results"] if r["tied"]) == tied


def test_tied_bars_are_in_board_order_and_the_screen_has_no_tie_picker(tally):
    room = tally([1, 4, 3, 4])
    room.reveal()
    screen = Client().get(f"/api{room.press_day['screen_url']}").json()["vote"]
    assert [(r["title"], r["tied"]) for r in screen["results"]] == [
        ("b", True), ("d", True), ("c", False), ("a", False),
    ]  # fmt: skip
    assert "places" not in screen


def test_a_tie_break_sets_the_top_items_in_order(tally):
    room = tally([5, 5, 3, 3])
    room.reveal()
    response = room.tie_break(room.top("bad"))
    assert response.status_code == 200
    vote = response.json()["vote"]
    assert room.names(vote["top"]) == list("bad")
    assert [r["title"] for r in vote["results"]] == list("badc")
    assert not any(r["tied"] for r in vote["results"])
    assert "places" not in vote
    assert Session.objects.get().top_items == room.top("bad")


def test_a_tie_break_picks_three_from_all_when_every_item_is_tied(tally):
    room = tally([4, 4, 4, 4])
    room.reveal()
    assert room.tie_break(room.top("dca")).status_code == 200


@pytest.mark.parametrize(
    "top",
    ["ba", "badc", "baa", "aac", "acd", "cab", "bdc", "cdb", [True, 1, 2], ["a", "b", "c"], "abc!"],
)
def test_a_tie_break_that_is_not_one_choice_per_tied_group_is_refused(tally, top):
    room = tally([5, 5, 3, 3])
    room.reveal()
    if isinstance(top, str):
        # "abc!" stands for the string "abc" sent in place of a list.
        top = "abc" if top == "abc!" else room.top(top)
    response = room.tie_break(top)
    assert response.status_code == 400
    assert Session.objects.get().top_items is None


def test_a_tie_break_sent_as_floats_is_refused(tally):
    room = tally([5, 5, 3])
    room.reveal()
    assert room.tie_break([float(i) for i in room.top("bac")]).status_code == 400
    assert Session.objects.get().top_items is None


def test_a_tie_break_with_no_tie_is_refused_whatever_the_list(tally):
    room = tally([5, 3, 1])
    room.reveal()
    response = room.tie_break(room.top("ab"))
    assert response.status_code == 409
    assert response.json()["error"] == "There is no tie to break."


def test_a_tie_is_broken_once(tally):
    room = tally([5, 5, 1])
    room.reveal()
    assert room.tie_break(room.top("bac")).status_code == 200
    again = room.tie_break(room.top("abc"))
    assert again.status_code == 409
    assert Session.objects.get().top_items == room.top("bac")


def test_a_tie_break_before_the_reveal_or_outside_07_is_refused(tally):
    room = tally([5, 5, 3])
    assert room.tie_break(room.top("abc")).status_code == 409
    room.reveal()
    Session.objects.update(phase="08")
    response = room.tie_break(room.top("ab"))
    assert response.status_code == 409
    assert response.json()["error"] == "Ties are broken only while choosing the lead."
    assert Session.objects.get().top_items is None


def test_of_two_tie_breaks_at_once_only_the_first_is_kept(tally, monkeypatch):
    room = tally([5, 5, 3])
    room.reveal()
    real = actions._standing

    def the_other_lands_first(press_day):
        Session.objects.update(top_items=room.top("bac"))
        return real(press_day)

    monkeypatch.setattr(actions, "_standing", the_other_lands_first)
    assert room.tie_break(room.top("abc")).status_code == 409
    assert Session.objects.get().top_items == room.top("bac")


def test_advancing_from_07_waits_for_the_tie_to_be_broken(tally):
    room = tally([5, 5, 3])
    room.reveal()
    url = f"{base(room.press_day)}/advance/"
    assert refusals(room.console, room.press_day) == ["Break the tie first"]
    refused = post(room.console, url, {"phase": "07"})
    assert refused.status_code == 409
    assert refused.json()["error"] == "Break the tie first"
    room.tie_break(room.top("bac"))
    assert refusals(room.console, room.press_day) == []
    assert post(room.console, url, {"phase": "07"}).status_code == 200


# Who may


def vote_endpoints(press_day: dict) -> list[str]:
    return [f"{base(press_day)}/reveal/", f"{base(press_day)}/tie-break/"]


def test_only_the_press_days_facilitator_can_reveal_or_break_a_tie(voting):
    voting.everyone_votes()
    other = facilitator_client("subeditor")
    for url in vote_endpoints(voting.press_day):
        assert post(other, url, {"top": [1, 2, 3]}).status_code == 404, url
        assert post(Client(), url, {"top": [1, 2, 3]}).status_code == 401, url
    assert not Session.objects.get().revealed


def test_reveal_tie_break_and_votes_need_a_csrf_token(voting):
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    for url in vote_endpoints(voting.press_day):
        assert post(strict, url, {"top": [1, 2, 3]}).status_code == 403, url
    phone = Client(enforce_csrf_checks=True)
    phone.cookies = voting.ben.cookies
    assert cast(phone, voting.ballot(B1=2, A1=1)).status_code == 403
    assert not Ballot.objects.exists()


def test_a_browser_that_has_not_joined_cannot_vote(voting):
    assert cast(Client(), voting.ballot(B1=2, A1=1)).status_code == 404
