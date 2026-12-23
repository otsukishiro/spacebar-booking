#!/usr/bin/env bash
# Runs every browser suite at the same time against $BASE_URL. Usage: BASE_URL=http://localhost:3100 bash e2e/all.sh
cd "$(dirname "$0")/.." || exit 1
logs=$(mktemp -d); pids=()
node e2e/run.mjs > "$logs/flow" 2>&1 & pids+=($!)
VIEWPORT=desktop node e2e/ux-spec.mjs > "$logs/spec-desktop" 2>&1 & pids+=($!)
VIEWPORT=mobile node e2e/ux-spec.mjs > "$logs/spec-mobile" 2>&1 & pids+=($!)
node e2e/cases.mjs > "$logs/cases" 2>&1 & pids+=($!)
node e2e/axe.mjs > "$logs/axe" 2>&1 & pids+=($!)
status=0; for p in "${pids[@]}"; do wait "$p" || status=1; done
for f in "$logs"/*; do echo "== $(basename "$f")"; grep -v "^PASS" "$f"; done
exit $status
