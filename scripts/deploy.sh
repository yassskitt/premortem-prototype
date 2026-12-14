#!/usr/bin/env bash
# Local deploy pipeline: two Podman environments on this machine.
#
#   scripts/deploy.sh image                  build agent-ready-app:<sha> from HEAD
#   scripts/deploy.sh staging                build HEAD of any branch, committed work only, run it
#                                            as staging, smoke-test it
#   scripts/deploy.sh promote <x.y.z>        move the staging image to production, tag vx.y.z;
#                                            only an image built from a commit on main
#   scripts/deploy.sh rollback <environment> go back to the environment's previous image
#   scripts/deploy.sh facilitator <environment> add a facilitator account in that environment
#   scripts/deploy.sh tunnel <environment>     put the environment on a public trycloudflare.com
#                                            address through a Cloudflare quick tunnel
#   scripts/deploy.sh tunnel-stop <environment> take it off again
#
# Staging listens on 127.0.0.1:8081 and production on 127.0.0.1:8080. A smoke test that fails
# puts the environment back on the image it ran before. Spec: docs/specs/deploy-pipeline.md.
# The tunnel runs cloudflared in a container sharing the app container's network, so nothing is
# installed on the host and the app stays published only on 127.0.0.1.
#
# Environment (used by scripts/verify-deploy.sh to run beside the real environments):
#   DEPLOY_PREFIX    name prefix for images, containers, volumes and secrets (agent-ready)
#   STAGING_PORT     8081
#   PRODUCTION_PORT  8080
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

PREFIX="${DEPLOY_PREFIX:-agent-ready}"
IMAGE="$PREFIX-app"
LOCK="${TMPDIR:-/tmp}/$PREFIX-deploy.lock"
REVISION_LABEL="org.opencontainers.image.revision"
# cloudflared 2026.12.0, pinned by its multi-arch digest.
CLOUDFLARED_IMAGE="docker.io/cloudflare/cloudflared:2026.12.0@sha256:cfe98613e211b393c5dd7dfd7adc4d302a16d87d7601b5f193edf343cc1e0254"
# cloudflared's metrics, where the app reads the tunnel's address. Inside the app container's
# network, so the host can't reach it; each environment has its own network, so one port does.
METRICS_ADDRESS="127.0.0.1:20241"
TUNNEL_WAIT_SECONDS=30
# How long a new address may take to answer once the tunnel is connected, mostly for DNS.
PUBLIC_WAIT_SECONDS=60

die() {
  echo "deploy: $*" >&2
  exit 1
}

port_for() {
  case "$1" in
    staging) echo "${STAGING_PORT:-8081}" ;;
    production) echo "${PRODUCTION_PORT:-8080}" ;;
    *) die "unknown environment '$1' (expected staging or production)" ;;
  esac
}

image_id() { podman image inspect --format '{{.Id}}' "$1" 2>/dev/null || true; }

# Only one deploy at a time: two would race on the same container, tags and database.
lock() {
  mkdir "$LOCK" 2>/dev/null \
    || die "deploy in progress (remove $LOCK if no deploy is actually running)"
  trap 'rmdir "$LOCK"' EXIT
}

build() {
  local sha
  sha="$(git rev-parse --short=12 HEAD)"
  podman build \
    -f deploy/Containerfile \
    --ignorefile deploy/app.containerignore \
    --label "$REVISION_LABEL=$(git rev-parse HEAD)" \
    -t "$IMAGE:$sha" .
  BUILT="$IMAGE:$sha"
}

