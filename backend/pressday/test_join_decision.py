from .views.joining import (
    EMAIL_TAKEN_ERROR,
    REMOVED_ERROR,
    AlreadyHere,
    Create,
    Member,
    Refuse,
    Rejoin,
    join_decision,
)

# Contributor ids and press day ids are kept apart, so a rule that mixes them up can't pass.
PRESS_DAY = 7
OTHER_PRESS_DAY = 8
ANA = Member(31, "Ana", "ana@example.com", removed=False)
BEN = Member(32, "Ben", "ben@example.com", removed=True)


def decide(**given):
    values = {
        "press_day_id": PRESS_DAY,
        "current_id": None,
        "removed_from": set(),
        "room": [ANA, BEN],
        "phase": "03",
        "name": "Cleo",
        "email": "cleo@example.com",
        "rejoin_code": None,
    }
    return join_decision(**{**values, **given})


def test_a_new_name_and_email_joins():
    assert decide() == Create()


def test_a_browser_removed_from_this_press_day_is_refused_before_it_remembers():
    assert decide(removed_from={PRESS_DAY}, current_id=ANA.id) == Refuse(403, REMOVED_ERROR)


def test_removal_from_another_press_day_does_not_refuse():
    assert decide(removed_from={OTHER_PRESS_DAY}) == Create()


def test_a_browser_already_in_the_room_is_already_here():
    assert decide(current_id=ANA.id, email=BEN.email) == AlreadyHere()


def test_a_browser_holding_a_place_elsewhere_is_not_already_here():
    assert decide(current_id=99) == Create()


def test_the_removed_email_is_refused_before_it_remembers():
    assert decide(email=BEN.email, rejoin_code="ABC") == Refuse(403, REMOVED_ERROR)


def test_a_rejoin_code_for_an_unknown_email_is_refused_before_it_remembers():
    assert decide(rejoin_code="ABC") == Refuse(400, "Nobody here has that email")


def test_a_taken_email_asks_for_the_rejoin_code_before_it_remembers():
    refusal = decide(name="Someone", email=ANA.email)
    assert refusal == Refuse(400, EMAIL_TAKEN_ERROR, needs_rejoin_code=True)
    assert not refusal.remembers_removed


def test_a_taken_email_with_a_code_rejoins_that_contributor():
    assert decide(email=ANA.email, rejoin_code="ABC") == Rejoin(ANA.id)


def test_a_finished_press_day_still_lets_a_place_rejoin():
    assert decide(email=ANA.email, rejoin_code="ABC", phase="10") == Rejoin(ANA.id)


def test_a_name_clash_is_refused_after_it_remembers():
    refusal = decide(name="ana")
    assert refusal == Refuse(
        400, "Someone here already has that name. Add an initial.", remembers_removed=True
    )
    assert not refusal.needs_rejoin_code


def test_a_removed_contributors_name_is_free():
    assert decide(name="Ben") == Create()


def test_a_finished_press_day_is_refused_after_it_remembers():
    assert decide(phase="10") == Refuse(409, "This press day has finished.", remembers_removed=True)
