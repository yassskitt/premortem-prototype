from collections.abc import Callable
from datetime import datetime, timedelta
from itertools import takewhile

from django.conf import settings
from django.db.models import Count, Prefetch, Q

from config.tunnel import public_url

from ..models import (
    FIRST_PHASE,
    PHASES,
    Ballot,
    BoardItem,
    Contributor,
    EditionItem,
    Note,
    PressDay,
    Question,
    Seat,
    next_phase,
)
from .common import (
    BOARD_PHASE,
    CLOSING_PHASE,
    CORRECTION_PHASE,
    VOTING_PHASE,
    WRITING_PHASE,
    _active,
    _in_room,
    _over_time,
    _phase,
    _phase_clock,
    _phase_code,
    _prompt_at_seconds_left,
    _reached,
    _seconds_left,
    _waiting,
)
from .joining import is_listed, is_owners_email
from .phases.advance import advance_refusals
from .phases.board import _board_items
from .phases.closing import _said_count
from .phases.correction import _missing, _top_items, _watch_items, _working_item
from .phases.round import _pieces, _speaker_id, _turn_order
from .phases.vote import (
    _ballots,
    _item_votes,
    _owing,
    _places,
    _revote_counts,
    _revote_open,
    _revote_owing,
    _revotes,
    _standing,
    _tie,
    _votes_due,
)


def _round(press_day: PressDay, surface: str) -> dict | None:
    """The sharing round as `surface` ("console", "screen" or "phone") may see it; None before
    05. Shared pieces and notes marked already said are on the record, by name."""
    if press_day.printed_at is not None:
        return None
    session = press_day.session
    if session.pass_number == 0:
        return None
    everyone = {c.id: c for c in press_day.contributors.all()}
    speaker_id = _speaker_id(session)
    pieces = _pieces(press_day).select_related("seat__contributor").order_by("shared_at", "id")
    pieces = pieces.prefetch_related("also_said__seat__contributor")

    def piece(p: Note) -> dict:
        shown = {"id": p.id, "speaker": p.seat.contributor.name, "text": p.text}
        also = list(p.also_said.all())
        if surface == "console":
            shown["also_said"] = [{"name": n.seat.contributor.name, "text": n.text} for n in also]
        elif surface == "screen":
            shown["also_said"] = len(also)
        else:
            shown["speaker_id"] = p.seat.contributor_id
        return shown

    order = [
        {"id": i, "name": everyone[i].name, "owner": i == press_day.owner_id}
        for i in session.turn_order
        if not everyone[i].removed
    ]
    shown = {
        "order": order,
        "speaker": None
        if speaker_id is None
        else {"id": speaker_id, "name": everyone[speaker_id].name},
        "pass": session.pass_number,
        "turn": session.turn_number,
        "chosen": session.turn_chosen,
        "piece": session.current_piece_id,
        "over": speaker_id is None,
        "pieces": [piece(p) for p in pieces],
    }
    if surface == "console":
        ends_at = len(order) if session.round_ends_at is None else session.round_ends_at
        # A pass counted before its maker was removed can leave the count past N until Next.
        shown["passes_in_a_row"] = min(session.passes_in_a_row, ends_at)
        shown["round_ends_at"] = ends_at
        shown["last_pass"] = session.last_pass
    return shown


def _board(press_day: PressDay, surface: str) -> dict | None:
    """The group board as `surface` ("console" or "screen") may see it; None before 06b and
    once printed."""
    if press_day.printed_at is not None or not _reached(press_day, BOARD_PHASE):
        return None
    pieces = Note.objects.select_related("seat__contributor").order_by("shared_at", "id")
    pieces = pieces.prefetch_related("also_said__seat__contributor")
    if surface == "console":
        pieces = pieces.prefetch_related("questions")
    items = _board_items(press_day).prefetch_related(Prefetch("pieces", queryset=pieces))

    def piece(p: Note) -> dict:
        also = list(p.also_said.all())
        shown = {"id": p.id, "speaker": p.seat.contributor.name, "text": p.text}
        if surface == "console":
            shown["also_said"] = [{"name": n.seat.contributor.name, "text": n.text} for n in also]
            shown["questions"] = [
                {
                    "id": q.id,
                    "text": q.text,
                    "answer": None if q.aloud or not q.answered else q.answer,
                    "aloud": q.aloud,
                    "closed": q.closed,
                }
                for q in p.questions.all()
            ]
        else:
            shown["also_said"] = len(also)
        return shown

    return {
        "version": press_day.session.board_version,
        "items": [
            {"id": i.id, "title": i.title, "pieces": [piece(p) for p in i.pieces.all()]}
            for i in items
        ],
    }


