#!/usr/bin/env bash
# Open the pull request Claude prepared with /pr: push the branch, create the pull request
# from .git/pr/<branch>.md, and turn on auto-merge. Run on the host, where git and gh have
# your credentials.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

die() {
  echo "pr: $*" >&2
  exit 1
}

command -v gh >/dev/null || die "gh not found; install the GitHub CLI and run 'gh auth login'"
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" != main ] || die "on main; pull requests come from a branch"
[ -z "$(git status --porcelain)" ] || die "uncommitted changes; commit them first"
body_file="$(git rev-parse --git-dir)/pr/${branch//\//-}.md"
[ -f "$body_file" ] || die "no $body_file; ask Claude to run /pr first"

title="$(head -n 1 "$body_file")"
body="$(tail -n +3 "$body_file")"

git push -u origin "$branch"
# Only an open pull request: a merged one from an earlier use of this branch name is done.
number="$(gh pr list --head "$branch" --state open --json number --jq '.[0].number // empty')"
if [ -n "$number" ]; then
  gh pr edit "$number" --title "$title" --body "$body"
else
  gh pr create --base main --head "$branch" --title "$title" --body "$body"
fi

# Auto-merge waits only for the checks GitHub requires; with none it merges at once. So it is
# turned on only when main requires every check this loop relies on.
# Required checks can come from classic branch protection or from rulesets, so read both. A
# source that isn't set up (a 404) contributes nothing, which can only leave auto-merge off.
required=(check review guardrails spec-gate)
classic="$(gh api "repos/{owner}/{repo}/branches/main/protection/required_status_checks" \
  --jq '.contexts[]' 2>/dev/null || true)"
rulesets="$(gh api "repos/{owner}/{repo}/rules/branches/main" \
  --jq '.[] | select(.type == "required_status_checks")
        | .parameters.required_status_checks[].context' 2>/dev/null || true)"
contexts="$(printf '%s\n%s\n' "$classic" "$rulesets")"
missing=()
for check in "${required[@]}"; do
  printf '%s\n' "$contexts" | grep -qx "$check" || missing+=("$check")
done
if [ "${#missing[@]}" -eq 0 ]; then
  gh pr merge "$branch" --auto --squash
  echo "auto-merge is on: the pull request merges when check, review, guardrails and spec-gate pass"
else
  echo "main doesn't require: ${missing[*]}. Auto-merge was not turned on."
  echo "Merge it yourself once all checks pass, or require them on main (see README)."
fi
