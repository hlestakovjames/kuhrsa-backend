#!/bin/sh
set -eu

# Refresh signatures before accepting traffic. Startup continues if the
# signature mirror is temporarily unavailable; health checks remain gated
# on clamd readiness and the service will not issue a clean verdict offline.
freshclam --stdout || true
clamd --foreground=true &
CLAMD_PID=$!
# Refresh virus definitions six times daily and notify clamd after updates.
freshclam --daemon --checks=6 --stdout &
FRESHCLAM_PID=$!
python /app/scanner.py &
API_PID=$!

wait "$API_PID"
kill "$FRESHCLAM_PID" 2>/dev/null || true
kill "$CLAMD_PID" 2>/dev/null || true
