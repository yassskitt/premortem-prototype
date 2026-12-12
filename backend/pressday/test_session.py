"""The live session's rows: what deleting a session removes, and what is created with it."""

from datetime import date
from unittest import mock

import pytest
from django.contrib.auth import get_user_model
from django.test import Client

from .models import (
    Ballot,
    BoardItem,
    Contributor,
    Note,
    OwnerReply,
    PressDay,
    Question,
    Seat,
    Session,
    Vote,
)
from .test_api import VALID, join, post

pytestmark = pytest.mark.django_db


class Refused(Exception):
    pass


def test_deleting_a_session_leaves_only_the_press_day_and_its_contributors():
    facilitator = get_user_model().objects.create_user("editor", password="unused password")
    press_day = PressDay.objects.create(
        facilitator=facilitator,
        decision_name="Launch in April",
        edition_date=date(2027, 4, 1),
        story="We ship.",
        screen_token="tok",
    )
    session = Session.objects.create(press_day=press_day, join_code="ABC234")
    ana = Contributor.objects.create(press_day=press_day, name="Ana", joined_phase="02")
    seat = Seat.objects.create(contributor=ana, session=session, rejoin_code="XYZ789")
    item = BoardItem.objects.create(session=session, title="Too soon")
    piece = Note.objects.create(seat=seat, text="Too soon", item=item)
    Question.objects.create(piece=piece, text="Why?")
    Vote.objects.create(ballot=Ballot.objects.create(seat=seat), item=item, count=2)
    OwnerReply.objects.create(session=session, speaker_name="Ana")

    session.delete()

    for live in (Session, Seat, Note, Question, BoardItem, Ballot, Vote, OwnerReply):
        assert not live.objects.exists(), live.__name__
    assert PressDay.objects.get() == press_day
    assert Contributor.objects.get() == ana


def test_a_press_day_is_not_created_without_its_session(console):
    with (
        mock.patch.object(Session.objects, "create", side_effect=Refused),
        pytest.raises(Refused),
    ):
        post(console, "/api/press-days/", VALID)
    assert not PressDay.objects.exists()


def test_a_contributor_is_not_created_without_their_seat(press_day):
    with (
        mock.patch.object(Seat.objects, "create", side_effect=Refused),
        pytest.raises(Refused),
    ):
        join(Client(), press_day["join_code"], "Ana")
    assert not Contributor.objects.exists()
