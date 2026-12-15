#!/usr/bin/env bash
# Wipes one environment and starts it fresh: the demo's nightly reset (ADR 0015).
#   realm-weaver-reset.sh demo        (or staging, for a rehearsal)
# Runs at 09:00 UTC from realm-weaver-reset@demo.timer. Runbook: docs/deploy/README.md, "D2: demo mode".
#
# The steps are ADR 0015's:
#   1. Pause: recreate the API with DemoMode:Paused on. Compose stops the old container with SIGTERM, and ASP.NET
#      finishes the requests in flight first (up to stop_grace_period). The new one refuses writes with a 503.
#   2. Let in-flight work finish: step 1's graceful stop is that wait while the API has no background work. Once messaging
#      arrives (Milestone 9d), drain its queues here before going on.
#   3-4. Stop the stack and drop its volumes: the database and the session keys. Every session ends at the reset anyway.
#   5. Start it again. The API migrates and seeds on startup; --wait returns once every service is healthy.
# A visitor sees the site down for about a minute, at the time the banner publishes.
set -euo pipefail

project="${1:?usage: realm-weaver-reset.sh <demo|staging>}"
case "$project" in
  demo | staging) ;;
  *) echo "Unknown environment '$project': expected demo or staging." >&2; exit 2 ;;
esac

root="${REALM_WEAVER_ROOT:-/srv/realm-weaver}"
# The compose file pinned to the running release (D3): deploy.sh keeps it next to the env file.
compose_file="${RESET_COMPOSE_FILE:-$root/$project/compose.yml}"
env_file="${RESET_ENV_FILE:-$root/$project/$project.env}"
wait_timeout="${RESET_WAIT_TIMEOUT:-300}"

log() { echo "$(date -u +%H:%M:%S) $*"; }
# -p as well as the file's own name: a local test run can point this at another project (demo-test) safely.
stack() { docker compose -p "${RESET_PROJECT_NAME:-$project}" -f "$compose_file" --env-file "$env_file" "$@"; }

# Wait for a deploy in progress (deploy.sh holds this lock), so a reset and a deploy never overlap.
# Created here if no deploy has run yet, the same way deploy.sh does: `>>` never replaces an existing file, so
# both scripts always lock the same one, and mode 644 lets `deploy` open a file root created.
lock="$root/$project/.deploy.lock"
[ -e "$lock" ] || (umask 022 && : >> "$lock")
exec 9<"$lock"
flock -w 900 9 || { log "A deploy of $project is still running; skipping this reset"; exit 1; }

log "Pausing $project"
# A shell variable beats the env file in compose's interpolation, so this pauses without editing the file. If the
# paused API doesn't come up healthy, carry on: the steps below restart everything anyway.
if ! DEMO_PAUSED=true stack up -d --no-deps --wait --wait-timeout "$wait_timeout" api; then
  log "The paused API didn't become healthy; resetting anyway"
fi

log "Stopping $project and removing its volumes"
stack down --volumes --remove-orphans

log "Starting $project"
# Without DEMO_PAUSED in the shell, the env file decides: a demo paused by hand comes back paused.
stack up -d --wait --wait-timeout "$wait_timeout"
log "Reset done"
