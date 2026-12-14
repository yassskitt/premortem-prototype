import pytest
from django.test import Client

from .conftest import advance_to, forget_the_rejoin_code, join, post, rejoin, seal
from .models import Contributor, Seat
from .views import lifecycle

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("seat_ids_differ")]


def issue_rejoin_code(console: Client, press_day: dict, contributor_id: int):
    url = f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/rejoin-code/"
    return post(console, url)


def test_the_rejoin_code_is_only_in_the_contributors_own_phone_state(
    console, press_day, ana_with_code
):
    phone, code = ana_with_code
    ben = Client()
    join(ben, press_day["join_code"], "Ben")
    assert phone.get("/api/phone/").json()["rejoin_code"] == code
    assert code not in ben.get("/api/phone/").content.decode()
    assert code not in console.get(f"/api/press-days/{press_day['id']}/").content.decode()
    assert code not in Client().get(f"/api{press_day['screen_url']}").content.decode()


def test_a_taken_email_without_a_code_asks_for_one(press_day, ana_with_code):
    response = join(Client(), press_day["join_code"], "Someone", email="  ANA@Example.com ")
    assert response.status_code == 400
    assert response.json() == {
        "error": "That email already has a place here. If it's yours, enter your rejoin code.",
        "needs_rejoin_code": True,
    }
    assert Contributor.objects.count() == 1


def test_a_wrong_code_is_refused_and_counted(press_day, ana_with_code):
    response = rejoin(Client(), press_day, "Ana", "ZZZZZZ")
    assert response.status_code == 400
    assert response.json() == {"error": "That rejoin code doesn't match."}
    assert Seat.objects.get().wrong_rejoin_codes == 1


def test_a_code_with_an_email_nobody_has_is_refused_rather_than_joining(press_day, ana_with_code):
    _, code = ana_with_code
    response = rejoin(Client(), press_day, "Anna", code)
    assert response.status_code == 400
    assert response.json() == {"error": "Nobody here has that email"}
    assert Contributor.objects.count() == 1


@pytest.mark.parametrize("code", [7, ["ABC234"], {"code": "ABC234"}, True])
def test_a_rejoin_code_that_is_not_text_is_refused(press_day, ana_with_code, code):
    assert rejoin(Client(), press_day, "Ana", code).status_code == 400
    assert Seat.objects.get().wrong_rejoin_codes == 0


def test_a_blank_rejoin_code_is_no_code_so_a_new_name_still_joins(press_day):
    assert rejoin(Client(), press_day, "Ana", "  ").status_code == 201


def test_the_right_code_moves_the_place_to_this_browser(console, press_day, ana_with_code):
    old_phone, code = ana_with_code
    advance_to(console, press_day, "04")
    new_phone = Client()

    response = rejoin(new_phone, press_day, " ana ", code.lower())
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Ana"
    assert body["phase"] == {"code": "04", "name": "Off the record"}
    assert body["rejoin_code"] != code
    assert Contributor.objects.count() == 1
    assert new_phone.get("/api/phone/").json() == body

    # The browser that held the place holds nothing now, and can't get it back without the code.
    assert old_phone.get("/api/phone/").json() == {"moved": True}
    taken = join(old_phone, press_day["join_code"], "Ana")
    assert taken.status_code == 400
    assert "rejoin_code" not in taken.json()
    assert rejoin(old_phone, press_day, "Ana", code).status_code == 400
    assert new_phone.get("/api/phone/").json()["rejoin_code"] == body["rejoin_code"]

    # Like any other browser, it can take the place back with the current code.
    back = rejoin(old_phone, press_day, "Ana", body["rejoin_code"])
    assert back.status_code == 200
    assert new_phone.get("/api/phone/").json() == {"moved": True}


def test_a_rejoin_code_works_once(press_day, ana_with_code):
    _, code = ana_with_code
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200
    assert rejoin(Client(), press_day, "Ana", code).status_code == 400


def test_rejoining_works_at_the_last_phase(console, press_day, ana_with_code):
    _, code = ana_with_code
    advance_to(console, press_day, "10")
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200
    assert join(Client(), press_day["join_code"], "Ben").status_code == 409


