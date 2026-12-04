#!/usr/bin/env bash
# Exercises every scenario of scripts/deploy.sh against throwaway environments, on the host.
#
# Runs in a temporary clone of HEAD (committed work only), with its own name prefix and ports
# (18081 staging, 18080 production), so the real environments, tags and data are untouched.
# Everything it creates is removed on exit. Takes a few minutes: it builds the image twice.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
CLONE="$WORK/repo"
export DEPLOY_PREFIX="verify-deploy-$$"
export STAGING_PORT="${VERIFY_STAGING_PORT:-18081}"
export PRODUCTION_PORT="${VERIFY_PRODUCTION_PORT:-18080}"
DEPLOY="$CLONE/scripts/deploy.sh"
STAGING_URL="http://localhost:$STAGING_PORT"
PRODUCTION_URL="http://localhost:$PRODUCTION_PORT"
GIT=(git -C "$CLONE" -c user.name=verify-deploy -c user.email=verify-deploy@localhost)
passed=0
failed=0

cleanup() {
  for env in staging production; do
    # Tunnels first: Podman won't remove a container whose network another one shares.
    podman rm -f "$DEPLOY_PREFIX-$env-tunnel" >/dev/null 2>&1 || true
    podman rm -f "$DEPLOY_PREFIX-$env" >/dev/null 2>&1 || true
    podman volume rm -f "$DEPLOY_PREFIX-$env-data" >/dev/null 2>&1 || true
    podman secret rm "$DEPLOY_PREFIX-$env-secret-key" >/dev/null 2>&1 || true
  done
  for image in $(podman images --format '{{.Repository}}:{{.Tag}}' | grep "/$DEPLOY_PREFIX-app:"); do
    podman rmi -f "$image" >/dev/null 2>&1 || true
  done
  rm -rf "$WORK"
}
trap cleanup EXIT

result() {
  if [ "$1" -eq 0 ]; then
    passed=$((passed + 1))
    echo "PASS  $2"
  else
    failed=$((failed + 1))
    echo "FAIL  $2"
    sed 's/^/      /' "$WORK/last.log" | tail -n 15
  fi
}

# expect_ok <description> <command...>
expect_ok() {
  local description="$1"
  shift
  if "$@" >"$WORK/last.log" 2>&1; then result 0 "$description"; else result 1 "$description"; fi
}

# expect_fail <description> <text the error must contain> <command...>
expect_fail() {
  local description="$1" text="$2"
  shift 2
  if "$@" >"$WORK/last.log" 2>&1; then
    result 1 "$description (command succeeded)"
  elif grep -qF -- "$text" "$WORK/last.log"; then
    result 0 "$description"
  else
    result 1 "$description (error did not mention '$text')"
  fi
}

# expect_ok_saying <description> <text the output must contain> <command...>
expect_ok_saying() {
  local description="$1" text="$2"
  shift 2
  if ! "$@" >"$WORK/last.log" 2>&1; then
    result 1 "$description (command failed)"
  elif grep -qF -- "$text" "$WORK/last.log"; then
    result 0 "$description"
  else
    result 1 "$description (output did not mention '$text')"
  fi
}

# A stand-in for the tunnel: any container sharing the app container's network, without
# reaching Cloudflare. It runs staging's own image, so nothing is pulled.
start_stand_in_tunnel() {
  podman run -d --name "$DEPLOY_PREFIX-staging-tunnel" \
    --network "container:$DEPLOY_PREFIX-staging" \
    --entrypoint sleep "$DEPLOY_PREFIX-app:staging" infinity >/dev/null
}
gone() { ! podman container exists "$DEPLOY_PREFIX-$1"; }

not_running() { [ -z "$(podman ps -q --filter "name=^$DEPLOY_PREFIX-$1\$")" ]; }
smoke() { python3 "$CLONE/scripts/smoke.py" "$@"; }
image_id() { podman image inspect --format '{{.Id}}' "$1"; }
# runs <environment> <image id>: the environment's container runs exactly that image. A passing
# smoke test alone can't tell two good images apart.
runs() { [ "$(podman inspect --format '{{.Image}}' "$DEPLOY_PREFIX-$1")" = "$2" ]; }
promote() { echo y | "$DEPLOY" promote "$1"; }

