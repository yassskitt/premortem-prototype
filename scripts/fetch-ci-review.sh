#!/usr/bin/env bash
# Save the CI review of this branch's open pull request to .git/pr/<branch>-ci-review.md, so
# Claude in the container (which has no gh) can fix its findings. Run on the host.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

die() {
  echo "ci-review: $*" >&2
  exit 1
}

command -v gh >/dev/null || die "gh not found; install the GitHub CLI and run 'gh auth login'"
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" != main ] || die "on main; check out the pull request's branch"
out="$(git rev-parse --git-dir)/pr/${branch//\//-}-ci-review.md"

number="$(gh pr list --head "$branch" --state open --json number --jq '.[0].number // empty')"
[ -n "$number" ] || die "no open pull request for $branch"

head="$(gh pr view "$number" --json headRefOid --jq .headRefOid)"
[ "$head" = "$(git rev-parse HEAD)" ] \
  || die "the pull request is at ${head:0:7} but HEAD is $(git rev-parse --short HEAD); push or pull first"

# Read the review check, then take only a comment posted while that run was going: a run that
# timed out or failed before commenting would otherwise hand back an older commit's review.
run="$(gh pr checks "$number" --json name,state,startedAt,completedAt \
  --jq '[.[] | select(.name == "review")] | last // empty
        | "\(.state) \(.startedAt) \(.completedAt)"')"
read -r state started completed <<<"$run" || true
case "$state" in
  SUCCESS | FAILURE) ;;
  "") die "pull request #$number has no review check yet" ;;
  QUEUED | IN_PROGRESS | PENDING | WAITING | REQUESTED)
    die "the review of ${head:0:7} is $state; run this again when it finishes" ;;
  *) die "the review of ${head:0:7} ended $state without a verdict; re-run it on GitHub" ;;
esac

# claude-review.yml posts with the workflow's token, so its comments come from github-actions.
comment="$(gh pr view "$number" --json comments --jq \
  "[.comments[] | select((.author.login | startswith(\"github-actions\"))
     and .createdAt >= \"$started\" and .createdAt <= \"$completed\")] | last
   | select(. != null) | \"posted \\(.createdAt)\\n\\n\\(.body)\"")"
[ -n "$comment" ] || die "the review of ${head:0:7} ended $state but posted no comment during its run"

mkdir -p "$(dirname "$out")"
printf 'ci-review %s\npr %s\ncheck %s\n%s\n' "$head" "$number" "$state" "$comment" >"$out"
echo "saved the review of #$number (${head:0:7}, $state) to $out"
[ "$state" = SUCCESS ] && echo "nothing to fix: the review passed"
exit 0
