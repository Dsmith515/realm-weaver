#!/usr/bin/env bash
# Deploys one release to one environment on the VM, and rolls back if it doesn't come up ready (ADR 0014, D3).
#
#   deploy.sh <demo|staging> <commit> <api-image> <web-image> <compose-file> [--drill-fail]
#
#   commit        the full 40-character commit the images were built from (recorded, for promotion)
#   api-image     ghcr.io/<owner>/realm-weaver-api@sha256:<64 hex>   (digests only: a tag can move)
#   web-image     ghcr.io/<owner>/realm-weaver-web@sha256:<64 hex>
#   compose-file  that commit's deploy/compose.<env>.yml, sent along by the deploy job
#   --drill-fail  deploy normally, then act as if the readiness check failed: a rollback rehearsal
#
# The GitHub Actions deploy job (.github/workflows/deploy.yml) streams this script and the compose file over
# Tailscale SSH and runs it as `deploy`. It can also be run by hand on the VM, with the same arguments.
#
# The environment's folder, /srv/realm-weaver/<env>/, holds what runs there:
#   compose.yml          the pinned compose file of the running release (the `demo`/`staging` shortcuts use it)
#   <env>.env            secrets and the image digests (only API_IMAGE and WEB_IMAGE are changed here)
#   deployed.env         the commit and digests of the last successful deploy
#   *.previous           the files from before the last deploy, for the rollback
#
# Steps: save the current files and count the applied migrations; install the new compose file and digests;
# `up -d --wait`; check /health/ready. If either fails, put the previous files back and start them again, after
# `down -v` if a migration ran (the old release can't use a newer schema, and the data is disposable: AGENTS.md).
#
# Exit codes: 0 deployed; 10 the deploy failed and the previous release is ready again; 11 the rollback failed too
# (the environment is down: follow the recovery checklist in docs/deploy/README.md); 12 another deploy or reset
# held the lock, so nothing changed; 64 bad arguments. Anything else is an unexpected error. 10 and 11 are codes
# no command returns by accident, so a drill can't mistake another failure for a verified rollback.
set -euo pipefail

usage() { echo "usage: deploy.sh <demo|staging> <commit> <api-image> <web-image> <compose-file> [--drill-fail]" >&2; exit 64; }
[ $# -ge 5 ] && [ $# -le 6 ] || usage
env_name="$1" commit="$2" api_image="$3" web_image="$4" new_compose="$5"
drill_fail=false
if [ $# -eq 6 ]; then [ "$6" = "--drill-fail" ] || usage; drill_fail=true; fi

# Everything below is used in commands and written into files, so accept only exact shapes.
case "$env_name" in demo | staging) ;; *) echo "Unknown environment '$env_name'." >&2; exit 64 ;; esac
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "The commit must be a full SHA." >&2; exit 64; }
[[ "$api_image" =~ ^ghcr\.io/[a-z0-9-]+/realm-weaver-api@sha256:[0-9a-f]{64}$ ]] || { echo "Bad API image: $api_image" >&2; exit 64; }
[[ "$web_image" =~ ^ghcr\.io/[a-z0-9-]+/realm-weaver-web@sha256:[0-9a-f]{64}$ ]] || { echo "Bad web image: $web_image" >&2; exit 64; }
[ -s "$new_compose" ] || { echo "The compose file $new_compose is missing or empty." >&2; exit 64; }

root="${REALM_WEAVER_ROOT:-/srv/realm-weaver}"
dir="$root/$env_name"
compose="$dir/compose.yml"
env_file="$dir/$env_name.env"
wait_timeout="${DEPLOY_WAIT_TIMEOUT:-300}"
# The rollback waits its own full time: a new release that was too slow mustn't cut the old one's start short.
rollback_wait_timeout="${DEPLOY_ROLLBACK_WAIT_TIMEOUT:-300}"

log() { echo "$(date -u +%H:%M:%S) $*"; }
stack() { docker compose -p "$env_name" -f "$compose" --env-file "$env_file" "$@"; }

[ -f "$env_file" ] || { echo "No $env_file: set up the environment first (D1 runbook)." >&2; exit 64; }
[ -f "$compose" ] || { echo "No pinned $compose yet: do the one-time move in the D3 runbook first." >&2; exit 64; }