def test_of_two_browsers_sending_the_right_code_at_once_one_gets_the_place(
    monkeypatch, press_day, ana_with_code
):
    _, code = ana_with_code
    real_new_rejoin_code = lifecycle.new_rejoin_code

    def other_browser_rejoins_first():
        Seat.objects.update(rejoin_code="OTHER2")
        return real_new_rejoin_code()

    monkeypatch.setattr(lifecycle, "new_rejoin_code", other_browser_rejoins_first)
    late = Client()
    response = rejoin(late, press_day, "Ana", code)
    assert response.status_code == 400
    assert Seat.objects.get().rejoin_code == "OTHER2"
    assert late.get("/api/phone/").status_code == 404


def test_a_removed_browser_is_refused_before_its_code_is_checked(console, press_day, ana_with_code):
    phone, _ = ana_with_code
    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/")
    other = "another.ana@example.com"
    join(Client(), press_day["join_code"], "Ana", email=other)
    refused = join(phone, press_day["join_code"], "Ana", email=other, rejoin_code="ZZZZZZ")
    assert refused.status_code == 403
    assert Seat.objects.get(contributor__removed=False).wrong_rejoin_codes == 0


def lock(press_day: dict) -> None:
    for _ in range(5):
        assert rejoin(Client(), press_day, "Ana", "ZZZZZZ").status_code == 400


def test_five_wrong_codes_lock_the_place_even_against_the_right_code(
    console, press_day, ana_with_code
):
    phone, code = ana_with_code
    lock(press_day)
    refused = rejoin(Client(), press_day, "Ana", code)
    assert refused.status_code == 409
    assert refused.json() == {"error": "Ask the facilitator for a new rejoin code"}
    # A taken name without a code is still asked for one, and the holder keeps the place.
    assert join(Client(), press_day["join_code"], "Ana").status_code == 400
    assert phone.get("/api/phone/").json()["name"] == "Ana"
    contributors = console.get(f"/api/press-days/{press_day['id']}/").json()["contributors"]
    assert [c["locked"] for c in contributors] == [True]


def test_four_wrong_codes_do_not_lock_the_place(press_day, ana_with_code):
    _, code = ana_with_code
    for _ in range(4):
        rejoin(Client(), press_day, "Ana", "ZZZZZZ")
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200


def test_a_new_rejoin_code_unlocks_and_cuts_off_the_holder(console, press_day, ana_with_code):
    phone, old_code = ana_with_code
    contributor_id = Contributor.objects.get().id
    lock(press_day)

    response = issue_rejoin_code(console, press_day, contributor_id)
    assert response.status_code == 200
    body = response.json()
    issued = body["issued_rejoin_code"]
    assert issued["name"] == "Ana"
    assert issued["code"] != old_code
    assert body["contributors"][0]["locked"] is False
    # Shown once: the console's own state never carries it.
    state = console.get(f"/api/press-days/{press_day['id']}/").content.decode()
    assert issued["code"] not in state

    assert phone.get("/api/phone/").json() == {"moved": True}
    assert rejoin(Client(), press_day, "Ana", old_code).status_code == 400
    new_phone = Client()
    assert rejoin(new_phone, press_day, "Ana", issued["code"]).status_code == 200
    assert new_phone.get("/api/phone/").json()["name"] == "Ana"


def test_a_new_rejoin_code_for_a_removed_contributor_is_not_found(
    console, press_day, ana_with_code
):
    contributor_id = Contributor.objects.get().id
    post(console, f"/api/press-days/{press_day['id']}/contributors/{contributor_id}/remove/")
    assert issue_rejoin_code(console, press_day, contributor_id).status_code == 404


def test_a_session_without_a_code_is_cut_off_from_a_place_taken_since(press_day, ana_with_code):
    phone, _ = ana_with_code
    forget_the_rejoin_code(phone)
    assert phone.get("/api/phone/").json() == {"moved": True}


def test_a_rejoin_code_with_other_characters_is_just_wrong(press_day, ana_with_code):
    response = rejoin(Client(), press_day, "Ana", "ÄBC234")
    assert response.status_code == 400
    assert Seat.objects.get().wrong_rejoin_codes == 1


def test_a_browser_cut_off_by_a_rejoin_cannot_write(press_day, ana):
    code = ana.get("/api/phone/").json()["rejoin_code"]
    assert rejoin(Client(), press_day, "Ana", code).status_code == 200
    assert seal(ana, {"confidence": 30}).status_code == 404
    assert Seat.objects.get().confidence is None
