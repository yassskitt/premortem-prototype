"""The owner, the sharing round (05), already said, and live checks L2 and L3."""

import pytest
from django.test import Client

from .conftest import (
    add,
    advance_to,
    join,
    let_in,
    post,
    printed,
    refusals,
    seal,
)
from .models import Contributor, Note, OwnerReply, PressDay, Session
from .views import actions

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def base(press_day: dict) -> str:
    return f"/api/press-days/{press_day['id']}"


def mark_owner(console: Client, press_day: dict, contributor: object):
    return post(console, f"{base(press_day)}/owner/", {"contributor": contributor})


def console_state(console: Client, press_day: dict) -> dict:
    return console.get(f"{base(press_day)}/").json()


def current_turn(console: Client, press_day: dict) -> int:
    return console_state(console, press_day)["round"]["turn"]


def share(phone: Client, note: object, turn: object):
    return post(phone, "/api/phone/turn/", {"turn": turn, "note": note})


def pass_turn(phone: Client, turn: object):
    return post(phone, "/api/phone/turn/", {"turn": turn, "pass": True})


def next_speaker(console: Client, press_day: dict, turn: object):
    return post(console, f"{base(press_day)}/turn/next/", {"turn": turn})


def mark(phone: Client, note_id: int, piece: object):
    return post(phone, f"/api/phone/notes/{note_id}/already-said/", {"piece": piece})


def unmark(phone: Client, note_id: int):
    return phone.delete(f"/api/phone/notes/{note_id}/already-said/")


def note_id(text: str) -> int:
    return Note.objects.get(text=text).id


def person(name: str) -> Contributor:
    return Contributor.objects.get(name=name)


def speaker(console: Client, press_day: dict) -> str | None:
    found = console_state(console, press_day)["round"]["speaker"]
    return found and found["name"]


class Room:
    """Ana (the owner), Ben and Cy joined in 02, and the console. In 04 Ana wrote two notes, Ben
    one, Cy none."""

    def __init__(self, console: Client, press_day: dict) -> None:
        self.console = console
        self.press_day = press_day
        self.ana, self.ben, self.cy = Client(), Client(), Client()
        for phone, name in [(self.ana, "Ana"), (self.ben, "Ben"), (self.cy, "Cy")]:
            join(phone, press_day["join_code"], name)
        mark_owner(console, press_day, person("Ana").id)
        advance_to(console, press_day, "04")
        add(self.ana, "A1")
        add(self.ana, "A2")
        add(self.ben, "B1")

    def turn(self) -> int:
        return current_turn(self.console, self.press_day)

    def next(self):
        return next_speaker(self.console, self.press_day, self.turn())

    def speaker(self) -> str | None:
        return speaker(self.console, self.press_day)


@pytest.fixture
def room(console, press_day, clock) -> Room:
    return Room(console, press_day)


@pytest.fixture
def sharing(room) -> Room:
    advance_to(room.console, room.press_day, "05")
    return room


# The owner


