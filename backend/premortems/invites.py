"""Who a facilitator's invite is for, and the holds the owner kept, as the invite page shows them.

Takes plain values. The invite names a sign-in; the account it is for is the one whose username
matches it once both get the normalisation owners' usernames get: NFKC, trimmed, lower-cased.
"""

from django.contrib.auth.base_user import AbstractBaseUser


def sign_in_key(text: str) -> str:
    return AbstractBaseUser.normalize_username(text).strip().lower()


def is_invitee(username: str, sign_in: str) -> bool:
    """Whether the account signed in as `username` is the one the invite names."""
    return sign_in_key(username) == sign_in_key(sign_in)


def first_word(name: str, fallback: str) -> str:
    """The first word of a name, or `fallback` when the name is blank."""
    words = name.split()
    return words[0] if words else fallback


def holds(
    committed_reason: str | None,
    room_hold_reason: str,
    skeptic: str | None,
    skeptic_reason: str,
    outsider: str | None,
    outsider_reason: str,
) -> list[dict]:
    """Each hold the owner kept, with their reason: D6 for a decision already committed (its reason
    given only then), C3 for a big room, R3 and R4 for going without a skeptic or an outsider."""
    kept = []
    if committed_reason is not None:
        kept.append({"id": "D6", "reason": committed_reason})
    if room_hold_reason:
        kept.append({"id": "C3", "reason": room_hold_reason})
    if skeptic is None and skeptic_reason:
        kept.append({"id": "R3", "reason": skeptic_reason})
    if outsider is None and outsider_reason:
        kept.append({"id": "R4", "reason": outsider_reason})
    return kept
