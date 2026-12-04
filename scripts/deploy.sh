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
#
# Staging listens on 127.0.0.1:8081 and production on 127.0.0.1:8080. A smoke test that fails
# puts the environment back on the image it ran before. Spec: docs/specs/deploy-pipeline.md.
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

start() {
  local env="$1" ref="$2" port name
  port="$(port_for "$env")"
  name="$PREFIX-$env"
  podman rm -f "$name" >/dev/null 2>&1 || true
  podman run -d --name "$name" \
    -p "127.0.0.1:$port:8000" \
    --read-only --tmpfs /tmp \
    -v "$PREFIX-$env-data:/data" \
    --secret "$PREFIX-$env-secret-key,type=env,target=DJANGO_SECRET_KEY" \
    -e DJANGO_SSL_REDIRECT=0 \
    -e DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1 \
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
    echo "deployed $env: $(revision "$IMAGE:$env") on http://localhost:$(port_for "$env")"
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
  *) die "usage: $0 image | staging | promote <x.y.z> | rollback <staging|production> | facilitator <staging|production>" ;;
esac
