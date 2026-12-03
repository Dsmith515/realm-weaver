#!/usr/bin/env bash
# Dumps one environment's database and uploads it to the Object Storage bucket (ADR 0014, backups).
#   realm-weaver-backup.sh demo        (or staging)
# Runs nightly from realm-weaver-backup@.timer. Runbook and restore steps: docs/deploy/README.md, D1 step 8.
#
# Reads BACKUP_URL from /srv/realm-weaver/backup.env: a pre-authenticated request (PAR) URL for the bucket,
# write-only and ending in "/o/". Anyone holding it can upload, so keep that file chmod 600.
set -euo pipefail

project="${1:?usage: realm-weaver-backup.sh <demo|staging>}"
# shellcheck source=/dev/null
source /srv/realm-weaver/backup.env
: "${BACKUP_URL:?set BACKUP_URL in /srv/realm-weaver/backup.env}"

local_dir="/srv/realm-weaver/backups/$project"
mkdir -p "$local_dir"
file="$local_dir/$project-$(date -u +%Y%m%d-%H%M%S).dump"

# Find the project's Postgres container by the labels compose puts on it.
container="$(docker ps -q \
  --filter "label=com.docker.compose.project=$project" \
  --filter "label=com.docker.compose.service=postgres")"
if [[ -z "$container" ]]; then
  echo "No running postgres container in compose project '$project'." >&2
  exit 1
fi

# Custom format (-Fc) is compressed and restores with pg_restore, which can pick tables or schemas.
docker exec "$container" pg_dump -U realmweaver -d realmweaver -Fc > "$file"
echo "Dumped $(du -h "$file" | cut -f1) to $file"

# Upload with a plain HTTP PUT to the PAR URL; the object name is the folder plus the file name.
curl --fail --silent --show-error --upload-file "$file" "${BACKUP_URL}${project}/$(basename "$file")"
echo "Uploaded $project/$(basename "$file")"

# Keep the last three dumps on the VM too. The bucket's lifecycle rule ages out the remote copies.
ls -1t "$local_dir"/*.dump | tail -n +4 | xargs -r rm --
