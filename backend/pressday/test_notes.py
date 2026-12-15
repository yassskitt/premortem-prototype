import json

import pytest
from django.test import Client
from django.utils import timezone

from .conftest import add, advance_to, join, let_in, post, printed, refusals, texts
from .models import Contributor, Note, PressDay, Session
from .views import access, actions

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def seconds_left(client: Client, url: str) -> int | None:
    return client.get(url).json()["seconds_left"]


def test_advancing_into_04_starts_the_writing_time(writing, clock):
    assert Session.objects.get().writing_started_at == clock.start


@pytest.mark.parametrize(
    ("elapsed", "left"),
    [
        (0, 300),
        (0.6, 300),
        (1, 299),
        (150, 150),
        (299.2, 1),
        (299.6, 1),
        (300, 0),
        (301, 0),
        (9999, 0),
    ],
)
def test_every_state_endpoint_carries_the_time_left_rounded_up(
    console, writing, ana, clock, elapsed, left
):
    clock.at(elapsed)
    assert seconds_left(console, f"/api/press-days/{writing['id']}/") == left
    assert seconds_left(ana, "/api/phone/") == left
    assert seconds_left(Client(), f"/api{writing['screen_url']}") == left


@pytest.mark.parametrize("phase", ["02", "03", "05"])
def test_time_left_is_null_outside_04(console, press_day, ana, clock, phase):
    advance_to(console, press_day, phase)
    assert seconds_left(console, f"/api/press-days/{press_day['id']}/") is None
    assert seconds_left(ana, "/api/phone/") is None
    assert seconds_left(Client(), f"/api{press_day['screen_url']}") is None


@pytest.mark.parametrize(("elapsed", "allowed"), [(149, False), (150, True), (299.9, True)])
def test_04_may_end_early_only_from_the_prompt_on(console, writing, clock, elapsed, allowed):
    url = f"/api/press-days/{writing['id']}/advance/"
    ana_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{writing['id']}/owner/", {"contributor": ana_id})
    clock.at(elapsed)
    assert refusals(console, writing) == ([] if allowed else ["Writing time isn't over"])
    response = post(console, url, {"phase": "04"})
    if allowed:
        assert response.json()["phase"]["code"] == "05"
        assert Session.objects.get().turn_order == [ana_id]
    else:
        assert response.json() == {"error": "Writing time isn't over"}
        assert Session.objects.get().phase == "04"


def test_ending_04_early_still_needs_the_owner(console, writing, clock):
    clock.at(200)
    assert refusals(console, writing) == ["Mark the owner first"]
    refused = post(console, f"/api/press-days/{writing['id']}/advance/", {"phase": "04"})
    assert refused.json() == {"error": "Mark the owner first"}


def test_a_shorter_writing_time_counts_down_from_its_own_length(
    console, press_day, ana, clock, settings
):
    settings.WRITING_SECONDS = 60
    advance_to(console, press_day, "04")
    url = f"/api/press-days/{press_day['id']}/advance/"
    post(
        console,
        f"/api/press-days/{press_day['id']}/owner/",
        {"contributor": Contributor.objects.get().id},
    )
    assert seconds_left(ana, "/api/phone/") == 60

    clock.at(29.9)
    assert seconds_left(ana, "/api/phone/") == 31
    assert post(console, url, {"phase": "04"}).status_code == 409

    clock.at(30)
    assert seconds_left(ana, "/api/phone/") == 30
    assert post(console, url, {"phase": "04"}).json()["phase"]["code"] == "05"


@pytest.mark.parametrize(("writing_seconds", "prompt_at"), [(300, 150), (60, 30), (61, 30)])
def test_console_and_phone_carry_when_the_prompt_appears(
    console, press_day, ana, settings, writing_seconds, prompt_at
):
    settings.WRITING_SECONDS = writing_seconds
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    assert console_state["prompt_at_seconds_left"] == prompt_at
    assert ana.get("/api/phone/").json()["prompt_at_seconds_left"] == prompt_at


@pytest.mark.parametrize("phase", ["02", "03", "04", "printed"])
@pytest.mark.parametrize("writing_seconds", [300, 90])
def test_console_and_screen_carry_the_writing_time_and_the_phone_does_not(
    console, press_day, ana, settings, phase, writing_seconds
):
    settings.WRITING_SECONDS = writing_seconds
    if phase == "printed":
        printed(press_day)
    else:
        advance_to(console, press_day, phase)
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    screen_state = Client().get(f"/api{press_day['screen_url']}").json()
    assert console_state["writing_seconds"] == writing_seconds
    assert screen_state["writing_seconds"] == writing_seconds
    if phase != "printed":
        assert "writing_seconds" not in ana.get("/api/phone/").json()


def patch(phone: Client, note_id: int, payload: object):
    body = json.dumps(payload)
    return phone.patch(f"/api/phone/notes/{note_id}/", data=body, content_type="application/json")