# Refuse a port held by anything other than this environment's own container, before
# touching that container, so a clash never takes the running environment down.
check_port() {
  local env="$1" port name
  port="$(port_for "$env")"
  name="$PREFIX-$env"
  if podman port "$name" 8000 2>/dev/null | grep -q ":$port\$"; then
    return 0
  fi
  if (: <>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    die "port $port is already in use; $env needs 127.0.0.1:$port"
  fi
}

ensure_secret() {
  local secret="$PREFIX-$1-secret-key"
  if ! podman secret inspect "$secret" >/dev/null 2>&1; then
    head -c 48 /dev/urandom | base64 | tr -d '\n' | podman secret create "$secret" - >/dev/null
  fi
}

# Podman won't remove a container whose network another one shares, so the tunnel goes first.
stop_tunnel() {
  local env="$1"
  if podman container exists "$PREFIX-$env-tunnel"; then
    podman rm -f "$PREFIX-$env-tunnel" >/dev/null
    echo "tunnel stopped; run make tunnel ENV=$env again"
  fi
}

start() {
  local env="$1" ref="$2" port name extra=()
  port="$(port_for "$env")"
  name="$PREFIX-$env"
  # Staging writes for a minute in Off the record so it can be tested by hand; production keeps 5.
  [ "$env" = staging ] && extra=(-e DJANGO_WRITING_SECONDS=60)
  stop_tunnel "$env"
  podman rm -f "$name" >/dev/null 2>&1 || true
  podman run -d --name "$name" \
    -p "127.0.0.1:$port:8000" \
    --read-only --tmpfs /tmp \
    -v "$PREFIX-$env-data:/data" \
    --secret "$PREFIX-$env-secret-key,type=env,target=DJANGO_SECRET_KEY" \
    -e DJANGO_SSL_REDIRECT=0 \
    -e DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,.trycloudflare.com \
    -e DJANGO_TUNNEL_METRICS_URL="http://$METRICS_ADDRESS" \
    ${extra[@]+"${extra[@]}"} \
    "$ref" >/dev/null
}

# Production is smoke-tested read-only, so it only ever gets GET requests.
smoke() {
  local env="$1" url mode=()
  url="http://localhost:$(port_for "$env")"
  [ "$env" = production ] && mode=(--read-only)
  # Wait up to 30s for migrations and gunicorn to come up, then run the real test once.
  for _ in $(seq 30); do
    python3 scripts/smoke.py "$url" --read-only >/dev/null 2>&1 && break
    sleep 1
  done
  python3 scripts/smoke.py "$url" ${mode[@]+"${mode[@]}"}
}

# Start <ref> as <env>. The env's tag moves only once the smoke test passes, so on failure
# the tag still names the image to go back to.
deploy_env() {
  local env="$1" ref="$2" prev new
  check_port "$env"
  ensure_secret "$env"
  prev="$(image_id "$IMAGE:$env")"
  new="$(image_id "$ref")"
  start "$env" "$ref"
  if smoke "$env"; then
    if [ -n "$prev" ] && [ "$prev" != "$new" ]; then
      podman tag "$prev" "$IMAGE:$env-previous"
    fi
    podman tag "$new" "$IMAGE:$env"
    echo "deployed $env: $(revision "$IMAGE:$env") on http://localhost:$(port_for "$env") (console at /console/)"
    return 0
  fi
  if [ -n "$prev" ]; then
    start "$env" "$prev"
    smoke "$env" >/dev/null || echo "deploy: the previous $env image failed its smoke test too" >&2
    die "smoke test failed on $env; rolled back to $(revision "$IMAGE:$env")"
  fi
  podman rm -f "$PREFIX-$env" >/dev/null
  die "smoke test failed on $env; no previous image, so the $env container was stopped"
}

revision() { podman image inspect --format "{{index .Labels \"$REVISION_LABEL\"}}" "$1"; }

cmd_staging() {
  [ -z "$(git status --porcelain)" ] || die "uncommitted changes; staging deploys commits only"
  echo "deploying $(git rev-parse --abbrev-ref HEAD) at $(git rev-parse --short HEAD) to staging"
  build
  deploy_env staging "$BUILT"
}

cmd_promote() {
  local version="${1:-}" staging rev last answer
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "VERSION must look like 1.2.3 (got '$version')"
  staging="$(image_id "$IMAGE:staging")"
  [ -n "$staging" ] || die "staging is not deployed; run 'make deploy-staging' first"
  [ "$staging" != "$(image_id "$IMAGE:production")" ] \
    || die "staging already matches production; nothing to promote"
  ! git rev-parse -q --verify "refs/tags/v$version" >/dev/null || die "tag v$version already exists"
  rev="$(revision "$IMAGE:staging")"
  git cat-file -e "$rev^{commit}" 2>/dev/null || die "staging's commit $rev is not in this repository"
  # Staging can run any branch; production runs only commits on main. Pull requests squash-merge,
  # so a branch's own commits never reach main: after merging, deploy main to staging again.
  git merge-base --is-ancestor "$rev" main \
    || die "staging runs ${rev:0:12}, which isn't on main; merge it, pull main and run 'make deploy-staging' on main first"
  # Checked now, because the tag is written after production has already changed.
  git var GIT_COMMITTER_IDENT >/dev/null 2>&1 \
    || die "git has no user.name/user.email here, so the release tag can't be written"

  last="$(git describe --tags --abbrev=0 "$rev" 2>/dev/null || true)"
  echo "Staging runs $(git --no-pager log -1 --format='%h %s' "$rev")"
  echo "Changes since ${last:-the first commit}:"
  git --no-pager log --oneline "${last:+$last..}$rev"
  read -r -p "Promote to production and tag v$version? [y/N] " answer || true
  [ "$answer" = y ] || die "not promoted"

  deploy_env production "$staging"
  git tag -a "v$version" -m "Release v$version" "$rev"
  echo "tagged v$version. Push it with: git push origin v$version"
}

cmd_rollback() {
  local env="${1:-}" current previous
  port_for "$env" >/dev/null
  previous="$(image_id "$IMAGE:$env-previous")"
  [ -n "$previous" ] || die "no previous $env image to roll back to"
  current="$(image_id "$IMAGE:$env")"
  check_port "$env"
  start "$env" "$previous"
  if ! smoke "$env"; then
    start "$env" "$current"
    die "the previous $env image failed its smoke test; $env stays on $(revision "$IMAGE:$env")"
  fi
  # Swap the tags, so a second rollback rolls forward again.
  podman tag "$previous" "$IMAGE:$env"
  podman tag "$current" "$IMAGE:$env-previous"
  echo "rolled back $env to $(revision "$IMAGE:$env")"
}

# Django's createsuperuser asks for a username, an email (left blank) and a password. Without a
# terminal it skips creating the account and still exits 0, so refuse to run without one.
cmd_facilitator() {
  local env="$1" name
  port_for "$env" >/dev/null
  name="$PREFIX-$env"
  [ -t 0 ] || die "adding a facilitator asks for a password, so it needs a terminal"
  podman container exists "$name" || die "$env isn't deployed; run make deploy-staging (or make promote for production) first"
  podman exec -it "$name" python manage.py createsuperuser
}

# Python in the app container reads cloudflared's metrics: the host can't reach them, and the
# cloudflared image has no shell tools.
metrics_python() {
  podman exec "$PREFIX-$1" python -c "$2" 2>/dev/null
}

# The tunnel's hostname, or nothing yet.
tunnel_hostname() {
  metrics_python "$1" "
import json, urllib.request
with urllib.request.urlopen('http://$METRICS_ADDRESS/quicktunnel', timeout=2) as r:
    print(json.load(r)['hostname'])
" || true
}

# Succeeds once cloudflared has a connection to Cloudflare (its /ready answers 200, else 503).
tunnel_ready() {
  metrics_python "$1" "
import urllib.request
urllib.request.urlopen('http://$METRICS_ADDRESS/ready', timeout=2)
"
}

tunnel_running() {
  [ "$(podman inspect --format '{{.State.Running}}' "$PREFIX-$1-tunnel" 2>/dev/null)" = true ]
}

# Show cloudflared's own account of what went wrong, remove the tunnel and stop.
tunnel_failed() {
  local env="$1"
  shift
  podman logs --tail 20 "$PREFIX-$env-tunnel" >&2 || true
  podman rm -f "$PREFIX-$env-tunnel" >/dev/null 2>&1 || true
  echo "$env is still on http://localhost:$(port_for "$env")" >&2
  die "$*"
}

# Wait until Cloudflare's own resolver has the new name, asking it directly so this machine's
# resolver never sees the name before it exists: macOS and many routers cache "no such host" for
# far longer than the wait. Without dig, the smoke loop below is the only wait.
wait_for_public_dns() {
  local host="$1"
  command -v dig >/dev/null || return 0
  for _ in $(seq "$PUBLIC_WAIT_SECONDS"); do
    # Only an address counts: on a timeout dig +short prints its error on stdout.
    dig +short +time=2 +tries=1 @1.1.1.1 "$host" A 2>/dev/null | grep -Eq '^[0-9.]+$' && return 0
    sleep 1
  done
  return 1
}

# Wait for the new address to answer, then run the real test. The first lookup comes only once
# Cloudflare's resolver has the name: a lookup made earlier can be cached as "no such host".
# The real test's output is left in SMOKE_OUTPUT, so a failure can be told apart.
SMOKE_OUTPUT=""
smoke_public() {
  local url="$1" mode=() status=0
  [ "$2" = production ] && mode=(--read-only)
  wait_for_public_dns "${url#https://}" \
    || echo "deploy: ${url#https://} still isn't in Cloudflare's DNS; trying anyway" >&2
  for _ in $(seq "$PUBLIC_WAIT_SECONDS"); do
    python3 scripts/smoke.py "$url" --public --read-only >/dev/null 2>&1 && break
    sleep 1
  done
  SMOKE_OUTPUT="$(python3 scripts/smoke.py "$url" --public ${mode[@]+"${mode[@]}"} 2>&1)" || status=$?
  if [ "$status" -eq 0 ]; then echo "$SMOKE_OUTPUT"; else echo "$SMOKE_OUTPUT" >&2; fi
  return "$status"
}

cmd_tunnel() {
  local env="${1:-}" name host="" ready=""
  port_for "$env" >/dev/null
  name="$PREFIX-$env"
  [ -n "$(podman ps -q --filter "name=^$name\$")" ] \
    || die "$env isn't running; run make deploy-staging (or make promote for production) first"
  podman rm -f "$name-tunnel" >/dev/null 2>&1 || true
  podman run -d --name "$name-tunnel" \
    --network "container:$name" \
    "$CLOUDFLARED_IMAGE" \
    tunnel --no-autoupdate --url http://127.0.0.1:8000 --metrics "$METRICS_ADDRESS" >/dev/null
  for _ in $(seq "$TUNNEL_WAIT_SECONDS"); do
    tunnel_running "$env" || tunnel_failed "$env" "cloudflared exited (its log is above)"
    [ -n "$host" ] || host="$(tunnel_hostname "$env")"
    if [ -n "$host" ] && tunnel_ready "$env"; then
      ready=1
      break
    fi
    sleep 1
  done
  [ -n "$ready" ] || tunnel_failed "$env" \
    "no tunnel connected after $TUNNEL_WAIT_SECONDS seconds; can this machine reach Cloudflare?"
  echo "tunnel for $env: https://$host (checking it answers; a new address can take a minute)"
  if ! smoke_public "https://$host" "$env"; then
    # When nothing answered at all, nothing the app refuses was shown to be reachable, so the
    # tunnel stays: a new one gets a new address, and Cloudflare answers 429 to quick tunnels made
    # in quick succession. Any answer that failed a check (sign-in not blocked, say) removes it.
    case "$SMOKE_OUTPUT" in
      *"failed at health: GET /healthz failed:"*)
        local read_only=""
        [ "$env" = production ] && read_only=" --read-only"
        die "this machine couldn't reach https://$host, so the tunnel is still running.
  If it says \"nodename nor servname\", this machine cached the name as missing: flush it
  (macOS: sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder), then check it with
  python3 scripts/smoke.py https://$host --public$read_only
  Remove it with make tunnel-stop ENV=$env"
        ;;
    esac
    podman rm -f "$name-tunnel" >/dev/null
    die "the public smoke test failed, so the tunnel was stopped"
  fi
  echo "phones join at https://$host/join/; the console stays on http://localhost:$(port_for "$env")/console/"
}

cmd_tunnel_stop() {
  local env="${1:-}"
  port_for "$env" >/dev/null
  podman rm -f "$PREFIX-$env-tunnel" >/dev/null 2>&1 || true
  echo "no tunnel for $env"
}

command -v podman >/dev/null || die "podman not found; run this on the host, not in Claude's container"

# Each step on its own line: bash ignores `set -e` inside functions called from an && list.
case "${1:-}" in
  image)
    lock
    build
    echo "built $BUILT"
    ;;
  staging)
    lock
    cmd_staging
    ;;
  promote)
    lock
    cmd_promote "${2:-}"
    ;;
  rollback)
    lock
    cmd_rollback "${2:-}"
    ;;
  facilitator)
    cmd_facilitator "${2:-}"
    ;;
  tunnel)
    lock
    cmd_tunnel "${2:-}"
    ;;
  tunnel-stop)
    lock
    cmd_tunnel_stop "${2:-}"
    ;;
  *) die "usage: $0 image | staging | promote <x.y.z> | rollback <staging|production> | facilitator <staging|production> | tunnel <staging|production> | tunnel-stop <staging|production>" ;;
esac
