from datetime import UTC, datetime, timedelta
from unittest import mock

import pytest
from django.db import connection

from .models import Seat
from .test_api import VALID, facilitator_client, post

# Far above any contributor id a test reaches, so a seat id sent where a contributor id belongs
# names nobody.
SEAT_ID_OFFSET = 10_000


@pytest.fixture
def console():
    return facilitator_client()


@pytest.fixture
def press_day(console) -> dict:
    return post(console, "/api/press-days/", VALID).json()


class Clock:
    """Django's clock, held still from when it is made until a test moves it."""

    def __init__(self) -> None:
        self.start = datetime.now(UTC)
        self.now = self.start

    def at(self, seconds: float) -> None:
        self.now = self.start + timedelta(seconds=seconds)


@pytest.fixture
def clock():
    held = Clock()
    with mock.patch("django.utils.timezone.now", side_effect=lambda: held.now):
        yield held


@pytest.fixture
def seat_ids_differ(db):
    """Starts the seat ids far from the contributor ids. Seats and contributors are created
    together, so their ids would otherwise match and a seat id in place of a contributor id
    would go unnoticed."""
    table = Seat._meta.db_table
    with connection.cursor() as cursor:
        cursor.execute(
            "UPDATE sqlite_sequence SET seq = %s WHERE name = %s", [SEAT_ID_OFFSET, table]
        )
        if cursor.rowcount == 0:
            cursor.execute(
                "INSERT INTO sqlite_sequence (name, seq) VALUES (%s, %s)", [table, SEAT_ID_OFFSET]
            )