def _vote(press_day: PressDay, surface: str, contributor: Contributor | None = None) -> dict | None:
    """Choosing the lead as `surface` ("console", "screen" or "phone") may see it; None before
    07. Until the reveal no surface gets a total: only how many have voted, and on a phone its
    own votes. None once printed."""
    if press_day.printed_at is not None or not _reached(press_day, VOTING_PHASE):
        return None
    session = press_day.session
    ballots = _ballots(press_day)
    cast = len(ballots)
    items = list(_board_items(press_day))
    shown: dict = {
        "due": _votes_due(len(items)),
        "in": cast,
        "of": cast + _owing(press_day).count(),
        "revealed": session.revealed,
        "results": None,
        "top": session.top_items,
    }
    if surface == "console":
        voters = ballots.select_related("seat__contributor")
        shown["voted"] = [b.seat.contributor.name for b in voters]
    if surface == "phone":
        shown["items"] = [{"id": i.id, "title": i.title} for i in items]
        ballot = Ballot.objects.filter(seat__contributor=contributor).first()
        shown["mine"] = (
            None
            if ballot is None
            else [{"item": v.item_id, "votes": v.count} for v in ballot.votes.order_by("id")]
        )
    shown["tie"] = _tie(press_day)
    shown["revote"] = _revote(press_day, surface, contributor)
    shown["watch"] = [
        {"id": item.id, "rank": rank, "title": item.title}
        for rank, item, _votes in _watch_items(press_day)
    ]
    if session.revealed:
        ranked, _ = _standing(press_day)
        places = _places(press_day)
        undecided = session.top_items is None
        tied = {i for place in places if len(place) > 1 for i in place} if undecided else set()
        # The settled places first, in the order the tie-break or a revote gave them.
        settled = session.top_items
        if undecided:
            settled = [p[0] for p in takewhile(lambda place: len(place) == 1, places)]
        order = {item: place for place, item in enumerate(settled)}
        ranked.sort(key=lambda pair: order.get(pair[0].id, len(order)))
        shown["results"] = [
            {"id": i.id, "title": i.title, "votes": total, "tied": i.id in tied}
            for i, total in ranked
        ]
        if surface == "console" and undecided:
            shown["places"] = places
    return shown


def _revote(press_day: PressDay, surface: str, contributor: Contributor | None) -> dict | None:
    """The quick revote as `surface` may see it. The console has it once called, with the counts
    only once shown; the screen and phones only while it is open, as how many are in and, on a
    phone, the pair and its own choice."""
    session = press_day.session
    if session.revote_items is None or (surface != "console" and not _revote_open(session)):
        return None
    revotes = _revotes(press_day)
    if surface == "phone":
        titles = dict(session.board_items.values_list("id", "title"))
        mine = revotes.filter(seat__contributor=contributor).values_list("item", flat=True)
        return {
            "items": [{"id": i, "title": titles[i]} for i in session.revote_items],
            "mine": mine.first(),
        }
    cast = revotes.count()
    shown = {"in": cast, "of": cast + _revote_owing(press_day).count()}
    if surface == "console":
        counts = _revote_counts(press_day) if session.revote_shown else None
        shown |= {"items": session.revote_items, "shown": session.revote_shown, "counts": counts}
    return shown


def _watched(item_id: int, rank: int, title: str, sign: str, votes: int, surface: str) -> dict:
    """A watch-list item: a sign to watch and no fix or owner; only the console sees votes."""
    shown = {"id": item_id, "rank": rank, "title": title, "sign": sign}
    if surface == "console":
        shown["votes"] = votes
    return shown