def delete(phone: Client, note_id: int):
    return phone.delete(f"/api/phone/notes/{note_id}/")


def test_notes_are_added_newest_last(writing, ana, clock):
    first = add(ana, "  No budget  ")
    assert first.status_code == 201
    clock.at(10)
    add(ana, "We hired late")
    notes = ana.get("/api/phone/").json()["notes"]
    assert [n["text"] for n in notes] == ["No budget", "We hired late"]


def test_a_note_is_edited_and_deleted(writing, ana):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    edited = patch(ana, note_id, {"text": " Too little budget "})
    assert edited.status_code == 200
    assert edited.json()["notes"] == [
        {
            "id": note_id,
            "text": "Too little budget",
            "shared": False,
            "already_said": None,
            "since_prompt": False,
        }
    ]

    deleted = delete(ana, note_id)
    assert deleted.status_code == 200
    assert deleted.json()["notes"] == []
    assert Note.objects.count() == 0


@pytest.mark.parametrize("text", ["x" * 280, "😀" * 280, " " + "x" * 280 + "\n"])
def test_a_note_may_be_280_characters_after_trimming(writing, ana, text):
    assert add(ana, text).status_code == 201


@pytest.mark.parametrize("text", ["", "   \n", "x" * 281, "😀" * 281, None, 7, ["x"]])
def test_a_note_outside_1_to_280_characters_is_refused(writing, ana, text):
    assert add(ana, text).status_code == 400
    add(ana, "No budget")
    note_id = Note.objects.get().id
    assert patch(ana, note_id, {"text": text}).status_code == 400
    assert Note.objects.get().text == "No budget"


def test_a_note_body_must_be_an_object(writing, ana):
    assert post(ana, "/api/phone/notes/", ["No budget"]).status_code == 400


def test_another_contributors_note_or_an_unknown_one_is_not_found(console, writing, ana):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ben, "Ben's reason")
    bens = Note.objects.get().id
    assert patch(ana, bens, {"text": "Mine now"}).status_code == 404
    assert delete(ana, bens).status_code == 404
    assert patch(ana, bens + 1, {"text": "Mine now"}).status_code == 404
    assert Note.objects.get().text == "Ben's reason"


def writing_counts(console: Client, press_day: dict, ana: Client) -> dict:
    """What each surface says about the notes written since the prompt."""
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    return {
        "console": {c["name"]: c["notes_since_prompt"] for c in console_state["contributors"]},
        "screen": Client().get(f"/api{press_day['screen_url']}").json()["notes_so_far"],
        "phone": [n["since_prompt"] for n in ana.get("/api/phone/").json()["notes"]],
    }


def test_notes_count_as_since_the_prompt_from_the_moment_it_appears(console, writing, ana, clock):
    add(ana, "Before")
    clock.at(149)
    add(ana, "Just before")
    assert writing_counts(console, writing, ana) == {
        "console": {"Ana": 0},
        "screen": 2,
        "phone": [False, False],
    }
    clock.at(150)
    add(ana, "At the prompt")
    clock.at(200)
    add(ana, "After")
    assert writing_counts(console, writing, ana) == {
        "console": {"Ana": 2},
        "screen": 4,
        "phone": [False, False, True, True],
    }


def test_the_prompt_moment_follows_the_writing_time(console, press_day, ana, clock, settings):
    settings.WRITING_SECONDS = 61
    advance_to(console, press_day, "04")
    clock.at(30)
    add(ana, "Open")
    clock.at(31)
    add(ana, "Prompt")
    assert writing_counts(console, press_day, ana)["phone"] == [False, True]


def test_an_edited_note_keeps_its_group_and_a_deleted_one_leaves_both_counts(
    console, writing, ana, clock
):
    add(ana, "Before")
    before = Note.objects.get().id
    clock.at(200)
    add(ana, "After")
    after = Note.objects.get(text="After").id
    assert patch(ana, before, {"text": "Edited later"}).status_code == 200
    assert writing_counts(console, writing, ana)["phone"] == [False, True]
    delete(ana, after)
    assert writing_counts(console, writing, ana) == {
        "console": {"Ana": 0},
        "screen": 1,
        "phone": [False],
    }


def test_the_screen_counts_every_active_seats_notes_without_names(console, writing, ana, clock):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ana, "ANA-REASON")
    add(ben, "BEN-REASON")
    add(ben, "BEN-REASON-2")
    response = Client().get(f"/api{writing['screen_url']}")
    assert response.json()["notes_so_far"] == 3
    assert b"Ben" not in response.content and b"REASON" not in response.content
    ben_id = Contributor.objects.get(name="Ben").id
    post(console, f"/api/press-days/{writing['id']}/contributors/{ben_id}/remove/")
    assert writing_counts(console, writing, ana)["screen"] == 1


