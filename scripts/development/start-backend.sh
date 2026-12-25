#!/usr/bin/env bash
# Description: Start the Azurite storage emulator (Docker) and the Functions host (waits for :7071)
# nohup: the host must outlive this script for later CI steps.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
FUNCTIONS_HOST_LOG="${FUNCTIONS_HOST_LOG:-/tmp/func.log}"

"$ROOT/scripts/development/start-azurite.sh"

# Every local test runs as the one SKIP_AUTH dev user, so the per-rider budgets for uploads (#549),
# map loads, exports and requests as a whole are raised here; the deployed app never sets them and keeps the defaults.
export UPLOAD_RATE_LIMIT_PER_HOUR="${UPLOAD_RATE_LIMIT_PER_HOUR:-1000000}"
export DOWNLOAD_RATE_LIMIT_PER_HOUR="${DOWNLOAD_RATE_LIMIT_PER_HOUR:-1000000}"
export REQUEST_RATE_LIMIT_PER_HOUR="${REQUEST_RATE_LIMIT_PER_HOUR:-1000000}"

echo "==> Starting Functions host..."
(cd "$ROOT/functions" && nohup func start >"$FUNCTIONS_HOST_LOG" 2>&1 &)

echo "==> Waiting for the Functions host on http://localhost:7071 (up to 2 min)..."
for _ in $(seq 1 60); do
  if curl -sS -o /dev/null http://localhost:7071/api/v1/me 2>/dev/null; then
    echo "==> Functions host is up."
    exit 0
  fi
  sleep 2
done

echo "ERROR: Functions host did not start. Recent log:" >&2
tail -n 50 "$FUNCTIONS_HOST_LOG" >&2 || true
exit 1