def _correction(press_day: PressDay, surface: str) -> dict | None:
    """The top items with their fixes, owners and signs to watch, and the watch list; None
    before 08. The console also gets each owner's contributor id, to show who in the room was
    picked, and each item's votes. Once printed, the items are the edition's."""
    if press_day.printed_at is not None:
        printed = press_day.edition_items.all()
        return {
            "working": None,
            "items": [_edition_item(i, surface) for i in printed if not i.watch],
            "watch": [
                _watched(i.id, i.rank, i.title, i.sign, i.votes, surface)
                for i in printed
                if i.watch
            ],
        }
    if not _reached(press_day, CORRECTION_PHASE):
        return None
    votes = _item_votes(press_day) if surface == "console" else {}

    def item(i: BoardItem) -> dict:
        shown = {
            "id": i.id,
            "title": i.title,
            "pieces": [
                {"id": p.id, "speaker": p.seat.contributor.name, "text": p.text}
                for p in i.pieces.all()
            ],
            "fix": i.fix,
            "accepted": i.accepted,
            "owner": i.fix_owner_name,
            "sign": i.sign,
            "missing": _missing(i),
        }
        if surface == "console":
            shown["owner_id"] = i.fix_owner_id
            shown["votes"] = votes.get(i.id, 0)
        return shown

    return {
        "working": _working_item(press_day),
        "items": [item(i) for i in _top_items(press_day)],
        "watch": [
            _watched(i.id, rank, i.title, i.sign, total, surface)
            for rank, i, total in _watch_items(press_day)
        ],
    }


def _edition_item(item: EditionItem, surface: str) -> dict:
    """A printed item, in the shape of a correction item; its pieces are gone."""
    shown = {
        "id": item.id,
        "title": item.title,
        "pieces": [],
        "fix": item.fix,
        "accepted": item.accepted,
        "owner": item.owner_name,
        "sign": item.sign,
        "missing": [],
    }
    if surface == "console":
        shown |= {"owner_id": None, "votes": item.votes}
    return shown


def _closing(press_day: PressDay, surface: str, contributor: Contributor | None = None):
    """Corrected edition as `surface` may see it; None before 10. Before printing the console
    gets only how many have answered each question, and a phone only whether it has; nobody
    gets anyone's answer. From printing, every surface gets the call and the totals, and the
    counts and flags are null: the seats they came from are gone. The owner's name is kept
    with the call, and is null with no owner."""
    printed = press_day.printed_at is not None
    if not printed and not _reached(press_day, CLOSING_PHASE):
        return None
    shown: dict = {
        "printed": printed,
        "call": (press_day.owners_call or None) if printed else None,
        "totals": press_day.totals if printed else None,
        "owner_name": press_day.owner.name if printed and press_day.owner else None,
    }
    if printed:
        flags = {
            "console": ["confidence_in", "confidence_of", "said_in", "said_of", "call_made"],
            "phone": ["ask_confidence", "confidence_sealed", "said_sealed", "call_made"],
        }
        return shown | dict.fromkeys(flags.get(surface, []))
    if surface == "console":
        seats = Seat.objects.filter(session__press_day=press_day).select_related("contributor")
        everyone = list(seats)
        active = [s for s in everyone if not s.contributor.removed]
        confidence_in = sum(c.closing_confidence is not None for c in everyone)
        said_in, said_of = _said_count(press_day)
        shown |= {
            "confidence_in": confidence_in,
            "confidence_of": confidence_in
            + sum(c.confidence is not None and c.closing_confidence is None for c in active),
            "said_in": said_in,
            "said_of": said_of,
            "call_made": bool(press_day.owners_call),
        }
    if surface == "phone":
        is_owner = contributor.id == press_day.owner_id
        seat = contributor.seat
        shown |= {
            "ask_confidence": seat.confidence is not None,
            "confidence_sealed": seat.closing_confidence is not None,
            "said_sealed": seat.said_everything is not None,
            "call_made": bool(press_day.owners_call) if is_owner else None,
        }
    return shown