# A commit whose /healthz reports the app as down, so its smoke test fails.
commit_broken_build() {
  sed -i.bak 's/{"status": "ok"}/{"status": "down"}/' "$CLONE/backend/config/urls.py"
  rm "$CLONE/backend/config/urls.py.bak"
  "${GIT[@]}" commit -qam "verify-deploy: break /healthz"
}

command -v podman >/dev/null || { echo "podman not found; run this on the host" >&2; exit 1; }

echo "Cloning HEAD into $CLONE (uncommitted changes are not included)"
# --no-tags: the scenarios create their own tags, which must not collide with real releases.
git clone -q --no-tags "$REPO" "$CLONE"
"${GIT[@]}" checkout -q -B main "$(git -C "$REPO" rev-parse HEAD)"

expect_fail "promote refuses before staging is deployed" "not deployed" promote 0.0.1

commit_broken_build
expect_fail "a failing first deploy reports the smoke failure" "no previous image" "$DEPLOY" staging
expect_ok "...and leaves the staging container stopped" not_running staging
"${GIT[@]}" reset -q --hard HEAD~1

expect_ok "deploy to staging" "$DEPLOY" staging
expect_ok "staging passes the full smoke test" smoke "$STAGING_URL"
expect_ok "promote to production" promote 0.0.1
expect_ok "...which runs the staging image, not a rebuild" \
  runs production "$(image_id "$DEPLOY_PREFIX-app:staging")"
expect_ok "production passes the read-only smoke test" smoke "$PRODUCTION_URL" --read-only
expect_ok "promote created tag v0.0.1" "${GIT[@]}" rev-parse -q --verify refs/tags/v0.0.1
expect_fail "promote refuses when staging matches production" "already matches" promote 0.0.2

mkdir "${TMPDIR:-/tmp}/$DEPLOY_PREFIX-deploy.lock"
expect_fail "a second deploy waits for the first" "deploy in progress" "$DEPLOY" staging
rmdir "${TMPDIR:-/tmp}/$DEPLOY_PREFIX-deploy.lock"

expect_fail "a port in use is refused by number" "port $PRODUCTION_PORT" \
  env STAGING_PORT="$PRODUCTION_PORT" "$DEPLOY" staging
expect_ok "...and staging kept running" smoke "$STAGING_URL" --read-only

commit_broken_build
expect_fail "a failing deploy rolls back" "rolled back" "$DEPLOY" staging
expect_ok "...and staging serves the previous image" smoke "$STAGING_URL"
expect_ok "...which is the image staging ran before" \
  runs staging "$(image_id "$DEPLOY_PREFIX-app:staging")"
"${GIT[@]}" reset -q --hard HEAD~1

"${GIT[@]}" commit -q --allow-empty -m "verify-deploy: a new release"
start_stand_in_tunnel
expect_ok_saying "deploy a newer commit to staging, stopping its tunnel first" \
  "tunnel stopped; run make tunnel ENV=staging again" "$DEPLOY" staging
expect_ok "...which removed the tunnel container" gone staging-tunnel
"${GIT[@]}" tag -a v9.9.9 -m "existing tag"
expect_fail "promote refuses an existing tag" "already exists" promote 9.9.9
previous="$(image_id "$DEPLOY_PREFIX-app:staging-previous")"
expect_ok "make rollback ENV=staging restores the previous image" "$DEPLOY" rollback staging
expect_ok "...and staging runs that image" runs staging "$previous"
expect_ok "...and passes its smoke test" smoke "$STAGING_URL"
expect_fail "rollback refuses an unknown environment" "unknown environment" "$DEPLOY" rollback qa

"${GIT[@]}" checkout -q -b verify-deploy-branch
"${GIT[@]}" commit -q --allow-empty -m "verify-deploy: work on a branch"
expect_ok "deploy a branch to staging" "$DEPLOY" staging
expect_ok "...which passes the full smoke test" smoke "$STAGING_URL"
released="$(image_id "$DEPLOY_PREFIX-app:production")"
expect_fail "promote refuses a commit that isn't on main" "isn't on main" promote 0.0.3
expect_ok "...and production still runs the released image" runs production "$released"
"${GIT[@]}" checkout -q main

echo
echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
