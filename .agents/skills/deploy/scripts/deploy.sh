#!/usr/bin/env bash
set -euo pipefail

GCP_PROJECT="${GCP_PROJECT:-noted-cortex-235605}"
GCP_ZONE="${GCP_ZONE:-us-west1-b}"
GCP_VM="${GCP_VM:-controltower-vm}"
REMOTE_DIR="${REMOTE_DIR:-~/controltower}"
HEALTH_PATH="${HEALTH_PATH:-/}"

if command -v gcloud >/dev/null 2>&1; then
  GCLOUD="$(command -v gcloud)"
elif [[ -x "$HOME/.local/share/google-cloud-sdk/bin/gcloud" ]]; then
  GCLOUD="$HOME/.local/share/google-cloud-sdk/bin/gcloud"
else
  echo "Error: gcloud CLI not found in PATH or ~/.local/share/google-cloud-sdk/bin/gcloud" >&2
  exit 1
fi

echo "==> Checking VM status for ${GCP_VM} (${GCP_PROJECT} / ${GCP_ZONE})..."
VM_INFO="$("$GCLOUD" compute instances describe "$GCP_VM" \
  --project="$GCP_PROJECT" \
  --zone="$GCP_ZONE" \
  --format="value(status,networkInterfaces[0].accessConfigs[0].natIP)")"

VM_STATUS="$(awk '{print $1}' <<<"$VM_INFO")"
EXTERNAL_IP="$(awk '{print $2}' <<<"$VM_INFO")"

if [[ "$VM_STATUS" != "RUNNING" ]]; then
  echo "Error: VM ${GCP_VM} is not RUNNING (status: ${VM_STATUS:-UNKNOWN})" >&2
  exit 1
fi

if [[ -z "$EXTERNAL_IP" ]]; then
  echo "Error: Could not determine external IP for ${GCP_VM}" >&2
  exit 1
fi

echo "==> VM is RUNNING at ${EXTERNAL_IP}"
echo "==> Pulling latest code and rebuilding container on ${GCP_VM}..."

REMOTE_CMD="set -euo pipefail
cd ${REMOTE_DIR}
git fetch origin main
git pull --ff-only origin main
echo \"Remote HEAD: \$(git rev-parse --short HEAD)\"
sudo docker compose up -d --build
sudo docker compose ps"

"$GCLOUD" compute ssh "$GCP_VM" \
  --project="$GCP_PROJECT" \
  --zone="$GCP_ZONE" \
  --quiet \
  --command="$REMOTE_CMD"

SITE_URL="${SITE_URL:-https://allicinlabs.com}"
URL="${SITE_URL%/}${HEALTH_PATH}"
echo "==> Verifying live endpoint: ${URL}"

HTTP_CODE=""
for attempt in 1 2 3 4 5 6; do
  HTTP_CODE="$(curl -sSL -o /dev/null -w "%{http_code}" --max-time 10 "$URL" || true)"
  if [[ "$HTTP_CODE" == "200" ]]; then
    echo "==> Deploy succeeded! Live at: ${URL} (HTTP ${HTTP_CODE})"
    exit 0
  fi
  echo "    Attempt ${attempt}/6 returned HTTP ${HTTP_CODE:-ERR}, retrying in 3s..."
  sleep 3
done

echo "Error: Live verification failed for ${URL} (last HTTP status: ${HTTP_CODE:-ERR})" >&2
exit 1