# One deploy or reset at a time per environment. GitHub's concurrency group already serialises deploys; this
# also covers a deploy by hand and the nightly reset, which takes the same lock.
# Whichever script runs first creates the file: `>>` never replaces one that exists, so both always lock the same
# file, and umask 022 makes it readable by both. It's opened read-only (flock works on any open file), so a file
# the reset (root) created can't lock `deploy` out.
[ -e "$dir/.deploy.lock" ] || (umask 022 && : >> "$dir/.deploy.lock")
exec 9<"$dir/.deploy.lock"
flock -w 600 9 || { echo "Another deploy or reset of $env_name is still running." >&2; exit 12; }

# The number of applied EF migrations across every module's schema (each has its own history table, ADR 0004),
# or "none" when Postgres isn't running.
migration_count() {
  local query
  query="$(stack exec -T postgres psql -U realmweaver -d realmweaver -tAc \
    "SELECT string_agg(format('SELECT count(*) FROM %I.%I', table_schema, table_name), ' UNION ALL ')
       FROM information_schema.tables WHERE table_name = '__ef_migrations_history'" 2>/dev/null)" || { echo none; return; }
  if [ -z "$query" ]; then echo 0; return; fi
  stack exec -T postgres psql -U realmweaver -d realmweaver -tAc "SELECT sum(c) FROM ($query) AS t(c)" 2>/dev/null || echo none
}

# Asks the API itself, inside its container: /health/ready includes the database check, which /health/live
# (the compose health check) doesn't. The image has bash but no curl, hence /dev/tcp.
ready() {

  for _ in $(seq 1 20); do
    if stack exec -T api bash -c \
      "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /health/ready HTTP/1.0\r\n\r\n' >&3 && head -n1 <&3 | grep -q ' 200 '" \
      2>/dev/null; then
      return 0
    fi
    sleep 3
  done
  return 1
}

# Replaces one KEY=value line of the env file, keeping the file's owner and mode.
set_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp "$dir/.env.XXXXXX")"
  grep -v "^$key=" "$env_file" > "$tmp" || true
  echo "$key=$value" >> "$tmp"
  chmod --reference="$env_file" "$tmp"
  mv "$tmp" "$env_file"
}

log "Deploying $commit to $env_name"
log "  API: $api_image"
log "  Web: $web_image"

cp -p "$compose" "$compose.previous"
cp -p "$env_file" "$env_file.previous"
before="$(migration_count)"
log "Migrations applied before: $before"

install -m 644 "$new_compose" "$compose"
set_env API_IMAGE "$api_image"
set_env WEB_IMAGE "$web_image"

failure=""
if ! stack up -d --wait --wait-timeout "$wait_timeout" --remove-orphans; then
  failure="the stack didn't become healthy"
elif ! ready; then
  failure="/health/ready didn't answer 200"
elif [ "$drill_fail" = true ]; then
  failure="a drill (--drill-fail): the release itself was healthy"
fi

if [ -z "$failure" ]; then
  printf 'COMMIT=%s\nAPI_IMAGE=%s\nWEB_IMAGE=%s\nDEPLOYED_AT=%s\n' \
    "$commit" "$api_image" "$web_image" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$dir/deployed.env"
  log "Deployed: $env_name runs $commit"
  exit 0
fi

log "Deploy failed: $failure. Rolling back."
stack ps || true
stack logs --no-color --tail 40 api || true

after="$(migration_count)"
log "Migrations applied after: $after"
cp -p "$compose.previous" "$compose"
cp -p "$env_file.previous" "$env_file"

if [ "$after" != "$before" ]; then
  log "The migration count changed ($before -> $after), so the database is reset before the previous release starts."
  stack down --volumes --remove-orphans
fi

if stack up -d --wait --wait-timeout "$rollback_wait_timeout" --remove-orphans && ready; then
  log "Rolled back: $env_name runs the previous release again."
  exit 10
fi

log "The rollback failed too: $env_name is down. Follow the recovery checklist (docs/deploy/README.md)."
stack ps || true
exit 11
