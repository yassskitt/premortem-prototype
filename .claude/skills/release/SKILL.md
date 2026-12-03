---
name: release
description: Cut a tagged release. Human-invoked only because it publishes.
disable-model-invocation: true
---

# Release

1. Confirm you are on `main`, up to date, with a clean working tree. Stop if not.
2. Run `make check`. Stop on any failure.
3. Read `git log` since the last tag and draft a short changelog entry in `CHANGELOG.md`. Show it to the user and wait for approval.
4. After approval: commit the changelog, create an annotated tag `vX.Y.Z` (ask the user which version if unclear), and ask before pushing the commit and the tag.
