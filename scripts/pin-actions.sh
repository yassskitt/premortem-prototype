#!/usr/bin/env bash
# Rewrite `uses: owner/repo@vX` in workflows to `uses: owner/repo@<full-sha> # vX`.
#
# A tag can be moved after you review it; a commit SHA can't. Run this once after cloning
# (needs the gh CLI, logged in), commit the result, and let Dependabot keep the pins fresh.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v gh >/dev/null || { echo "The gh CLI is required." >&2; exit 1; }

for file in .github/workflows/*.yml; do
  grep -oE 'uses: [A-Za-z0-9._-]+/[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$' "$file" | sort -u |
    while read -r _ ref; do
      repo="${ref%@*}"
      tag="${ref#*@}"
      [[ "$tag" =~ ^[0-9a-f]{40}$ ]] && continue # already pinned
      sha="$(gh api "repos/${repo}/commits/${tag}" --jq .sha)"
      sed -i "s|uses: ${repo}@${tag}\$|uses: ${repo}@${sha} # ${tag}|" "$file"
      echo "pinned ${repo}@${tag} -> ${sha:0:12}"
    done
done