def _open_question(contributor: Contributor) -> dict | None:
    """The oldest question to this contributor still waiting for an answer."""
    question = (
        Question.objects.filter(piece__seat__contributor=contributor, answered=False, closed=False)
        .select_related("piece")
        .first()
    )
    if question is None:
        return None
    return {"id": question.id, "piece": question.piece.text, "text": question.text}


def _prompt_moment(press_day: PressDay) -> datetime:
    """The moment Off the record's prompt appears; a note written then or later is since the
    prompt. Writing must have started."""
    open_seconds = settings.WRITING_SECONDS - _prompt_at_seconds_left()
    return press_day.session.writing_started_at + timedelta(seconds=open_seconds)


def _writing_live(press_day: PressDay) -> bool:
    return _phase_code(press_day) == WRITING_PHASE


def _notes_written(contributor: Contributor, kept: int) -> int | None:
    """Notes written in Off the record: the `kept` ones and those deleted unshared at the end of
    the sharing round. None for someone who joined after it, who had no chance to write."""
    phases = list(PHASES)
    if phases.index(contributor.joined_phase) > phases.index(WRITING_PHASE):
        return None
    return kept + contributor.seat.deleted_notes


def _printed_at(press_day: PressDay) -> str | None:
    return None if press_day.printed_at is None else press_day.printed_at.isoformat()


def _ended_at(press_day: PressDay) -> str | None:
    return None if press_day.ended_at is None else press_day.ended_at.isoformat()


def _printed_contributors(press_day: PressDay) -> list[dict]:
    """Everyone who took part, removed or not; their seats, and what came from them, are gone."""
    return [
        {
            "id": c.id,
            "name": c.name,
            "email": c.email,
            "joined_late": c.joined_late,
            "removed": c.removed,
            "late_acknowledged": None,
            "locked": None,
            "owner": c.id == press_day.owner_id,
            "unlisted": False,
            "notes": None,
            "notes_written": None,
            "notes_since_prompt": None,
            "confidence_sealed": None,
        }
        for c in press_day.contributors.all()
    ]


def _confidence_count(active: list[Contributor]) -> tuple[int, int]:
    """How many of the active contributors who joined on time have sealed their confidence, and
    how many there are."""
    on_time = [c for c in active if c.joined_phase == FIRST_PHASE]
    return sum(c.seat.confidence is not None for c in on_time), len(on_time)


def _unlisted(press_day: PressDay) -> Callable[[Contributor], bool]:
    """Whether a contributor joined with the code without being on the owner's room list and
    the facilitator hasn't admitted them. The owner, marked or joined with the owner's account
    email, never is; nor is anyone in a press day not opened from a pre-mortem."""
    pre_mortem = press_day.pre_mortem
    if pre_mortem is None:
        return lambda _c: False
    room = list(pre_mortem.room.values_list("name", flat=True))
    username = pre_mortem.owner.get_username()
    return lambda c: (
        not (
            c.seat.admitted
            or c.id == press_day.owner_id
            or is_owners_email(c.email, username)
            or is_listed(c.name, room)
        )
    )


def _live_console(press_day: PressDay) -> dict:
    """The console's keys that come from the running session."""
    active = _active(press_day).select_related("seat").annotate(note_count=Count("seat__notes"))
    unlisted = _unlisted(press_day)
    writing = _writing_live(press_day)
    if writing:
        since = Q(seat__notes__created_at__gte=_prompt_moment(press_day))
        active = active.annotate(since_prompt=Count("seat__notes", filter=since))
    sealed, expected = _confidence_count(list(active))
    return {
        "join_code": press_day.session.join_code,
        "confidence_sealed": sealed,
        "confidence_expected": expected,
        "owner_replies": [
            {
                "id": r.id,
                "speaker": r.speaker_name or None,
                "at": r.at.isoformat(),
                "acknowledged": r.acknowledged,
            }
            for r in press_day.session.owner_replies.all()
        ],
        "contributors": [
            {
                "id": c.id,
                "name": c.name,
                "email": c.email,
                "joined_late": c.joined_late,
                "removed": False,
                "late_acknowledged": c.seat.late_acknowledged,
                "locked": c.seat.locked,
                "owner": c.id == press_day.owner_id,
                "unlisted": unlisted(c),
                "notes": c.note_count,
                "notes_written": _notes_written(c, c.note_count),
                "notes_since_prompt": c.since_prompt if writing else None,
                "confidence_sealed": c.seat.confidence is not None
                if c.joined_phase == FIRST_PHASE
                else None,
            }
            for c in active
        ],
    }


