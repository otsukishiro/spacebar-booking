#!/usr/bin/env bash
# One-time server setup for Ubuntu or Debian (amd64 or arm64). Safe to run again.
# Usage, from a clone of this repository: sudo bash deploy/setup.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
src=$(cd "$(dirname "$0")" && pwd)
dir=/opt/spacebar

echo "== packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl unattended-upgrades
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
systemctl enable --now docker

# Free-tier machines have about 1 GB of memory.
if [ -z "$(swapon --show)" ]; then
  echo "== swap"
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== files"
install -d -m 700 "$dir"
install -m 644 "$src/compose.yaml" "$dir/compose.yaml"
install -m 755 "$src/update.sh" "$dir/update.sh"
[ -f "$dir/.env" ] || install -m 600 "$src/.env.example" "$dir/.env"

if ! grep -q '^TUNNEL_TOKEN=.' "$dir/.env"; then
  read -rsp "Paste the Cloudflare tunnel token (hidden): " token < /dev/tty; echo
  [ -n "$token" ] || { echo "no token given" >&2; exit 1; }
  sed -i '/^TUNNEL_TOKEN=/d' "$dir/.env"
  printf 'TUNNEL_TOKEN=%s\n' "$token" >> "$dir/.env"
fi

echo "== automatic releases"
cat > /etc/systemd/system/spacebar-update.service <<UNIT
[Unit]
Description=Release the newest SPACEBAR image
Wants=network-online.target
After=docker.service network-online.target

[Service]
Type=oneshot
ExecStart=$dir/update.sh
UNIT
cat > /etc/systemd/system/spacebar-update.timer <<UNIT
[Unit]
Description=Check for a new SPACEBAR release every minute

[Timer]
OnBootSec=30s
OnUnitInactiveSec=60s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload

echo "== first release"
"$dir/update.sh"
systemctl enable --now spacebar-update.timer
IMAGE_REF=$(cat "$dir/current") docker compose --project-directory "$dir" ps
