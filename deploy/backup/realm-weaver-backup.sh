#!/usr/bin/env bash
# Dumps one environment's database and uploads it off the VM (ADR 0014, backups).
#   realm-weaver-backup.sh staging     (the demo isn't backed up: ADR 0014, 2026-12-09 amendment)
# Runs nightly from realm-weaver-backup@.timer. Runbook and restore steps: docs/deploy/d1-first-deploy.md, step 8.
#
# Where it uploads is set in /srv/realm-weaver/backup.env (chmod 600: it holds credentials). One of:
#   S3-compatible storage (Cloudflare R2, AWS S3, Backblaze B2, MinIO, Oracle's S3 API):
#     S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
#     S3_BUCKET=realm-weaver-backups
#     S3_ACCESS_KEY_ID=...
#     S3_SECRET_ACCESS_KEY=...
#     S3_REGION=auto                     (R2 uses "auto"; AWS needs the bucket's region)
#   or an Oracle pre-authenticated request URL, write-only, ending in "/o/":
#     BACKUP_URL=https://objectstorage...
set -euo pipefail

project="${1:?usage: realm-weaver-backup.sh <demo|staging>}"
env_file="${BACKUP_ENV_FILE:-/srv/realm-weaver/backup.env}"
backups_dir="${BACKUP_DIR:-/srv/realm-weaver/backups}"
# The AWS CLI runs in a container, so nothing is installed on the host. Pinned, so an upgrade is a deliberate change.
aws_cli_image="${AWS_CLI_IMAGE:-amazon/aws-cli:2.43.3}"

# shellcheck source=/dev/null
source "$env_file"
# Check where to upload before dumping, so a misconfigured target fails fast.
if [[ -n "${S3_ENDPOINT:-}" ]]; then
  : "${S3_BUCKET:?set S3_BUCKET in $env_file}" "${S3_ACCESS_KEY_ID:?set S3_ACCESS_KEY_ID in $env_file}"     "${S3_SECRET_ACCESS_KEY:?set S3_SECRET_ACCESS_KEY in $env_file}"
elif [[ -z "${BACKUP_URL:-}" ]]; then
  echo "Set S3_ENDPOINT (and its keys) or BACKUP_URL in $env_file." >&2
  exit 1
fi

local_dir="$backups_dir/$project"
mkdir -p "$local_dir"
name="$project-$(date -u +%Y%m%d-%H%M%S).dump"
file="$local_dir/$name"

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

if [[ -n "${S3_ENDPOINT:-}" ]]; then
  # The keys reach the container as environment variables named without values (-e NAME), so they never appear in
  # the process list. The two checksum settings keep newer AWS CLIs compatible with S3-like services such as R2.
  AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
  AWS_DEFAULT_REGION="${S3_REGION:-auto}" \
  docker run --rm \
    -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION \
    -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    -v "$local_dir:/backups:ro" \
    "$aws_cli_image" s3 cp "/backups/$name" "s3://$S3_BUCKET/$project/$name" \
    --endpoint-url "$S3_ENDPOINT" --only-show-errors
else
  # A plain HTTP PUT to the pre-authenticated URL; the object name is the folder plus the file name.
  curl --fail --silent --show-error --upload-file "$file" "${BACKUP_URL}${project}/$name"
fi
echo "Uploaded $project/$name"

# Keep the last three dumps on the VM too. The bucket's lifecycle rule ages out the remote copies.
ls -1t "$local_dir"/*.dump | tail -n +4 | xargs -r rm --
