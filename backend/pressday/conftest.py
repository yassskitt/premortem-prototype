from datetime import UTC, datetime, timedelta
from unittest import mock

import pytest

from .test_api import VALID, facilitator_client, post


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
