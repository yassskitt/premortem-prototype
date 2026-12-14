"""Putting it together (06b): the group board, its questions and answers, and fixing it."""

import json

import pytest
from django.db import connection
from django.test import Client

from .conftest import PASSWORD, VALID, Clock, add, advance_to, facilitator_client, join, post
from .models import BoardItem, Question, Session
from .test_round import (
    Room,
    base,
    console_state,
    current_turn,
    mark,
    mark_owner,
    next_speaker,
    note_id,
    pass_turn,
    person,
    share,
)
from .views import actions, lifecycle
from .views.phases.board import _cut_title

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


class Board(Room):
    """Ana (the owner), Ben and Cy. On the record, in this order: Ben's B1, Ana's A1, Ana's A2.
    Cy marked C1 as already said in B1. The press day is in 06b."""

    def __init__(self, console: Client, press_day: dict, clock: Clock) -> None:
        super().__init__(console, press_day)
        add(self.cy, "C1")
        advance_to(console, press_day, "05")
        # Written after the notes, so every piece was shared later than every note was written.
        clock.at(1)
        share(self.ben, note_id("B1"), self.turn())
        self.next()
        pass_turn(self.cy, self.turn())
        self.next()
        mark(self.cy, note_id("C1"), note_id("B1"))
        clock.at(2)
        share(self.ana, note_id("A1"), self.turn())
        self.next()
        clock.at(3)
        share(self.ana, note_id("A2"), self.turn())
        advance_to(console, press_day, "06b")

    def state(self) -> dict:
        return console_state(self.console, self.press_day)

    def board(self) -> dict:
        return self.state()["board"]

    def version(self) -> int:
        return self.board()["version"]

    def item(self, piece_text: str) -> int:
        return BoardItem.objects.get(pieces__text=piece_text).id

    def titles(self) -> list[str]:
        return [i["title"] for i in self.board()["items"]]

    def grouping(self) -> list[list[str]]:
        return [[p["text"] for p in i["pieces"]] for i in self.board()["items"]]

    def merge(self, *pieces: str, version: object = None):
        items = [self.item(p) for p in pieces]
        payload = {"version": self.version() if version is None else version, "items": items}
        return post(self.console, f"{base(self.press_day)}/board/merge/", payload)

    def split(self, piece: str, version: object = None):
        payload = {
            "version": self.version() if version is None else version,
            "piece": note_id(piece),
        }
        return post(self.console, f"{base(self.press_day)}/board/split/", payload)

    def retitle(self, item: int, title: object, version: object = None):
        payload = {"version": self.version() if version is None else version, "title": title}
        return self.console.patch(
            f"{base(self.press_day)}/board/items/{item}/",
            data=json.dumps(payload),
            content_type="application/json",
        )

    def ask(self, piece: object, question: object):
        payload = {"piece": piece, "question": question}
        return post(self.console, f"{base(self.press_day)}/board/questions/", payload)

    def screen(self) -> dict:
        return Client().get(f"/api{self.press_day['screen_url']}").json()


def answer(phone: Client, question: int, text: object):
    return post(phone, f"/api/phone/questions/{question}/answer/", {"text": text})


@pytest.fixture
def board(console, press_day, clock) -> Board:
    return Board(console, press_day, clock)


def elsewhere(phase: str) -> Client:
    """Another facilitator's press day, taken to `phase` from 06b on, and Dee's phone in it.
    Dee, the owner and only contributor, shared D1 and D2, so its board has two items."""
    console = facilitator_client("subeditor")
    press_day = post(console, "/api/press-days/", VALID).json()
    dee = Client()
    join(dee, press_day["join_code"], "Dee")
    mark_owner(console, press_day, person("Dee").id)
    advance_to(console, press_day, "04")
    add(dee, "D1")
    add(dee, "D2")
    advance_to(console, press_day, "05")
    for text in ("D1", "D2"):
        share(dee, note_id(text), current_turn(console, press_day))
        next_speaker(console, press_day, current_turn(console, press_day))
    advance_to(console, press_day, phase)
    return dee


