"""What printing keeps for the owner's debrief: who raised each top item, for a press day opened
from a pre-mortem, and how many notes came after Off the record's prompt."""

from datetime import date, timedelta

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client
from django.utils import timezone

from premortems.models import PreMortem

from .conftest import add, join, post, run_and_print
from .models import Ballot, BoardItem, EditionItem, Note, PressDay, Seat, Session, Vote
from .test_round import base, mark_owner, person

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def from_a_pre_mortem() -> None:
    """Links the press day to a pre-mortem, as one opened from it is."""
    owner = get_user_model().objects.create_user("dana@example.com", first_name="Dana")
    pre_mortem = PreMortem.objects.create(
        owner=owner,
        name="Launch",
        decision="Launch in April",
        success="",
        commitment_date=date(2027, 1, 15),
        edition_date=date(2027, 4, 1),
        status="approved",
        press_date=date(2026, 12, 3),
    )
    PressDay.objects.update(pre_mortem=pre_mortem)


def shares_into(name: str, text: str, item_piece: str) -> None:
    """`name` shared `text`, grouped on the board with the piece `item_piece`."""
    item = BoardItem.objects.get(pieces__text=item_piece)
    seat = Seat.objects.get(contributor__name=name)
    Note.objects.create(seat=seat, text=text, shared_at=timezone.now(), item=item)


def with_watch_item(by: str) -> None:
    """Adds an item W, a piece of `by`'s, with Ana's one vote: the watch list."""
    session = Session.objects.get()
    watch = BoardItem.objects.create(session=session, title="W")
    seat = Seat.objects.get(contributor__name=by)
    Note.objects.create(seat=seat, text="W1", shared_at=timezone.now(), item=watch)
    Vote.objects.create(
        ballot=Ballot.objects.get(seat__contributor__name="Ana"), item=watch, count=1
    )


def raised_by() -> dict[str, list[int]]:
    return {i.title: i.raised_by for i in EditionItem.objects.all()}


def ids(*names: str) -> list[int]:
    return [person(name).id for name in names]


# Who raised each top item


def test_print_keeps_the_authors_of_each_top_items_pieces_in_board_order(closing, clock):
    from_a_pre_mortem()
    closing.joins("Dee")
    clock.at(10)
    shares_into("Dee", "D1", "B1")
    clock.at(11)
    shares_into("Ana", "A3", "B1")
    clock.at(12)
    shares_into("Dee", "D2", "B1")
    # Dee wrote D1 before anyone else wrote anything; the board orders by sharing, not writing.
    Note.objects.filter(text="D1").update(created_at=clock.start - timedelta(seconds=100))
    with_watch_item("Ben")
    assert closing.print().status_code == 200
    # Cy marked C1 as already said against B1, so who added a +1 isn't kept.
    assert raised_by() == {
        "B1": ids("Ben", "Dee", "Ana"),
        "A1": ids("Ana"),
        "A2": ids("Ana"),
        "W": [],
    }
    assert EditionItem.objects.get(title="W").watch


def test_someone_removed_before_print_is_not_kept(closing, clock):
    from_a_pre_mortem()
    closing.joins("Dee")
    clock.at(10)
    shares_into("Dee", "D1", "B1")
    assert closing.remove("Dee").status_code == 200
    closing.print()
    assert raised_by()["B1"] == ids("Ben")


def test_two_people_with_the_same_name_are_kept_as_two(closing, clock):
    from_a_pre_mortem()
    closing.joins("Dee")
    # Joining refuses a name already in the room; only a rename in the database can do this.
    PressDay.objects.get().contributors.filter(name="Dee").update(name="Ben")
    clock.at(10)
    dee = PressDay.objects.get().contributors.order_by("id").last()
    Note.objects.create(
        seat=dee.seat,
        text="D1",
        shared_at=timezone.now(),
        item=BoardItem.objects.get(pieces__text="B1"),
    )
    closing.print()
    kept = raised_by()["B1"]
    assert len(kept) == 2
    assert kept[1] == dee.id


def test_a_press_day_made_by_hand_keeps_no_authors(closing):
    closing.print()
    assert set(map(len, raised_by().values())) == {0}


# Notes after the prompt


def written_at(clock, seconds: float, phone: Client, text: str) -> None:
    clock.at(seconds)
    assert add(phone, text).status_code == 201


def test_the_notes_after_the_prompt_are_counted_as_04_ends_and_printed(console, press_day, clock):
    ana, ben = Client(), Client()
    join(ana, press_day["join_code"], "Ana")
    join(ben, press_day["join_code"], "Ben")
    mark_owner(console, press_day, person("Ana").id)
    for phase in ["02", "03"]:
        post(console, f"{base(press_day)}/advance/", {"phase": phase})
    prompt = settings.WRITING_SECONDS - settings.WRITING_SECONDS // 2
    written_at(clock, prompt - 1, ana, "Before")
    written_at(clock, prompt, ana, "At the prompt")
    written_at(clock, prompt + 5, ben, "After")
    written_at(clock, prompt + 6, ben, "Deleted while writing")
    gone = Note.objects.get(text="Deleted while writing")
    assert ben.delete(f"/api/phone/notes/{gone.id}/").status_code == 200
    assert Session.objects.get().notes_after_prompt is None
    clock.at(settings.WRITING_SECONDS)
    assert post(console, f"{base(press_day)}/advance/", {"phase": "04"}).status_code == 200
    assert Session.objects.get().notes_after_prompt == 2
    # None was shared, so the sharing round deletes them all; the count stays.
    run_and_print(console, clock, press_day, settings.WRITING_SECONDS + 1)
    metrics = PressDay.objects.get().metrics["notes"]
    assert metrics["deleted_unshared"] == 3
    assert metrics["after_prompt"] == 2