@pytest.mark.parametrize("phase", ["02", "03", "05", "printed"])
def test_since_prompt_counts_are_null_outside_live_writing(console, press_day, ana, phase):
    if phase == "printed":
        printed(press_day)
    else:
        advance_to(console, press_day, phase)
    console_state = console.get(f"/api/press-days/{press_day['id']}/").json()
    screen_state = Client().get(f"/api{press_day['screen_url']}").json()
    assert [c["notes_since_prompt"] for c in console_state["contributors"]] == [None]
    assert screen_state["notes_so_far"] is None
    assert screen_state["prompt_at_seconds_left"] == 150


def test_notes_keep_since_prompt_on_the_phone_after_writing(console, writing, ana, clock):
    add(ana, "Before")
    clock.at(200)
    add(ana, "After")
    clock.at(300)
    advance_to(console, writing, "05")
    assert writing_counts(console, writing, ana)["phone"] == [False, True]


@pytest.mark.parametrize("phase", ["02", "03"])
def test_notes_cannot_be_written_before_04(console, press_day, ana, phase):
    advance_to(console, press_day, phase)
    assert add(ana, "No budget").status_code == 409
    assert Note.objects.count() == 0


def test_every_note_write_is_refused_once_writing_has_closed(writing, ana, clock):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    clock.at(300)
    for response in (add(ana, "Late"), patch(ana, note_id, {"text": "Late"}), delete(ana, note_id)):
        assert response.status_code == 409
        assert response.json() == {"error": "Writing time is over"}
    assert [n.text for n in Note.objects.all()] == ["No budget"]


def test_notes_cannot_be_written_after_04(console, writing, ana, clock):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    clock.at(300)
    advance_to(console, writing, "05")
    assert add(ana, "Late").status_code == 409
    assert patch(ana, note_id, {"text": "Late"}).status_code == 409
    assert delete(ana, note_id).status_code == 409


def test_bad_input_is_refused_before_closed_time(writing, ana, clock):
    clock.at(300)
    assert add(ana, "").status_code == 400


def test_a_late_joiner_in_04_writes_until_time_is_up(console, writing, clock):
    clock.at(200)
    cy = Client()
    join(cy, writing["join_code"], "Cy")
    let_in(console, writing, "Cy")
    assert add(cy, "Nobody told me").status_code == 201
    assert cy.get("/api/phone/").json()["seconds_left"] == 100


def move(phone: Client, note_id: int, payload: object):
    return post(phone, f"/api/phone/notes/{note_id}/position/", payload)


@pytest.mark.parametrize(
    ("index", "position", "expected"),
    [
        (2, 1, ["Three", "One", "Two"]),
        (0, 3, ["Two", "Three", "One"]),
        (1, 2, ["One", "Two", "Three"]),
        (0, 1, ["One", "Two", "Three"]),
    ],
)
def test_a_note_moves_to_the_place_asked(ana, three_notes, index, position, expected):
    moved = move(ana, three_notes[index], {"position": position})
    assert moved.status_code == 200
    assert [n["text"] for n in moved.json()["notes"]] == expected
    assert texts(ana) == expected


def test_a_new_note_lands_last_after_a_move(ana, three_notes, clock):
    move(ana, three_notes[2], {"position": 1})
    clock.at(10)
    add(ana, "Four")
    assert texts(ana) == ["Three", "One", "Two", "Four"]


def test_a_deleted_notes_gap_closes_at_the_next_move(ana, three_notes):
    delete(ana, three_notes[0])
    assert texts(ana) == ["Two", "Three"]
    move(ana, three_notes[2], {"position": 1})
    assert texts(ana) == ["Three", "Two"]
    assert sorted(Note.objects.values_list("position", flat=True)) == [1, 2]


@pytest.mark.parametrize(
    "payload",
    [
        ["position", 1],
        {},
        {"position": True},
        {"position": 2.0},
        {"position": "2"},
        {"position": None},
        {"position": 0},
        {"position": -1},
        {"position": 4},
    ],
)
def test_a_position_outside_1_to_the_note_count_is_refused(ana, three_notes, payload):
    refused = move(ana, three_notes[0], payload)
    assert refused.status_code == 400
    assert refused.json() == {
        "error": "position must be a whole number from 1 to the number of your notes"
    }
    assert texts(ana) == ["One", "Two", "Three"]


def test_another_contributors_note_cannot_be_moved(console, writing, ana, three_notes):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ben, "Ben's reason")
    bens = Note.objects.get(text="Ben's reason").id
    assert move(ana, bens, {"position": 1}).status_code == 404
    assert move(ana, max(three_notes) + 100, {"position": 1}).status_code == 404


def test_a_move_is_refused_once_writing_has_closed(ana, three_notes, clock):
    clock.at(300)
    refused = move(ana, three_notes[2], {"position": 1})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Writing time is over"}
    assert texts(ana) == ["One", "Two", "Three"]


