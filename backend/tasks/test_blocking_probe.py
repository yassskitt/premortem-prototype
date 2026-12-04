"""Deliberately failing test: proves a red `check` blocks merging. Close the PR; never merge it."""


def test_this_pull_request_must_not_merge():
    assert 1 + 1 == 3, "deliberate failure: a failing check must block the merge"