def _recognised_owner(press_day: PressDay) -> int | None:
    """The contributor who joined with the email of the account that prepared the pre-mortem;
    None for a press day not opened from one, or when they aren't in it."""
    if press_day.pre_mortem is None:
        return None
    username = press_day.pre_mortem.owner.get_username()
    return next((c.id for c in _active(press_day) if is_owners_email(c.email, username)), None)


def _console_state(press_day: PressDay) -> dict:
    if press_day.printed_at is None:
        live = _live_console(press_day)
    else:
        live = {
            "join_code": None,
            "confidence_sealed": None,
            "confidence_expected": None,
            "owner_replies": [],
            "contributors": _printed_contributors(press_day),
        }
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "success": press_day.success,
        "join_code": live["join_code"],
        "screen_url": f"/screen/{press_day.screen_token}/",
        "public_url": public_url(),
        "phase": _phase(_phase_code(press_day)),
        "phases": [_phase(code) for code in PHASES],
        "printed_at": _printed_at(press_day),
        "ended_at": _ended_at(press_day),
        "seconds_left": _seconds_left(press_day),
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "writing_seconds": settings.WRITING_SECONDS,
        "here": _in_room(press_day).count(),
        "confidence_sealed": live["confidence_sealed"],
        "confidence_expected": live["confidence_expected"],
        "over_time": _over_time(press_day),
        "phase_clock": _phase_clock(press_day),
        "round": _round(press_day, "console"),
        "board": _board(press_day, "console"),
        "vote": _vote(press_day, "console"),
        "correction": _correction(press_day, "console"),
        "closing": _closing(press_day, "console"),
        "metrics": press_day.metrics,
        "owner_replies": live["owner_replies"],
        "contributors": live["contributors"],
        "advance": _advance(press_day),
        "next_order": _next_order(press_day),
        "recognised_owner": _recognised_owner(press_day),
    }


def _next_order(press_day: PressDay) -> list[dict] | None:
    """Live in Off the record: who the sharing round would take, in order, if it started now."""
    if press_day.printed_at is not None or press_day.session.phase != WRITING_PHASE:
        return None
    ids = _turn_order(press_day)
    names = dict(_active(press_day).filter(pk__in=ids).values_list("id", "name"))
    return [{"id": i, "name": names[i], "owner": i == press_day.owner_id} for i in ids]


def _advance(press_day: PressDay) -> dict:
    """Whether the facilitator may move on from the live phase, and if not, why."""
    live = _phase_code(press_day)
    blocked_by = advance_refusals(press_day, live) if next_phase(live) else []
    return {"allowed": next_phase(live) is not None and not blocked_by, "blocked_by": blocked_by}


def _summary(press_day: PressDay) -> dict:
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "phase": _phase(_phase_code(press_day)),
        "printed_at": _printed_at(press_day),
    }


def _phone_confidence_count(press_day: PressDay) -> dict | None:
    """The room's count of sealed confidences, as the console has it, while it is asked."""
    if _phase_code(press_day) != FIRST_PHASE:
        return None
    sealed, expected = _confidence_count(list(_active(press_day).select_related("seat")))
    return {"in": sealed, "of": expected}


def _phone_notes(press_day: PressDay, seat: Seat) -> list[dict]:
    notes = list(seat.notes.order_by("position", "id"))
    if not notes:
        return []
    # Notes are only written once writing has started, so the prompt's moment exists.
    moment = _prompt_moment(press_day)
    return [
        {
            "id": n.id,
            "text": n.text,
            "shared": n.shared_at is not None,
            "already_said": n.already_said_id,
            "since_prompt": n.created_at >= moment,
        }
        for n in notes
    ]


