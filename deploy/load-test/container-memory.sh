#!/usr/bin/env bash
# Records each container's peak memory during the load-test gate, as a share of its mem_limit.
#
#   container-memory.sh [project] [max-percent]     defaults: staging 80
#
# Run it on the VM as `deploy` before starting k6, and press Ctrl+C once k6 has finished. It only reads.
# Exit codes: 0 every peak stayed under the limit; 1 one didn't, or a container restarted or stopped; 64 nothing to watch.
set -euo pipefail

project="${1:-staging}" max="${2:-80}"

mapfile -t ids < <(docker ps -q --no-trunc --filter "label=com.docker.compose.project=$project")
[ ${#ids[@]} -gt 0 ] || { echo "No running containers in the project '$project'." >&2; exit 64; }

# A container killed for using too much memory restarts with a small one, so its samples would look fine.
# The start times show it. A container that stops and stays down keeps its start time, so whether it's running is
# compared too.
state() { docker inspect --format '{{.Name}} {{.State.StartedAt}} {{.State.Running}}' "${ids[@]}" 2>/dev/null || true; }
before="$(state)"

declare -A peak
stop=false
trap 'stop=true' INT TERM
echo "Watching ${#ids[@]} containers in '$project' every few seconds. Ctrl+C when k6 has finished."

while ! $stop; do
  # `docker stats` takes about 2 seconds itself. Ctrl+C interrupts it too, hence the `|| true`.
  samples="$(docker stats --no-stream --format '{{.Name}} {{.MemPerc}}' "${ids[@]}" 2>/dev/null || true)"
  while read -r name percent; do
    percent="${percent%\%}"
    [[ "$percent" =~ ^[0-9.]+$ ]] || continue
    if awk "BEGIN { exit !($percent > ${peak[$name]:-0}) }"; then peak[$name]="$percent"; fi
  done <<< "$samples"
  $stop || sleep 3 || true
done

echo
failed=0
for name in $(printf '%s\n' "${!peak[@]}" | sort); do
  if awk "BEGIN { exit !(${peak[$name]} < $max) }"; then verdict=ok; else verdict="OVER $max%"; failed=1; fi
  printf '%-32s peak %6s%%  %s\n' "$name" "${peak[$name]}" "$verdict"
done
[ ${#peak[@]} -eq ${#ids[@]} ] || { echo "Some containers were never sampled."; failed=1; }
[ "$(state)" = "$before" ] || { echo "A container restarted or stopped during the run."; failed=1; }
exit "$failed"
