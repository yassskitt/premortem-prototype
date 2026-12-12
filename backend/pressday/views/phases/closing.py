from decimal import ROUND_HALF_UP, Decimal

from ...models import PressDay, Seat

# A room total is shown only over at least this many people, so it can't expose one answer.
MIN_FOR_TOTAL = 4


def _average(values: list[int]) -> str:
    """The mean to one decimal place, half up, as text, so no client re-rounds it."""
    mean = Decimal(sum(values)) / Decimal(len(values))
    return str(mean.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _totals(press_day: PressDay) -> dict:
    """The room totals, over everyone who answered, a contributor removed since included. A
    total over fewer than MIN_FOR_TOTAL people is None. Only those who answered the opening
    confidence can answer the closing one, so the confidence totals cover those who answered
    both."""
    everyone = list(Seat.objects.filter(session__press_day=press_day))
    both = [c for c in everyone if c.closing_confidence is not None]
    said = [c.said_everything for c in everyone if c.said_everything is not None]
    return {
        "confidence": {
            "before": _average([c.confidence for c in both]),
            "after": _average([c.closing_confidence for c in both]),
        }
        if len(both) >= MIN_FOR_TOTAL
        else None,
        "said_everything": {"yes": sum(said), "of": len(said)}
        if len(said) >= MIN_FOR_TOTAL
        else None,
    }