def _owner_order(press_day: PressDay, contributor: Contributor) -> list[str] | None:
    """The room the owner planned, by name in its order, for the owner's welcome in 02; None for
    anyone else, at any other time, or for a press day not opened from a pre-mortem."""
    if press_day.pre_mortem is None or contributor.id != press_day.owner_id:
        return None
    if _phase_code(press_day) != FIRST_PHASE:
        return None
    return list(press_day.pre_mortem.room.order_by("position", "pk").values_list("name", flat=True))


def _plan_people(press_day: PressDay) -> dict:
    """Who owns the plan and who runs the session, by name, for a press day opened from a
    pre-mortem. The owner's name is the account's, whether or not they have joined."""
    if press_day.pre_mortem is None:
        return {"plan_owner_name": None, "facilitator_name": None}
    return {
        "plan_owner_name": press_day.pre_mortem.owner.first_name,
        "facilitator_name": press_day.facilitator_name,
    }


def _phone_state(contributor: Contributor) -> dict:
    if contributor.removed:
        return {"removed": True}
    press_day = contributor.press_day
    printed = press_day.printed_at is not None
    seat = None if printed else contributor.seat
    return {
        "removed": False,
        "id": contributor.id,
        "joined_late": contributor.joined_late,
        "waiting": seat is not None and _waiting(contributor),
        "join_code": None if seat is None else press_day.session.join_code,
        "name": contributor.name,
        "rejoin_code": None if seat is None else seat.rejoin_code,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "success": press_day.success,
        **_plan_people(press_day),
        "owner_pledged": press_day.pre_mortem is not None
        and press_day.pre_mortem.pledged_at is not None,
        "phase": _phase(_phase_code(press_day)),
        "ended_at": _ended_at(press_day),
        "seconds_left": _seconds_left(press_day),
        "phase_clock": _phase_clock(press_day),
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "confidence_sealed": None if seat is None else seat.confidence is not None,
        "confidence_count": _phone_confidence_count(press_day) if seat is not None else None,
        "owner": contributor.id == press_day.owner_id,
        "owner_order": _owner_order(press_day, contributor),
        "round": _round(press_day, "phone"),
        "question": None if seat is None else _open_question(contributor),
        "vote": _vote(press_day, "phone", contributor),
        "correction": _correction(press_day, "phone"),
        "closing": _closing(press_day, "phone", contributor),
        "notes": [] if seat is None else _phone_notes(press_day, seat),
    }


def _screen_state(press_day: PressDay) -> dict:
    return {
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "story": press_day.story,
        "success": press_day.success,
        "join_code": None if press_day.printed_at is not None else press_day.session.join_code,
        **_plan_people(press_day),
        "phase": _phase(_phase_code(press_day)),
        "ended_at": _ended_at(press_day),
        "seconds_left": _seconds_left(press_day),
        "phase_clock": _phase_clock(press_day),
        "writing_seconds": settings.WRITING_SECONDS,
        "prompt_at_seconds_left": _prompt_at_seconds_left(),
        "notes_so_far": Note.objects.filter(seat__contributor__in=_active(press_day)).count()
        if _writing_live(press_day)
        else None,
        "here": _in_room(press_day).count(),
        "round": _round(press_day, "screen"),
        "board": _board(press_day, "screen"),
        "vote": _vote(press_day, "screen"),
        "correction": _correction(press_day, "screen"),
        "closing": _closing(press_day, "screen"),
    }


def _past_edition_summary(press_day: PressDay) -> dict:
    """A printed edition as a phone's list of its editions shows it."""
    return {
        "id": press_day.id,
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "printed_at": _printed_at(press_day),
    }


def _past_edition(press_day: PressDay) -> dict:
    """A printed edition as a phone rereads it: the record, without votes or anyone's email."""
    return {
        "decision_name": press_day.decision_name,
        "edition_date": press_day.edition_date.isoformat(),
        "printed_at": _printed_at(press_day),
        "call": press_day.owners_call or None,
        "totals": press_day.totals,
        "items": [
            {
                "id": i.id,
                "title": i.title,
                "fix": i.fix,
                "accepted": i.accepted,
                "owner": i.owner_name,
                "sign": i.sign,
            }
            for i in press_day.edition_items.filter(watch=False)
        ],
    }