def test_a_move_is_refused_after_04(console, writing, ana, three_notes, clock):
    clock.at(300)
    advance_to(console, writing, "05")
    assert move(ana, three_notes[2], {"position": 1}).status_code == 409


def test_a_move_that_loses_the_race_with_printing_is_refused(
    writing, ana, three_notes, monkeypatch
):
    real = actions.json_object

    def printed_meanwhile(request):
        PressDay.objects.filter(pk=writing["id"]).update(printed_at=timezone.now())
        Session.objects.filter(press_day_id=writing["id"]).delete()
        return real(request)

    monkeypatch.setattr(actions, "json_object", printed_meanwhile)
    refused = move(ana, three_notes[2], {"position": 1})
    assert refused.status_code == 409
    assert refused.json() == {"error": "The edition has printed."}


def test_a_move_that_loses_the_race_with_time_up_is_refused(ana, three_notes, clock, monkeypatch):
    real = actions.json_object

    def time_up_meanwhile(request):
        clock.at(300)
        return real(request)

    monkeypatch.setattr(actions, "json_object", time_up_meanwhile)
    assert move(ana, three_notes[2], {"position": 1}).status_code == 409
    monkeypatch.undo()
    assert texts(ana) == ["One", "Two", "Three"]


def test_a_move_that_loses_the_race_with_the_end_of_04_is_refused(
    writing, ana, three_notes, monkeypatch
):
    real = actions.json_object

    def advanced_meanwhile(request):
        Session.objects.filter(press_day_id=writing["id"]).update(phase="05")
        return real(request)

    monkeypatch.setattr(actions, "json_object", advanced_meanwhile)
    refused = move(ana, three_notes[2], {"position": 1})
    assert refused.status_code == 409
    assert refused.json() == {"error": "Writing time is over"}
    monkeypatch.undo()
    assert [n.position for n in Note.objects.order_by("id")] == [1, 2, 3]


@pytest.mark.parametrize("write", ["add", "edit", "delete"])
def test_a_note_write_that_loses_the_race_with_an_early_advance_is_refused(
    writing, ana, clock, monkeypatch, write
):
    add(ana, "No budget")
    note_id = Note.objects.get().id
    real = access._waiting

    def advanced_meanwhile(contributor):
        Session.objects.filter(press_day_id=writing["id"]).update(phase="05")
        return real(contributor)

    monkeypatch.setattr(access, "_waiting", advanced_meanwhile)
    clock.at(200)
    sent = {
        "add": lambda: add(ana, "Late"),
        "edit": lambda: patch(ana, note_id, {"text": "Late"}),
        "delete": lambda: delete(ana, note_id),
    }[write]()
    assert sent.status_code == 409
    assert sent.json() == {"error": "Writing time is over"}
    assert [n.text for n in Note.objects.all()] == ["No budget"]


def test_a_note_added_after_an_early_advance_is_refused(console, writing, ana, clock):
    post(
        console,
        f"/api/press-days/{writing['id']}/owner/",
        {"contributor": Contributor.objects.get().id},
    )
    clock.at(200)
    post(console, f"/api/press-days/{writing['id']}/advance/", {"phase": "04"})
    refused = add(ana, "Late")
    assert refused.status_code == 409
    assert refused.json() == {"error": "Writing time is over"}
    assert Note.objects.count() == 0


def test_the_phone_state_gives_no_position(ana, three_notes):
    for n in ana.get("/api/phone/").json()["notes"]:
        assert set(n) == {"id", "text", "shared", "already_said", "since_prompt"}


def test_two_tabs_on_one_phone_each_add_their_note(writing, ana):
    tab = Client()
    tab.cookies = ana.cookies
    add(ana, "From the first tab")
    add(tab, "From the second tab")
    texts = [n["text"] for n in ana.get("/api/phone/").json()["notes"]]
    assert texts == ["From the first tab", "From the second tab"]


def test_the_console_counts_notes_per_contributor(console, writing, ana):
    ben = Client()
    join(ben, writing["join_code"], "Ben")
    let_in(console, writing, "Ben")
    add(ana, "One")
    add(ana, "Two")
    add(ben, "Three")
    contributors = console.get(f"/api/press-days/{writing['id']}/").json()["contributors"]
    assert {c["name"]: c["notes"] for c in contributors} == {"Ana": 2, "Ben": 1}


def test_a_phone_that_reloads_in_04_gets_its_notes_and_time_left(writing, ana, clock):
    add(ana, "No budget")
    clock.at(90)
    again = Client()
    again.cookies = ana.cookies
    state = again.get("/api/phone/").json()
    assert [n["text"] for n in state["notes"]] == ["No budget"]
    assert state["seconds_left"] == 210