# The board


def test_entering_06b_makes_one_item_per_piece_in_the_order_shared(board):
    state = board.board()
    assert state["version"] == 0
    assert [
        [(p["speaker"], p["text"], p["also_said"]) for p in i["pieces"]] for i in state["items"]
    ] == [
        [("Ben", "B1", [{"name": "Cy", "text": "C1"}])],
        [("Ana", "A1", [])],
        [("Ana", "A2", [])],
    ]
    assert board.titles() == ["B1", "A1", "A2"]


def test_there_is_no_board_before_06b(console, press_day, clock):
    room = Room(console, press_day)
    advance_to(room.console, room.press_day, "05")
    assert console_state(room.console, room.press_day)["board"] is None
    assert Client().get(f"/api{room.press_day['screen_url']}").json()["board"] is None


@pytest.mark.parametrize(
    ("text", "title"),
    [
        ("Short", "Short"),
        ("x" * 120, "x" * 120),
        ("word " * 30, ("word " * 23).rstrip() + "…"),
        ("y" * 200, "y" * 119 + "…"),
    ],
)
def test_a_title_is_the_piece_cut_to_120_at_a_word_boundary(text, title):
    cut = _cut_title(text)
    assert cut == title
    assert len(cut) <= 120


def test_a_long_piece_is_titled_cut(console, press_day, clock):
    ana = Client()
    join(ana, press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    long = ("We never agreed what launch meant " * 8).strip()
    add(ana, long)
    advance_to(console, press_day, "05")
    share(ana, note_id(long), console_state(console, press_day)["round"]["turn"])
    advance_to(console, press_day, "06b")
    title = console_state(console, press_day)["board"]["items"][0]["title"]
    assert title.endswith("…")
    assert len(title) <= 120
    assert long.startswith(title.removesuffix("…"))


def test_with_nothing_shared_the_board_is_empty_and_advancing_works(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "06b")
    assert console_state(console, press_day)["board"] == {"version": 0, "items": []}
    advance_to(console, press_day, "07")
    assert Session.objects.get().phase == "07"


# Merge


def test_merge_moves_every_piece_into_the_first_item_and_keeps_the_columns_in_place(board):
    response = board.merge("A2", "B1")
    assert response.status_code == 200
    assert response.json()["board"]["version"] == 1
    # The merged item keeps A2's title, and stays in the column of its earliest piece, B1.
    assert board.titles() == ["A2", "A1"]
    assert board.grouping() == [["B1", "A2"], ["A1"]]
    assert BoardItem.objects.count() == 2


def test_merge_takes_three_items_at_once(board):
    assert board.merge("B1", "A1", "A2").status_code == 200
    assert board.grouping() == [["B1", "A1", "A2"]]


@pytest.mark.parametrize(
    "change",
    [
        {"version": None},
        {"version": "0"},
        {"version": 0.0},
        {"version": True},
        {"items": None},
        {"items": "1,2"},
        {"items": []},
        {"items": ["first"]},
        {"items": "one"},
        {"items": [True, False]},
        {"version": -1},
        {"version": 2**31 - 1},
        {"version": 2**63 - 1},
        {"version": 2**70},
        {"items": [2**70, 1]},
        {"items": [-1, 1]},
    ],
)
def test_merge_refuses_bad_input(board, change):
    payload = {"version": 0, "items": [board.item("B1"), board.item("A1")], **change}
    response = post(board.console, f"{base(board.press_day)}/board/merge/", payload)
    assert response.status_code == 400
    assert board.grouping() == [["B1"], ["A1"], ["A2"]]
    assert board.version() == 0


def test_merge_refuses_one_item_or_an_item_twice(board):
    url = f"{base(board.press_day)}/board/merge/"
    for items in ([board.item("B1")], [board.item("B1"), board.item("B1")]):
        assert post(board.console, url, {"version": 0, "items": items}).status_code == 400
    assert post(board.console, url, []).status_code == 400
    assert board.version() == 0


def test_merge_with_an_unknown_item_is_not_found(board):
    url = f"{base(board.press_day)}/board/merge/"
    response = post(board.console, url, {"version": 0, "items": [board.item("B1"), 9999]})
    assert response.status_code == 404
    assert board.grouping() == [["B1"], ["A1"], ["A2"]]


# Retitle


def test_retitle_trims_and_moves_the_version_on(board):
    response = board.retitle(board.item("B1"), "  Hiring  ")
    assert response.status_code == 200
    assert board.titles() == ["Hiring", "A1", "A2"]
    assert board.version() == 1


@pytest.mark.parametrize("title", ["", "   ", "t" * 121, 7, None])
def test_retitle_refuses_bad_titles(board, title):
    assert board.retitle(board.item("B1"), title).status_code == 400
    assert board.titles() == ["B1", "A1", "A2"]


@pytest.mark.parametrize("version", [-1, 2**63 - 1, 2**70])
def test_retitle_refuses_a_version_out_of_range(board, version):
    assert board.retitle(board.item("B1"), "Hiring", version=version).status_code == 400
    assert board.titles() == ["B1", "A1", "A2"]


def test_retitle_takes_120_characters(board):
    assert board.retitle(board.item("B1"), "t" * 120).status_code == 200


def test_retitling_an_unknown_item_is_not_found(board):
    assert board.retitle(9999, "Hiring").status_code == 404


# Keep separate


def test_keep_separate_takes_a_piece_out_into_its_own_item(board):
    board.merge("B1", "A1", "A2")
    board.retitle(board.item("B1"), "Everything")
    response = board.split("A1")
    assert response.status_code == 200
    assert response.json()["board"]["version"] == 3
    assert board.grouping() == [["B1", "A2"], ["A1"]]
    assert board.titles() == ["Everything", "A1"]


def test_splitting_out_the_title_piece_can_leave_two_items_with_one_title(board):
    board.merge("A1", "B1")
    board.split("A1")
    assert board.titles() == ["A1", "A1", "A2"]


def test_keep_separate_on_a_piece_already_on_its_own_is_refused(board):
    response = board.split("A1")
    assert response.status_code == 409
    assert board.version() == 0
    assert BoardItem.objects.count() == 3


@pytest.mark.parametrize(
    "payload",
    [
        {"version": 0},
        {"version": 0, "piece": "1"},
        {"version": 0, "piece": 2**70},
        {"version": 2**63 - 1, "piece": 1},
        [],
    ],
)
def test_keep_separate_refuses_bad_input(board, payload):
    url = f"{base(board.press_day)}/board/split/"
    assert post(board.console, url, payload).status_code == 400


def test_keep_separate_with_an_unknown_or_unshared_piece_is_not_found(board):
    url = f"{base(board.press_day)}/board/split/"
    for piece in (9999, note_id("C1")):
        assert post(board.console, url, {"version": 0, "piece": piece}).status_code == 404


# The order of checks, and two tabs


def test_bad_input_comes_before_unknown_and_unknown_before_stale(board):
    board.retitle(board.item("A1"), "Moved on")
    url = f"{base(board.press_day)}/board/merge/"
    assert post(board.console, url, {"version": "x", "items": [9998, 9999]}).status_code == 400
    assert post(board.console, url, {"version": 0, "items": [9998, 9999]}).status_code == 404
    assert board.merge("B1", "A1", version=0).status_code == 409


def test_a_stale_version_is_refused_and_changes_nothing(board):
    assert board.merge("B1", "A1", version=0).status_code == 200
    for refused in (
        board.merge("B1", "A2", version=0),
        board.split("A1", version=0),
        board.retitle(board.item("A2"), "Stale", version=0),
    ):
        assert refused.status_code == 409
        assert refused.json()["error"] == "The board has changed since you loaded it."
    assert board.grouping() == [["B1", "A1"], ["A2"]]
    assert board.titles() == ["B1", "A2"]
    assert board.version() == 1


def test_a_write_that_loses_a_race_with_another_tab_is_refused(board, monkeypatch):
    """The other tab's retitle lands after this split has found its piece."""
    board.merge("B1", "A1")
    real_pieces = actions._pieces

    def other_tab_writes_first(press_day):
        Session.objects.filter(press_day_id=press_day.pk).update(board_version=2)
        return real_pieces(press_day)

    monkeypatch.setattr(actions, "_pieces", other_tab_writes_first)
    assert board.split("A1", version=1).status_code == 409
    monkeypatch.undo()
    assert board.grouping() == [["B1", "A1"], ["A2"]]


def test_the_board_writes_refuse_another_press_days_items_and_pieces(board):
    elsewhere("06b")
    items = list(
        BoardItem.objects.filter(pieces__text__in=["D1", "D2"]).values_list("id", flat=True)
    )
    url = base(board.press_day)
    version = board.version()
    assert len(items) == 2
    merge = {"version": version, "items": items}
    assert post(board.console, f"{url}/board/merge/", merge).status_code == 404
    assert board.retitle(items[0], "Not ours").status_code == 404
    assert board.split("D1").status_code == 404
    assert board.ask(note_id("D1"), "Why?").status_code == 404
    assert board.version() == version
    assert not Question.objects.exists()


def test_a_write_landing_between_the_check_and_the_update_is_refused(board):
    """The other tab's write lands just before this merge's update of the board's version, after
    anything the merge could have read."""
    merged = board.version()
    others_landed = []

    def other_tab_writes_first(execute, sql, params, many, context):
        if not others_landed and sql.startswith(f'UPDATE "{Session._meta.db_table}"'):
            others_landed.append(True)
            Session.objects.filter(press_day_id=board.press_day["id"]).update(
                board_version=merged + 1
            )
        return execute(sql, params, many, context)

    with connection.execute_wrapper(other_tab_writes_first):
        response = board.merge("B1", "A1", version=merged)
    assert others_landed
    assert response.status_code == 409
    assert board.grouping() == [["B1"], ["A1"], ["A2"]]
    assert board.version() == merged + 1


# Ask an author


def test_a_question_reaches_the_authors_phone_and_the_console(board):
    response = board.ask(note_id("B1"), "  What do you mean by late?  ")
    assert response.status_code == 200
    question = Question.objects.get()
    assert question.text == "What do you mean by late?"
    assert board.ben.get("/api/phone/").json()["question"] == {
        "id": question.id,
        "piece": "B1",
        "text": "What do you mean by late?",
    }
    assert board.ana.get("/api/phone/").json()["question"] is None
    piece = board.board()["items"][0]["pieces"][0]
    assert piece["questions"] == [
        {"id": question.id, "text": "What do you mean by late?", "answer": None, "closed": False}
    ]


def test_the_phone_shows_the_oldest_unanswered_question_first(board, clock):
    board.ask(note_id("A2"), "First?")
    clock.at(1)
    board.ask(note_id("A1"), "Second?")
    first = board.ana.get("/api/phone/").json()["question"]
    assert first["text"] == "First?"
    assert answer(board.ana, first["id"], "Yes").status_code == 200
    assert board.ana.get("/api/phone/").json()["question"]["text"] == "Second?"


@pytest.mark.parametrize(
    "payload",
    [
        {"piece": 1.0, "question": "Why?"},
        {"piece": "1", "question": "Why?"},
        {"piece": None, "question": "Why?"},
        {"piece": 2**70, "question": "Why?"},
        {"question": ""},
        {"question": "   "},
        {"question": "q" * 201},
        {"question": 7},
    ],
)
def test_asking_refuses_bad_input(board, payload):
    payload = {"piece": note_id("B1"), **payload}
    url = f"{base(board.press_day)}/board/questions/"
    assert post(board.console, url, payload).status_code == 400
    assert not Question.objects.exists()


def test_a_question_takes_200_characters(board):
    assert board.ask(note_id("B1"), "q" * 200).status_code == 200


def test_asking_about_an_unknown_or_unshared_piece_is_not_found(board):
    assert board.ask(9999, "Why?").status_code == 404
    assert board.ask(note_id("C1"), "Why?").status_code == 404


def test_a_question_that_loses_a_race_with_the_advance_is_refused(board, monkeypatch):
    """The advance lands after this question has found its piece."""
    real_pieces = actions._pieces

    def advance_lands_first(press_day):
        Session.objects.filter(press_day_id=press_day.pk).update(phase="07")
        return real_pieces(press_day)

    monkeypatch.setattr(actions, "_pieces", advance_lands_first)
    assert board.ask(note_id("B1"), "Why?").status_code == 409
    assert not Question.objects.exists()


def test_asking_a_removed_author_is_refused(board):
    post(board.console, f"{base(board.press_day)}/contributors/{person('Ben').id}/remove/")
    assert board.ask(note_id("B1"), "Why?").status_code == 409
    assert not Question.objects.exists()


def test_questions_and_answers_leave_the_version_alone(board):
    board.ask(note_id("B1"), "Why?")
    answer(board.ben, Question.objects.get().id, "Because")
    assert board.version() == 0


def test_an_answer_comes_back_to_the_console(board):
    board.ask(note_id("B1"), "Why?")
    question = Question.objects.get()
    response = answer(board.ben, question.id, "  Because  ")
    assert response.status_code == 200
    assert response.json()["question"] is None
    piece = board.board()["items"][0]["pieces"][0]
    assert piece["questions"] == [
        {"id": question.id, "text": "Why?", "answer": "Because", "closed": False}
    ]


@pytest.mark.parametrize("text", ["", "   ", "a" * 281, 7, None])
def test_an_answer_refuses_bad_text(board, text):
    board.ask(note_id("B1"), "Why?")
    assert answer(board.ben, Question.objects.get().id, text).status_code == 400
    assert not Question.objects.get().answered


def test_an_answer_takes_280_characters(board):
    board.ask(note_id("B1"), "Why?")
    assert answer(board.ben, Question.objects.get().id, "a" * 280).status_code == 200


def test_someone_elses_question_is_not_found(board):
    board.ask(note_id("B1"), "Why?")
    question = Question.objects.get().id
    assert answer(board.ana, question, "Not mine").status_code == 404
    assert answer(board.ben, 9999, "Nothing").status_code == 404
    assert answer(Client(), question, "Nobody").status_code == 404
    assert not Question.objects.get().answered


def test_a_second_answer_is_refused(board):
    board.ask(note_id("B1"), "Why?")
    question = Question.objects.get().id
    answer(board.ben, question, "Because")
    second = answer(board.ben, question, "Changed my mind")
    assert second.status_code == 409
    assert Question.objects.get().answer == "Because"


def test_a_removed_authors_open_questions_close_and_their_pieces_stay(board):
    board.ask(note_id("A1"), "Answered?")
    answer(board.ana, Question.objects.get().id, "Yes")
    board.ask(note_id("A2"), "Open?")
    board.ask(note_id("B1"), "Ben's?")
    post(board.console, f"{base(board.press_day)}/contributors/{person('Ana').id}/remove/")
    questions = {
        q["text"]: (q["answer"], q["closed"])
        for i in board.board()["items"]
        for p in i["pieces"]
        for q in p["questions"]
    }
    assert questions == {
        "Answered?": ("Yes", False),
        "Open?": (None, True),
        "Ben's?": (None, False),
    }
    assert board.grouping() == [["B1"], ["A1"], ["A2"]]


# What each surface sees


def test_the_screen_shows_the_groups_without_questions_or_already_said_authors(board):
    board.merge("B1", "A2")
    board.ask(note_id("B1"), "SECRET-QUESTION")
    answer(board.ben, Question.objects.get().id, "SECRET-ANSWER")
    screen = board.screen()
    assert screen["board"] == {
        "version": 1,
        "items": [
            {
                "id": board.item("B1"),
                "title": "B1",
                "pieces": [
                    {"id": note_id("B1"), "speaker": "Ben", "text": "B1", "also_said": 1},
                    {"id": note_id("A2"), "speaker": "Ana", "text": "A2", "also_said": 0},
                ],
            },
            {
                "id": board.item("A1"),
                "title": "A1",
                "pieces": [{"id": note_id("A1"), "speaker": "Ana", "text": "A1", "also_said": 0}],
            },
        ],
    }
    text = json.dumps(screen)
    assert "SECRET" not in text
    assert "C1" not in text


# Fixed on advance


def test_advancing_fixes_the_board_and_closes_open_questions(board):
    board.ask(note_id("B1"), "Why?")
    board.ask(note_id("A1"), "Answered?")
    answer(board.ana, Question.objects.get(text="Answered?").id, "Yes")
    advance_to(board.console, board.press_day, "07")
    assert list(Question.objects.order_by("id").values_list("closed", flat=True)) == [True, False]
    version = board.version()
    assert board.merge("B1", "A1", version=version).status_code == 409
    assert board.split("A1", version=version).status_code == 409
    assert board.retitle(board.item("B1"), "Late", version=version).status_code == 409
    assert board.ask(note_id("B1"), "Another?").status_code == 409
    late = answer(board.ben, Question.objects.get(text="Why?").id, "Because")
    assert late.status_code == 409
    assert late.json()["error"] == "The board is fixed. Your answer wasn't sent."
    assert board.ben.get("/api/phone/").json()["question"] is None
    assert board.grouping() == [["B1"], ["A1"], ["A2"]]
    assert board.version() == version


def test_closing_questions_is_in_the_same_transaction_as_the_advance(board, monkeypatch):
    board.ask(note_id("B1"), "Why?")

    def fail(_questions):
        raise RuntimeError("closing failed")

    monkeypatch.setattr(lifecycle, "_close_questions", fail)
    with pytest.raises(RuntimeError):
        post(board.console, f"{base(board.press_day)}/advance/", {"phase": "06b"})
    assert Session.objects.get().phase == "06b"


def test_board_writes_before_06b_are_refused(console, press_day, clock):
    room = Room(console, press_day)
    advance_to(room.console, room.press_day, "05")
    share(room.ben, note_id("B1"), room.turn())
    url = f"{base(room.press_day)}/board/split/"
    assert post(room.console, url, {"version": 0, "piece": note_id("B1")}).status_code == 409
    url = f"{base(room.press_day)}/board/questions/"
    assert post(room.console, url, {"piece": note_id("B1"), "question": "Why?"}).status_code == 409


# Signed out, another facilitator, CSRF


def board_endpoints(press_day: dict) -> list[tuple[str, str]]:
    return [
        ("post", f"{base(press_day)}/board/merge/"),
        ("post", f"{base(press_day)}/board/split/"),
        ("patch", f"{base(press_day)}/board/items/1/"),
        ("post", f"{base(press_day)}/board/questions/"),
    ]


def send(client: Client, method: str, url: str, payload: dict):
    if method == "patch":
        return client.patch(url, data=json.dumps(payload), content_type="application/json")
    return post(client, url, payload)


def test_the_board_endpoints_need_the_facilitator(board):
    other = facilitator_client("subeditor")
    payload = {"version": 0, "items": [1, 2], "piece": note_id("B1"), "question": "Why?"}
    for method, url in board_endpoints(board.press_day):
        assert send(Client(), method, url, payload).status_code == 401, url
        assert send(other, method, url, payload).status_code == 404, url
    assert board.version() == 0
    assert not Question.objects.exists()


def test_the_board_writes_and_answers_need_a_csrf_token(board):
    board.ask(note_id("B1"), "Why?")
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    payload = {"version": 0, "items": [1, 2], "piece": note_id("B1"), "question": "Why?"}
    for method, url in board_endpoints(board.press_day):
        assert send(strict, method, url, payload).status_code == 403, url
    phone = Client(enforce_csrf_checks=True)
    phone.cookies = board.ben.cookies
    assert answer(phone, Question.objects.get().id, "Because").status_code == 403
    assert not Question.objects.get().answered
    assert Question.objects.count() == 1
