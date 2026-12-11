#!/usr/bin/env bash
# Run `make check` unless these exact files already passed it.
#
# "These files" is the tree of the working copy: committed, staged, unstaged and untracked,
# leaving out what .gitignore ignores. A pass records that tree in the check-pass stamp in the
# git directory (per worktree), so committing files that already passed doesn't run the suite
# again. Anything outside the tree, such as installed dependencies, isn't seen: CI's check
# runs on every pull request regardless.
#
# Used by the Stop hook and by `make check-once`. It lives beside the hooks so that the Edit
# and Write tools can't change it.

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}" || exit 1

# The working copy's tree, built in a throwaway index so the real one is never touched.
worktree_tree() {
  local dir tree
  dir="$(mktemp -d)" || return 1
  tree="$(
    export GIT_INDEX_FILE="$dir/index"
    git read-tree HEAD && git add -A && git write-tree
  )"
  local status=$?
  rm -rf "$dir"
  [ "$status" -eq 0 ] && printf '%s\n' "$tree"
}

stamp="$(git rev-parse --git-path check-pass)"
tree="$(worktree_tree)"

if [ -n "$tree" ] && [ "$(cat "$stamp" 2>/dev/null)" = "$tree" ]; then
  echo "make check already passed on these files."
  exit 0
fi

make check
status=$?
if [ "$status" -eq 0 ] && [ -n "$tree" ]; then
  printf '%s\n' "$tree" > "$stamp"
fi
exit "$status"
