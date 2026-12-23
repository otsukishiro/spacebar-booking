#!/usr/bin/env bash
# Brings the server to the newest published release; returns to the last good one if the new one is unhealthy.
# A systemd timer runs it every minute. By hand: sudo /opt/spacebar/update.sh
set -euo pipefail
cd "${SPACEBAR_DIR:-/opt/spacebar}"
exec 9>.lock
flock -n 9 || exit 0

set -a; . ./.env; set +a
: "${IMAGE:?set IMAGE in .env}"

release() { cat "$1" 2>/dev/null || true; }
# Only the app decides whether a release is healthy; a tunnel problem must not reject a good image.
start() {
  export IMAGE_REF=$1
  docker compose up -d --wait --wait-timeout 90 app && docker compose up -d tunnel
}

current=$(release current)
if ! docker pull -q "$IMAGE" >/dev/null; then
  echo "cannot pull $IMAGE" >&2
  # Registry unreachable: still make sure the last good release is running.
  [ -n "$current" ] && start "$current"
  exit 1
fi
latest=$(docker image inspect --format '{{index .RepoDigests 0}}' "$IMAGE")

[ "$latest" = "$(release rejected)" ] && latest=$current
[ -n "$latest" ] || { echo "no healthy release available" >&2; exit 1; }

if [ "$latest" = "$current" ]; then
  start "$current" 2>/dev/null
  exit 0
fi

echo "releasing $latest"
if start "$latest"; then
  echo "$latest" > current
  docker image prune -af --filter "until=168h" >/dev/null
  echo "released $latest"
else
  echo "$latest" > rejected
  echo "unhealthy, rejected $latest" >&2
  [ -n "$current" ] && start "$current" && echo "rolled back to $current" >&2
  exit 1
fi
