#!/bin/sh
set -eu

mkdir -p /run/clamav /var/lib/clamav
chown -R clamav:clamav /run/clamav /var/lib/clamav

echo "Updating ClamAV signatures before accepting scans..."
freshclam --stdout --no-warnings

freshclam --daemon --quiet &
FRESHCLAM_PID=$!

clamd --config-file=/etc/clamav/clamd.conf --foreground=true &
CLAMD_PID=$!

cleanup() {
  kill "$CLAMD_PID" "$FRESHCLAM_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

ready=0
for attempt in $(seq 1 180); do
  if clamdscan --ping=1 --config-file=/etc/clamav/clamd.conf >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done

if [ "$ready" -ne 1 ]; then
  echo "ClamAV did not become ready; refusing to start the scanner API." >&2
  exit 1
fi

echo "ClamAV is ready; starting the authenticated scanner API."
node /app/server.mjs &
NODE_PID=$!
wait "$NODE_PID"
