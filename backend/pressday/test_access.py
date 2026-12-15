"""Who may reach each route. The routes come from the URL config, so a route added later is swept
along with the rest."""

import pytest
from django.test import Client

from .conftest import (
    PASSWORD,
    VALID,
    WRITE_METHODS,
    advance_to,
    answers,
    api_routes,
    facilitator_client,
    join,
    let_in,
    phone_write_routes,
    post,
)
from .models import Contributor, Note, PressDay, Seat, Session
from .views.common import WAITING_ERROR

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def refused_by_all(client: Client, url: str, methods: list[str], status: int, error: str) -> bool:
    """The route takes at least one of `methods`, and refuses each one it takes the same way."""
    taken = answers(client, url, methods)
    return bool(taken) and all(
        (a.status_code, a.json().get("error")) == (status, error) for a in taken.values()
    )


def test_the_sweeps_reach_every_route():
    # A new route changes these counts, as a prompt to check that a sweep below covers it.
    assert len(api_routes("api/press-days/")) == 19
    assert len(phone_write_routes()) == 10


def test_signed_out_every_press_day_route_asks_to_sign_in(press_day):
    for url in api_routes("api/press-days/", press_day):
        assert refused_by_all(Client(), url, ["get", *WRITE_METHODS], 401, "sign in first"), url


def test_another_facilitators_press_day_is_not_found_on_any_route(press_day):
    join(Client(), press_day["join_code"], "Ana")
    ana = Contributor.objects.get()
    code_before = Seat.objects.get().rejoin_code
    other = facilitator_client("subeditor")
    for url in api_routes("api/press-days/<int:pk>/", press_day, other_id=ana.id):
        assert refused_by_all(other, url, ["get", *WRITE_METHODS], 404, "not found"), url
    assert Session.objects.get().phase == "02"
    assert not Contributor.objects.get().removed
    assert Seat.objects.get().rejoin_code == code_before
    assert PressDay.objects.get().printed_at is None


def test_a_browser_without_an_active_contributor_cannot_write_from_a_phone(
    console, press_day, clock
):
    ana = Client()
    join(ana, press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    post(ana, "/api/phone/notes/", {"text": "No budget"})
    note = Note.objects.get()
    contributor = Contributor.objects.get()
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor.id}/remove/")
    for phone in [Client(), ana]:
        for url in phone_write_routes(other_id=note.id):
            assert refused_by_all(phone, url, WRITE_METHODS, 404, "not joined"), url
    # The removed contributor's note stays until the sharing round ends.
    assert Note.objects.get().text == "No budget"


def test_every_phone_write_refuses_someone_waiting_to_be_let_in(console, press_day, clock):
    join(Client(), press_day["join_code"], "Ana")
    advance_to(console, press_day, "04")
    cy = Client()
    join(cy, press_day["join_code"], "Cy")
    for url in phone_write_routes():
        assert refused_by_all(cy, url, WRITE_METHODS, 409, WAITING_ERROR), url
    assert not Note.objects.exists()

    let_in(console, press_day, "Cy")
    assert post(cy, "/api/phone/notes/", {"text": "Nobody told me"}).status_code == 201


def test_every_api_write_needs_a_csrf_token(press_day):
    signed_in = Client(enforce_csrf_checks=True)
    signed_in.login(username="editor", password=PASSWORD)
    ana = Client()
    join(ana, press_day["join_code"], "Ana")
    phone = Client(enforce_csrf_checks=True)
    phone.cookies = ana.cookies
    # Signed out, the CSRF check answers before the sign-in check.
    signed_out = Client(enforce_csrf_checks=True)
    for url in api_routes("api/", press_day, other_id=Contributor.objects.get().id):
        for client in [signed_in, phone, signed_out]:
            for method in WRITE_METHODS:
                response = getattr(client, method)(url, data="{}", content_type="application/json")
                assert response.status_code == 403, (method, url)
                assert b"CSRF" in response.content, (method, url)
    assert PressDay.objects.count() == 1
    assert Session.objects.get().phase == "02"
    assert not Contributor.objects.get().removed


def test_with_a_csrf_token_a_write_goes_through(press_day):
    strict = Client(enforce_csrf_checks=True)
    strict.login(username="editor", password=PASSWORD)
    strict.get("/api/csrf/")
    token = strict.cookies["csrftoken"].value
    assert post(strict, "/api/press-days/", VALID, HTTP_X_CSRFTOKEN=token).status_code == 201
    payload = {"code": press_day["join_code"], "name": "Ben", "email": "ben@example.com"}
    assert post(strict, "/api/join/", payload, HTTP_X_CSRFTOKEN=token).status_code == 201
