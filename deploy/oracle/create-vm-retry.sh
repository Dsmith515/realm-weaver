#!/usr/bin/env bash
# Creates the Always Free A1 VM (D1 runbook, step 2), retrying until Oracle has capacity.
# Run it in OCI Cloud Shell, where the oci CLI is already signed in. It creates nothing paid:
# one VM.Standard.A1.Flex instance with the default boot volume, and stops at the first success.
#
#   bash create-vm-retry.sh check   -> shows what it would use, creates nothing
#   bash create-vm-retry.sh         -> tries every availability domain in turn until one works (Ctrl+C stops it)
#
# Safe to run again after Cloud Shell disconnects. Only one copy runs at a time (a lock in $HOME, which every Cloud
# Shell tab shares, released when the copy holding it ends), and it checks for the VM again before every attempt, so
# it also stops if you create the VM in the console while it runs.
set -uo pipefail

NAME=realm-weaver-vm
SHAPE=VM.Standard.A1.Flex
SIZES="2:12 1:6"                  # OCPUs:memory GB, tried in this order in every round
WAIT=60                           # seconds between attempts; more often risks Oracle's rate limits
SUBNET_NAME="public subnet-realm-weaver-vcn"
KEY="$HOME/realm-weaver.pub"      # your PUBLIC key, pasted into Cloud Shell (never the private one)

C="${OCI_TENANCY:?OCI_TENANCY is not set. Run this in OCI Cloud Shell.}"   # the root compartment

echo "Region: ${OCI_REGION:-unknown}"

[[ -s "$KEY" ]] || { echo "No public key at $KEY. Create it first (see the instructions)."; exit 1; }
grep -q '^ssh-ed25519 ' "$KEY" || { echo "$KEY doesn't look like an ed25519 public key."; exit 1; }

# Prints the state of a VM named $NAME that isn't terminated, or nothing if there is none. Fails if Oracle can't be asked.
vm_state() {
  local state
  state=$(oci compute instance list -c "$C" --all --display-name "$NAME" \
    --query "data[?\"lifecycle-state\"!='TERMINATED'] | [0].\"lifecycle-state\"" --raw-output 2>/dev/null) || return 1
  [[ "$state" == "null" ]] || printf '%s' "$state"
}

existing=$(vm_state) || { echo "Couldn't list the instances, so can't tell whether $NAME exists. Stopping."; exit 1; }
if [[ -n "$existing" ]]; then
  echo "$NAME already exists (state: $existing). Nothing to do."
  exit 0
fi

ads=$(oci iam availability-domain list -c "$C" --query 'data[].name' --raw-output | jq -r '.[]')
subnet=$(oci network subnet list -c "$C" --all \
  --query "data[?\"display-name\"=='$SUBNET_NAME'] | [0].id" --raw-output)
image_json=$(oci compute image list -c "$C" --all \
  --operating-system "Canonical Ubuntu" --operating-system-version "24.04" --shape "$SHAPE" \
  --sort-by TIMECREATED --sort-order DESC \
  --query "data[?!contains(\"display-name\", 'Minimal')] | [0].{id: id, name: \"display-name\"}")
image=$(jq -r '.id' <<<"$image_json")
image_name=$(jq -r '.name' <<<"$image_json")

[[ -n "$ads" ]] || { echo "Found no availability domains."; exit 1; }
[[ -n "$subnet" && "$subnet" != "null" ]] || { echo "Found no subnet named '$SUBNET_NAME'."; exit 1; }
[[ -n "$image" && "$image" != "null" ]] || { echo "Found no Ubuntu 24.04 image for $SHAPE."; exit 1; }

echo "Availability domains:"; sed 's/^/  /' <<<"$ads"
echo "Subnet:  $SUBNET_NAME"
echo "Image:   $image_name"
echo "Sizes:   $SIZES (OCPUs:GB)"
echo "Key:     $(cut -d' ' -f3- "$KEY")"
[[ "${1:-}" == "check" ]] && { echo "Check only: nothing created."; exit 0; }

# One copy at a time. Two copies would each pass the check above and could each create a VM: Oracle doesn't require
# display names to be unique. The lock lasts until this script ends, however it ends.
exec 9>"$HOME/.create-vm-retry.lock"
flock -n 9 || { echo "Another copy of this script is already running (in this or another Cloud Shell tab). Stopping."; exit 1; }

attempt=0
while true; do
  for size in $SIZES; do
    ocpus=${size%%:*}; mem=${size##*:}
    for ad in $ads; do
      attempt=$((attempt + 1))
      # Check again every time: the VM may have been created in the console since the last attempt.
      if ! existing=$(vm_state); then
        echo "$(date +%H:%M:%S) #$attempt couldn't check whether $NAME exists; skipping this attempt"
        sleep "$WAIT"; continue
      fi
      if [[ -n "$existing" ]]; then
        echo "$(date +%H:%M:%S) $NAME exists now (state: $existing), perhaps created in the console. Stopping."
        exit 0
      fi
      # --no-retry: one API call per attempt. Otherwise the CLI retries capacity errors itself, with
      # backoff, which makes one attempt take minutes and can trip Oracle's rate limit.
      out=$(oci compute instance launch --no-retry -c "$C" \
        --availability-domain "$ad" --display-name "$NAME" \
        --shape "$SHAPE" --shape-config "{\"ocpus\": $ocpus, \"memoryInGBs\": $mem}" \
        --subnet-id "$subnet" --assign-public-ip true \
        --image-id "$image" --ssh-authorized-keys-file "$KEY" 2>&1)
      if [[ $? -eq 0 ]]; then
        echo "$(date +%H:%M:%S) #$attempt ${ad##*:} ${ocpus}/${mem}GB: CREATED."
        echo "Open Compute -> Instances in the console and wait for Running."
        exit 0
      elif grep -qi 'out of .*capacity' <<<"$out"; then
        echo "$(date +%H:%M:%S) #$attempt ${ad##*:} ${ocpus}/${mem}GB: out of capacity"
      elif grep -qiE 'TooManyRequests|"status": 429' <<<"$out"; then
        echo "$(date +%H:%M:%S) #$attempt rate limited; waiting 5 minutes"
        sleep 300
      else
        echo "$out"
        echo "Unexpected error (above). Stopping, so nothing is retried blindly."
        exit 1
      fi
      sleep "$WAIT"
    done
  done
done