def test_the_owner_is_marked_and_can_be_replaced_before_05(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    join(Client(), press_day["join_code"], "Ben")
    assert mark_owner(console, press_day, person("Ana").id).status_code == 200
    advance_to(console, press_day, "03")
    replaced = mark_owner(console, press_day, person("Ben").id)
    assert replaced.status_code == 200
    owners = {c["name"]: c["owner"] for c in replaced.json()["contributors"]}
    assert owners == {"Ana": False, "Ben": True}
    assert PressDay.objects.get().owner == person("Ben")


@pytest.mark.parametrize("payload", [{}, {"contributor": "1"}, {"contributor": True}, []])
def test_marking_the_owner_refuses_bad_input(console, press_day, payload):
    join(Client(), press_day["join_code"], "Ana")
    response = post(console, f"{base(press_day)}/owner/", payload)
    assert response.status_code == 400
    assert PressDay.objects.get().owner is None


def test_an_unknown_removed_or_other_press_days_contributor_cannot_be_owner(console, press_day):
    join(Client(), press_day["join_code"], "Ana")
    post(console, f"{base(press_day)}/contributors/{person('Ana').id}/remove/")
    elsewhere = post(console, "/api/press-days/", {**press_day, "story": "x"}).json()
    join(Client(), elsewhere["join_code"], "Ben")
    for contributor in [person("Ana").id, person("Ben").id, 9999]:
        assert mark_owner(console, press_day, contributor).status_code == 404
    assert PressDay.objects.get(pk=press_day["id"]).owner is None


def test_the_owner_is_fixed_from_05(sharing):
    response = mark_owner(sharing.console, sharing.press_day, person("Ben").id)
    assert response.status_code == 409
    assert PressDay.objects.get().owner == person("Ana")


def test_advancing_from_04_needs_an_owner(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    clock.at(300)
    assert refusals(console, press_day) == ["Mark the owner first"]
    refused = post(console, f"{base(press_day)}/advance/", {"phase": "04"})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Mark the owner first"}
    assert Session.objects.get().phase == "04"

    mark_owner(console, press_day, person("Ana").id)
    assert refusals(console, press_day) == []
    assert post(console, f"{base(press_day)}/advance/", {"phase": "04"}).status_code == 200


def test_removing_the_owner_unmarks_them(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    join(Client(), press_day["join_code"], "Ben")
    mark_owner(console, press_day, person("Ana").id)
    removed = post(console, f"{base(press_day)}/contributors/{person('Ana').id}/remove/")
    assert [c["owner"] for c in removed.json()["contributors"]] == [False]
    assert PressDay.objects.get().owner is None


# The turn order


def test_entering_05_fixes_the_order_with_the_owner_last(sharing):
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert state["order"] == [
        {"id": person("Ben").id, "name": "Ben", "owner": False},
        {"id": person("Cy").id, "name": "Cy", "owner": False},
        {"id": person("Ana").id, "name": "Ana", "owner": True},
    ]
    assert state["speaker"] == {"id": person("Ben").id, "name": "Ben"}
    assert (state["pass"], state["turn"], state["chosen"], state["over"]) == (1, 0, False, False)


def test_the_order_is_join_order_with_the_owner_moved_last(console, press_day, clock):
    for name in ["Ana", "Ben", "Cy"]:
        join(Client(), press_day["join_code"], name)
    mark_owner(console, press_day, person("Ben").id)
    advance_to(console, press_day, "05")
    order = console_state(console, press_day)["round"]["order"]
    assert [p["name"] for p in order] == ["Ana", "Cy", "Ben"]


def test_someone_who_joins_during_05_is_not_in_the_order(sharing):
    join(Client(), sharing.press_day["join_code"], "Dee")
    order = console_state(sharing.console, sharing.press_day)["round"]["order"]
    assert [p["name"] for p in order] == ["Ben", "Cy", "Ana"]
    assert len(Session.objects.get().turn_order) == 3


def test_a_contributor_with_no_notes_left_is_skipped_and_the_skip_counts_as_a_turn(sharing):
    shared = share(sharing.ben, note_id("B1"), 0)
    assert shared.status_code == 200
    assert shared.json()["round"]["turn"] == 1
    moved = sharing.next()
    # Next (2), then a skip over Cy, who wrote nothing (3).
    assert moved.json()["round"]["speaker"]["name"] == "Ana"
    assert moved.json()["round"]["turn"] == 3


def test_every_state_endpoint_carries_the_round(sharing):
    for state in [
        console_state(sharing.console, sharing.press_day),
        sharing.ana.get("/api/phone/").json(),
        Client().get(f"/api{sharing.press_day['screen_url']}").json(),
    ]:
        assert state["round"]["speaker"]["name"] == "Ben"
        assert [p["name"] for p in state["round"]["order"]] == ["Ben", "Cy", "Ana"]
        assert (state["round"]["pass"], state["round"]["turn"]) == (1, 0)


def test_there_is_no_round_before_05(room):
    assert console_state(room.console, room.press_day)["round"] is None


# A turn


def test_sharing_puts_the_note_on_the_record_and_waits_for_next(sharing):
    response = share(sharing.ben, note_id("B1"), 0)
    assert response.status_code == 200
    assert Note.objects.get(text="B1").shared_at is not None
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert state["speaker"]["name"] == "Ben"
    assert state["chosen"] is True
    assert state["piece"] == note_id("B1")
    assert state["pieces"] == [
        {"id": note_id("B1"), "speaker": "Ben", "text": "B1", "also_said": []}
    ]


def test_passing_shares_nothing(sharing):
    response = pass_turn(sharing.ben, 0)
    assert response.status_code == 200
    assert Note.objects.get(text="B1").shared_at is None
    state = response.json()["round"]
    assert (state["chosen"], state["piece"], state["turn"]) == (True, None, 1)


@pytest.mark.parametrize(
    "payload",
    [
        {"turn": 0},
        {"turn": 0, "note": 1, "pass": True},
        {"turn": "0", "pass": True},
        {"turn": True, "pass": True},
        {"pass": True},
        {"turn": 0, "pass": False},
        {"turn": 0, "pass": "yes"},
        {"turn": 0, "note": "1"},
        {"turn": 0, "note": 1.0},
        [],
    ],
)
def test_a_turn_refuses_bad_input(sharing, payload):
    response = post(sharing.ben, "/api/phone/turn/", payload)
    assert response.status_code == 400
    assert Session.objects.get().turn_number == 0


def test_sharing_an_unknown_or_someone_elses_note_is_not_found(sharing):
    assert share(sharing.ben, note_id("A1"), 0).status_code == 404
    assert share(sharing.ben, 9999, 0).status_code == 404
    assert Note.objects.filter(shared_at__isnull=False).count() == 0


def test_a_stale_turn_or_someone_elses_turn_is_refused(sharing):
    assert share(sharing.ana, note_id("A1"), 0).status_code == 409  # Ben's turn
    assert pass_turn(sharing.ben, 5).status_code == 409  # stale
    assert share(sharing.ben, note_id("B1"), 0).status_code == 200
    # Chosen: the turn waits for Next, and Ben can't choose again.
    assert pass_turn(sharing.ben, 1).status_code == 409
    assert Note.objects.filter(shared_at__isnull=False).count() == 1


def test_a_note_already_on_the_record_cannot_be_shared(sharing):
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()  # skips Cy: Ana's turn
    share(sharing.ana, note_id("A1"), sharing.turn())
    sharing.next()  # pass 2: Ben has nothing left, Cy nothing: Ana, with A2 still to share
    assert sharing.speaker() == "Ana"
    refused = share(sharing.ana, note_id("A1"), sharing.turn())
    assert refused.status_code == 409


def test_of_two_tabs_choosing_at_once_the_second_is_refused(sharing):
    other_tab = Client()
    other_tab.cookies = sharing.ben.cookies
    assert share(sharing.ben, note_id("B1"), 0).status_code == 200
    assert pass_turn(other_tab, 0).status_code == 409
    assert Session.objects.get().current_piece_id == note_id("B1")


def test_next_before_the_speaker_chose_counts_as_a_pass(sharing):
    response = sharing.next()
    assert response.status_code == 200
    assert response.json()["round"]["speaker"]["name"] == "Ana"
    assert Note.objects.get(text="B1").shared_at is None
    # Ben's pass, then the skip over Cy.
    assert Session.objects.get().passes_in_a_row == 2


def test_a_stale_next_is_refused(sharing):
    share(sharing.ben, note_id("B1"), 0)
    refused = next_speaker(sharing.console, sharing.press_day, 0)
    assert refused.status_code == 409
    assert sharing.speaker() == "Ben"


@pytest.mark.parametrize("payload", [{}, {"turn": "1"}, {"turn": None}, []])
def test_next_refuses_bad_input(sharing, payload):
    assert (
        post(sharing.console, f"{base(sharing.press_day)}/turn/next/", payload).status_code == 400
    )
    assert sharing.speaker() == "Ben"


def test_next_outside_05_is_refused(room):
    assert next_speaker(room.console, room.press_day, 0).status_code == 409


# The end of the round


def test_passes_repeat_until_one_shares_nothing(sharing):
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()
    share(sharing.ana, note_id("A1"), sharing.turn())
    sharing.next()
    state = console_state(sharing.console, sharing.press_day)["round"]
    # Pass 2: Ben and Cy have nothing left; only Ana goes.
    assert (state["pass"], state["speaker"]["name"]) == (2, "Ana")
    assert refusals(sharing.console, sharing.press_day) == ["The sharing round isn't over"]
    refused = post(sharing.console, f"{base(sharing.press_day)}/advance/", {"phase": "05"})
    assert refused.status_code == 409
    assert refused.json() == {"error": "The sharing round isn't over"}

    pass_turn(sharing.ana, sharing.turn())
    sharing.next()
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert (state["over"], state["speaker"]) == (True, None)
    assert refusals(sharing.console, sharing.press_day) == []
    advanced = post(sharing.console, f"{base(sharing.press_day)}/advance/", {"phase": "05"})
    assert advanced.status_code == 200


def test_with_no_notes_at_all_the_round_is_over_at_once(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    mark_owner(console, press_day, person("Ana").id)
    clock.at(300)
    post(console, f"{base(press_day)}/advance/", {"phase": "04"})
    assert console_state(console, press_day)["round"]["over"] is True
    assert post(console, f"{base(press_day)}/advance/", {"phase": "05"}).status_code == 200


# Passes in a row


def in_a_row(room: Room) -> tuple[int, int]:
    state = console_state(room.console, room.press_day)["round"]
    return state["passes_in_a_row"], state["round_ends_at"]


def test_the_round_starts_with_no_passes_in_a_row(sharing):
    assert in_a_row(sharing) == (0, 3)


def test_a_phone_pass_adds_one_and_a_share_sets_the_count_to_0(sharing):
    pass_turn(sharing.ben, 0)
    assert in_a_row(sharing) == (1, 3)
    sharing.next()  # Next after choosing adds nothing; the skip over Cy adds 1
    assert in_a_row(sharing) == (2, 3)
    share(sharing.ana, note_id("A1"), sharing.turn())
    assert in_a_row(sharing) == (0, 3)


def test_the_round_ends_after_a_mid_pass_share_once_everyone_passed_in_a_row(sharing):
    # Ben passes, Cy is skipped, Ana shares mid-pass: under a whole-pass rule the round would
    # end at the next wrap; here it needs three passes in a row from Ana's share.
    pass_turn(sharing.ben, 0)
    sharing.next()
    share(sharing.ana, note_id("A1"), sharing.turn())
    sharing.next()  # pass 2: Ben still has B1
    assert (sharing.speaker(), in_a_row(sharing)) == ("Ben", (0, 3))
    pass_turn(sharing.ben, sharing.turn())
    sharing.next()  # Cy skipped: 2 in a row, Ana's turn
    assert (sharing.speaker(), in_a_row(sharing)) == ("Ana", (2, 3))
    pass_turn(sharing.ana, sharing.turn())
    sharing.next()
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert (state["over"], state["pass"]) == (True, 2)
    assert in_a_row(sharing) == (3, 3)


def test_passes_in_a_row_carry_across_a_pass_boundary(sharing):
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()  # Cy skipped (1)
    pass_turn(sharing.ana, sharing.turn())  # 2
    sharing.next()  # wraps to pass 2; Ben has nothing left: skipped, 3 in a row
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert (state["over"], state["pass"]) == (True, 2)
    assert in_a_row(sharing) == (3, 3)


def test_the_count_is_frozen_when_the_round_ends(sharing):
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Cy').id}/remove/")
    pass_turn(sharing.ben, 0)
    sharing.next()
    pass_turn(sharing.ana, sharing.turn())
    sharing.next()
    assert in_a_row(sharing) == (2, 2)
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ben').id}/remove/")
    assert in_a_row(sharing) == (2, 2)


def test_removing_someone_lowers_n_and_can_end_the_round(sharing):
    pass_turn(sharing.ben, 0)
    sharing.next()  # Cy skipped: 2 in a row, Ana's turn
    assert in_a_row(sharing) == (2, 3)
    removed = post(
        sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ana').id}/remove/"
    )
    state = removed.json()["round"]
    assert (state["over"], state["passes_in_a_row"], state["round_ends_at"]) == (True, 2, 2)


def test_the_count_never_reads_past_where_the_round_ends(sharing):
    pass_turn(sharing.ben, 0)
    sharing.next()  # Cy skipped
    pass_turn(sharing.ana, sharing.turn())  # 3 in a row
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ben').id}/remove/")
    assert in_a_row(sharing) == (2, 2)  # before Next
    sharing.next()
    assert in_a_row(sharing) == (2, 2)


def test_removed_people_are_skipped_without_counting(sharing):
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Cy').id}/remove/")
    pass_turn(sharing.ben, 0)
    sharing.next()  # Cy is removed: not counted; Ana's turn
    assert (sharing.speaker(), in_a_row(sharing)) == ("Ana", (1, 2))


def test_one_person_in_the_order_ends_the_round_on_their_first_pass(console, press_day, clock):
    ana = Client()
    join(ana, press_day["join_code"], "Ana")
    mark_owner(console, press_day, person("Ana").id)
    advance_to(console, press_day, "04")
    add(ana, "A1")
    advance_to(console, press_day, "05")
    pass_turn(ana, 0)
    next_speaker(console, press_day, current_turn(console, press_day))
    state = console_state(console, press_day)["round"]
    assert (state["over"], state["passes_in_a_row"], state["round_ends_at"]) == (True, 1, 1)


def test_only_the_console_sees_passes_in_a_row(sharing):
    for state in [
        sharing.ana.get("/api/phone/").json(),
        Client().get(f"/api{sharing.press_day['screen_url']}").json(),
    ]:
        assert "passes_in_a_row" not in state["round"]
        assert "round_ends_at" not in state["round"]


# Removed during 05


def test_removing_the_speaker_moves_the_turn_on(sharing):
    share(sharing.ben, note_id("B1"), 0)
    removed = post(
        sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ben').id}/remove/"
    )
    state = removed.json()["round"]
    assert state["speaker"]["name"] == "Ana"
    assert [p["name"] for p in state["order"]] == ["Cy", "Ana"]
    # Their piece stays on the record, by name.
    assert [p["speaker"] for p in state["pieces"]] == ["Ben"]


def test_a_contributor_removed_while_another_speaks_never_gets_the_turn(sharing):
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ana').id}/remove/")
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()
    # Ana still has two notes off the record, but nobody left in the room has one.
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert (state["over"], state["speaker"]) == (True, None)


def test_a_removed_contributors_unshared_notes_are_deleted_at_the_end(sharing):
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ben').id}/remove/")
    advance_to(sharing.console, sharing.press_day, "06b")
    assert not Note.objects.filter(seat__contributor__name="Ben").exists()
    assert person("Ben").seat.deleted_notes == 1


# Already said


def test_a_note_is_marked_already_said_against_a_piece_and_undone(sharing):
    share(sharing.ben, note_id("B1"), 0)
    marked = mark(sharing.ana, note_id("A2"), note_id("B1"))
    assert marked.status_code == 200
    assert Note.objects.get(text="A2").already_said_id == note_id("B1")
    notes = {n["text"]: n["already_said"] for n in marked.json()["notes"]}
    assert notes == {"A1": None, "A2": note_id("B1")}

    piece = console_state(sharing.console, sharing.press_day)["round"]["pieces"][0]
    assert piece["also_said"] == [{"name": "Ana", "text": "A2"}]
    screen = Client().get(f"/api{sharing.press_day['screen_url']}").json()
    assert screen["round"]["pieces"] == [
        {"id": note_id("B1"), "speaker": "Ben", "text": "B1", "also_said": 1}
    ]

    undone = unmark(sharing.ana, note_id("A2"))
    assert undone.status_code == 200
    assert Note.objects.get(text="A2").already_said is None


def test_a_pieces_also_said_list_keeps_writing_order_whatever_each_author_put_first(room):
    add(room.cy, "C1")
    # Ana puts A2 first, so her A1 is second on her list while Cy's later C1 is first on his.
    post(room.ana, f"/api/phone/notes/{note_id('A2')}/position/", {"position": 1})
    advance_to(room.console, room.press_day, "05")
    share(room.ben, note_id("B1"), 0)
    mark(room.cy, note_id("C1"), note_id("B1"))
    mark(room.ana, note_id("A1"), note_id("B1"))
    piece = console_state(room.console, room.press_day)["round"]["pieces"][0]
    assert piece["also_said"] == [{"name": "Ana", "text": "A1"}, {"name": "Cy", "text": "C1"}]


def test_a_phone_sees_each_piece_by_its_speakers_contributor_id(sharing):
    share(sharing.ben, note_id("B1"), 0)
    ben = sharing.ben.get("/api/phone/").json()
    [piece] = sharing.ana.get("/api/phone/").json()["round"]["pieces"]
    assert piece["speaker_id"] == ben["id"] == person("Ben").id


@pytest.mark.parametrize("payload", [{}, {"piece": "1"}, {"piece": False}, []])
def test_already_said_refuses_bad_input(sharing, payload):
    share(sharing.ben, note_id("B1"), 0)
    response = post(sharing.ana, f"/api/phone/notes/{note_id('A1')}/already-said/", payload)
    assert response.status_code == 400


def test_already_said_with_an_unknown_note_or_piece_is_not_found(sharing):
    share(sharing.ben, note_id("B1"), 0)
    assert mark(sharing.ana, note_id("B1"), note_id("B1")).status_code == 404  # Ben's note
    assert mark(sharing.ana, 9999, note_id("B1")).status_code == 404
    assert mark(sharing.ana, note_id("A1"), 9999).status_code == 404
    assert mark(sharing.ana, note_id("A1"), note_id("A2")).status_code == 404  # not shared
    assert unmark(sharing.ana, note_id("B1")).status_code == 404
    assert not Note.objects.filter(already_said__isnull=False).exists()


def test_already_said_is_refused_on_your_own_turn(sharing):
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()
    assert sharing.speaker() == "Ana"
    assert mark(sharing.ana, note_id("A1"), note_id("B1")).status_code == 409
    assert Note.objects.get(text="A1").already_said is None


def test_undo_is_refused_on_your_own_turn(sharing):
    share(sharing.ben, note_id("B1"), 0)
    mark(sharing.ana, note_id("A2"), note_id("B1"))
    sharing.next()
    assert unmark(sharing.ana, note_id("A2")).status_code == 409
    assert Note.objects.get(text="A2").already_said_id == note_id("B1")


def test_already_said_outside_05_is_refused(sharing):
    share(sharing.ben, note_id("B1"), 0)
    mark(sharing.ana, note_id("A2"), note_id("B1"))
    advance_to(sharing.console, sharing.press_day, "06b")
    assert mark(sharing.ana, note_id("A2"), note_id("B1")).status_code == 409
    assert unmark(sharing.ana, note_id("A2")).status_code == 409
    assert Note.objects.get(text="A2").already_said_id == note_id("B1")


def test_a_note_not_available_cannot_be_marked_and_one_not_marked_cannot_be_undone(sharing):
    share(sharing.ben, note_id("B1"), 0)
    mark(sharing.ana, note_id("A2"), note_id("B1"))
    assert mark(sharing.ana, note_id("A2"), note_id("B1")).status_code == 409
    assert unmark(sharing.ana, note_id("A1")).status_code == 409
    sharing.next()
    share(sharing.ana, note_id("A1"), sharing.turn())
    sharing.next()  # pass 2: nobody has a note left, so the round is over
    assert sharing.speaker() is None
    # A shared note isn't available either.
    assert mark(sharing.ben, note_id("B1"), note_id("A1")).status_code == 409
    assert Note.objects.get(text="B1").already_said is None


def test_your_own_piece_cannot_be_marked(sharing):
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()  # Ana's turn
    second = Note.objects.create(seat=person("Ben").seat, text="B2")
    assert mark(sharing.ben, second.id, note_id("B1")).status_code == 409
    assert Note.objects.get(text="B2").already_said is None


def test_a_marked_note_stays_when_the_pieces_speaker_is_removed(sharing):
    share(sharing.ben, note_id("B1"), 0)
    mark(sharing.ana, note_id("A2"), note_id("B1"))
    post(sharing.console, f"{base(sharing.press_day)}/contributors/{person('Ben').id}/remove/")
    piece = console_state(sharing.console, sharing.press_day)["round"]["pieces"][0]
    assert piece["also_said"] == [{"name": "Ana", "text": "A2"}]


# Unshared notes deleted


def test_advancing_out_of_05_deletes_unshared_notes_and_keeps_the_count(sharing):
    share(sharing.ben, note_id("B1"), 0)
    sharing.next()
    pass_turn(sharing.ana, sharing.turn())
    mark(sharing.cy, Note.objects.create(seat=person("Cy").seat, text="C1").id, note_id("B1"))
    Note.objects.create(seat=person("Cy").seat, text="C2")
    advance_to(sharing.console, sharing.press_day, "06b")
    assert sorted(Note.objects.values_list("text", flat=True)) == ["B1", "C1"]
    counts = {c.name: c.seat.deleted_notes for c in Contributor.objects.all()}
    assert counts == {"Ana": 2, "Ben": 0, "Cy": 1}


def test_deleting_is_in_the_same_transaction_as_the_advance(sharing, monkeypatch):
    from .views import lifecycle

    def fail(_press_day):
        raise RuntimeError("deleting failed")

    advance_to_end_of_round(sharing)
    monkeypatch.setattr(lifecycle, "_delete_unshared", fail)
    sharing.console.raise_request_exception = False
    response = post(sharing.console, f"{base(sharing.press_day)}/advance/", {"phase": "05"})
    assert response.status_code == 500
    assert Session.objects.get().phase == "05"


def advance_to_end_of_round(room: Room) -> None:
    while room.speaker():
        room.next()


# Replies locked


def test_the_phone_carries_only_whether_it_is_the_owner(sharing):
    assert sharing.ana.get("/api/phone/").json()["owner"] is True
    assert sharing.ben.get("/api/phone/").json()["owner"] is False


# L2, owner replying


def test_owner_replied_is_logged_with_the_speaker(sharing, clock):
    response = post(sharing.console, f"{base(sharing.press_day)}/owner-replied/")
    assert response.status_code == 200
    reply = OwnerReply.objects.get()
    assert response.json()["owner_replies"] == [
        {"id": reply.id, "speaker": "Ben", "at": clock.now.isoformat(), "acknowledged": False}
    ]


def test_owner_replied_between_turns_has_no_speaker(sharing):
    advance_to_end_of_round(sharing)
    response = post(sharing.console, f"{base(sharing.press_day)}/owner-replied/")
    assert response.json()["owner_replies"][0]["speaker"] is None


def test_owner_replied_is_refused_outside_05(room):
    assert post(room.console, f"{base(room.press_day)}/owner-replied/").status_code == 409
    assert not OwnerReply.objects.exists()


def test_an_owner_reply_is_acknowledged(sharing):
    post(sharing.console, f"{base(sharing.press_day)}/owner-replied/")
    reply = OwnerReply.objects.get()
    url = f"{base(sharing.press_day)}/owner-replied/{reply.id}/acknowledge/"
    response = post(sharing.console, url)
    assert response.json()["owner_replies"][0]["acknowledged"] is True
    assert (
        post(
            sharing.console, f"{base(sharing.press_day)}/owner-replied/9999/acknowledge/"
        ).status_code
        == 404
    )


def test_another_press_days_owner_reply_is_not_found(sharing):
    post(sharing.console, f"{base(sharing.press_day)}/owner-replied/")
    reply = OwnerReply.objects.get()
    elsewhere = post(
        sharing.console, "/api/press-days/", {**sharing.press_day, "story": "x"}
    ).json()
    url = f"{base(elsewhere)}/owner-replied/{reply.id}/acknowledge/"
    assert post(sharing.console, url).status_code == 404
    assert OwnerReply.objects.get().acknowledged is False


# Closing the round


def close_round(room: Room):
    return post(room.console, f"{base(room.press_day)}/round/close/")


def test_a_closed_round_ends_after_the_owners_turn_in_this_pass(sharing):
    # The order is Ben, Cy, Ana (the owner); Ana's A2 would take her a second pass.
    share(sharing.ben, note_id("B1"), 0)
    closed = close_round(sharing)
    assert closed.status_code == 200
    assert (closed.json()["round"]["last_pass"], closed.json()["round"]["over"]) == (True, False)
    sharing.next()  # Cy skipped
    assert sharing.speaker() == "Ana"
    share(sharing.ana, note_id("A1"), sharing.turn())
    sharing.next()
    state = console_state(sharing.console, sharing.press_day)["round"]
    assert (state["over"], state["pass"]) == (True, 1)
    assert in_a_row(sharing) == (0, 3)
    assert refusals(sharing.console, sharing.press_day) == []


def test_the_round_is_closed_only_in_05_while_it_is_on_and_only_once(room):
    assert close_round(room).status_code == 409
    advance_to(room.console, room.press_day, "05")
    assert close_round(room).status_code == 200
    again = close_round(room)
    assert again.status_code == 409
    assert again.json() == {"error": "The round already closes after this pass."}


def test_a_round_that_is_over_cannot_be_closed(sharing):
    while sharing.speaker():
        sharing.next()
    refused = close_round(sharing)
    assert refused.json() == {"error": "The round is already over."}
    assert Session.objects.get().last_pass is False


def test_a_close_that_loses_the_race_with_the_rounds_end_is_refused(sharing, monkeypatch):
    real = actions._locked

    def ended_meanwhile(press_day):
        Session.objects.update(speaker_index=None)
        return real(press_day)

    monkeypatch.setattr(actions, "_locked", ended_meanwhile)
    assert close_round(sharing).status_code == 409
    assert Session.objects.get().last_pass is False


# L3, over time


@pytest.mark.parametrize(
    ("elapsed", "minutes"),
    [(179, None), (239.9, None), (240, 1), (299.9, 1), (300, 2), (900, 12)],
)
def test_over_time_counts_whole_minutes_past_the_budget(
    console, press_day, clock, elapsed, minutes
):
    clock.at(elapsed)  # 02's budget is 3 minutes
    over = console_state(console, press_day)["over_time"]
    expected = (
        None
        if minutes is None
        else {
            "phase": {"code": "02", "name": "Before we start"},
            "minutes": minutes,
            "correction_minutes": {"left": 15 - minutes, "of": 15},
        }
    )
    assert over == expected


def test_over_time_goes_at_the_advance(console, press_day, clock):
    clock.at(600)
    assert console_state(console, press_day)["over_time"]["minutes"] == 7
    post(console, f"{base(press_day)}/advance/", {"phase": "02"})
    assert console_state(console, press_day)["over_time"] is None
    clock.at(600 + 120)  # 03's budget is 1 minute
    assert console_state(console, press_day)["over_time"]["minutes"] == 1


def correction_minutes(console, press_day) -> dict | None:
    return console_state(console, press_day)["over_time"]["correction_minutes"]


def test_the_correction_loses_each_overrun_so_far_and_gains_no_time_saved(
    console, press_day, clock
):
    clock.at(60)  # 02 ends 2 minutes inside its 3
    post(console, f"{base(press_day)}/advance/", {"phase": "02"})
    clock.at(60 + 240)  # 03, of 1 minute, is 3 over
    assert correction_minutes(console, press_day) == {"left": 12, "of": 15}
    post(console, f"{base(press_day)}/advance/", {"phase": "03"})
    clock.at(60 + 240 + 390)  # 04, of 5 minutes, is 1 over
    assert correction_minutes(console, press_day) == {"left": 11, "of": 15}


def test_the_correction_never_has_less_than_no_minutes_left(console, press_day, clock):
    clock.at(3600)
    assert correction_minutes(console, press_day) == {"left": 0, "of": 15}


def test_from_08_on_there_are_no_correction_minutes(empty, clock):
    clock.at(100_000)
    assert correction_minutes(empty.console, empty.press_day) is None


def test_the_phase_clock_counts_whole_seconds_on_every_surface(console, press_day, clock):
    ana = Client()
    join(ana, press_day["join_code"], "Ana")
    clock.at(130.7)
    surfaces = {
        "console": lambda: console_state(console, press_day),
        "screen": lambda: Client().get(f"/api{press_day['screen_url']}").json(),
        "phone": lambda: ana.get("/api/phone/").json(),
    }
    for name, state in surfaces.items():
        assert state()["phase_clock"] == {"budget_seconds": 180, "elapsed_seconds": 130}, name

    post(console, f"{base(press_day)}/advance/", {"phase": "02"})
    for name, state in surfaces.items():
        assert state()["phase_clock"] == {"budget_seconds": 60, "elapsed_seconds": 0}, name
    clock.at(130.7 + 75)  # 03's budget is 1 minute
    for name, state in surfaces.items():
        assert state()["phase_clock"] == {"budget_seconds": 60, "elapsed_seconds": 75}, name


def test_the_console_says_who_has_sealed_a_confidence_answer(console, press_day):
    ana, ben = Client(), Client()
    join(ana, press_day["join_code"], "Ana")
    join(ben, press_day["join_code"], "Ben")
    seal(ana, {"confidence": 4})
    advance_to(console, press_day, "03")
    join(Client(), press_day["join_code"], "Cy")
    sealed = {
        c["name"]: c["confidence_sealed"] for c in console_state(console, press_day)["contributors"]
    }
    assert sealed == {"Ana": True, "Ben": False, "Cy": None}


def test_every_phase_has_its_budget(sharing, clock):
    started = Session.objects.get().phase_started_at
    assert started == clock.now
    clock.at(16 * 60 + 1)
    # 05 started at the clock's start too; its budget is 15 minutes.
    assert console_state(sharing.console, sharing.press_day)["over_time"]["minutes"] == 1


def test_the_round_leaves_out_whoever_is_still_waiting_to_be_let_in(room):
    join(Client(), room.press_day["join_code"], "Dee")
    join(Client(), room.press_day["join_code"], "Eve")
    let_in(room.console, room.press_day, "Eve")
    advance_to(room.console, room.press_day, "05")
    order = console_state(room.console, room.press_day)["round"]["order"]
    assert [o["name"] for o in order] == ["Ben", "Cy", "Eve", "Ana"]


# Notes written, for looking back at 04


def test_notes_written_survive_the_end_of_05_and_are_null_for_later_joiners(room):
    # Eve joins during 04, so she could write; Dee joins in 05, too late to.
    eve = Client()
    join(eve, room.press_day["join_code"], "Eve")
    let_in(room.console, room.press_day, "Eve")
    add(eve, "E1")
    advance_to(room.console, room.press_day, "05")
    share(room.ben, note_id("B1"), 0)
    join(Client(), room.press_day["join_code"], "Dee")
    advance_to(room.console, room.press_day, "06b")
    contributors = console_state(room.console, room.press_day)["contributors"]
    written = {c["name"]: c["notes_written"] for c in contributors}
    assert written == {"Ana": 2, "Ben": 1, "Cy": 0, "Eve": 1, "Dee": None}
    # The live count still drops: Ana's unshared notes are gone.
    assert {c["name"]: c["notes"] for c in contributors}["Ana"] == 0


def next_order(console: Client, press_day: dict) -> list[tuple[str, bool]] | None:
    order = console_state(console, press_day)["next_order"]
    return order and [(p["name"], p["owner"]) for p in order]


def test_04_shows_the_order_the_round_will_start_with(console, press_day, clock):
    for name in ("Ana", "Ben", "Cy"):
        join(Client(), press_day["join_code"], name)
    assert next_order(console, press_day) is None
    advance_to(console, press_day, "04")
    assert next_order(console, press_day) == [("Ana", False), ("Ben", False), ("Cy", False)]
    mark_owner(console, press_day, person("Ana").id)
    order = console_state(console, press_day)["next_order"]
    assert [(p["name"], p["owner"]) for p in order] == [
        ("Ben", False),
        ("Cy", False),
        ("Ana", True),
    ]
    clock.at(150)
    post(console, f"{base(press_day)}/advance/", {"phase": "04"})
    assert Session.objects.get().turn_order == [p["id"] for p in order]
    assert next_order(console, press_day) is None


def test_the_next_order_leaves_out_whoever_is_not_in_the_room(console, press_day, clock):
    for name in ("Ana", "Ben"):
        join(Client(), press_day["join_code"], name)
    advance_to(console, press_day, "04")
    join(Client(), press_day["join_code"], "Cy")
    post(console, f"{base(press_day)}/contributors/{person('Ben').id}/remove/")
    assert next_order(console, press_day) == [("Ana", False)]
    let_in(console, press_day, "Cy")
    mark_owner(console, press_day, person("Ana").id)
    assert next_order(console, press_day) == [("Cy", False), ("Ana", True)]


def test_the_next_order_is_null_once_printed(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    printed(press_day)
    assert next_order(console, press_day) is None
