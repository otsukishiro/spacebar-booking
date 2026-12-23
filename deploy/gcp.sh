#!/usr/bin/env bash
# Creates the free-tier VM on Google Cloud and installs SPACEBAR on it. Run it in Cloud Shell; safe to run again.
# Usage: bash deploy/gcp.sh PROJECT_ID
set -euo pipefail

project=${1:?usage: bash deploy/gcp.sh PROJECT_ID}
name=spacebar
# Free tier: one e2-micro, standard disk up to 30 GB, only in us-west1, us-central1 or us-east1.
region=us-west1
zone=us-west1-b
repo=https://github.com/otsukishiro/spacebar-booking.git

gc() { gcloud --project "$project" --quiet "$@"; }
exists() { gc "$@" >/dev/null 2>&1; }

echo "== APIs"
gc services enable compute.googleapis.com iap.googleapis.com

echo "== network (its own, so the default network's open SSH and RDP rules never apply)"
exists compute networks describe $name ||
  gc compute networks create $name --subnet-mode=custom
exists compute networks subnets describe $name --region=$region ||
  gc compute networks subnets create $name --network=$name --region=$region --range=10.10.0.0/24
# The only inbound rule: SSH through Google's Identity-Aware Proxy, which asks for your Google login.
exists compute firewall-rules describe $name-ssh-iap ||
  gc compute firewall-rules create $name-ssh-iap --network=$name --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20

echo "== VM"
exists compute instances describe $name --zone=$zone ||
  gc compute instances create $name --zone=$zone --machine-type=e2-micro \
    --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
    --boot-disk-size=30GB --boot-disk-type=pd-standard \
    --subnet=$name --no-service-account --no-scopes \
    --shielded-secure-boot --metadata=enable-oslogin=TRUE

ssh_vm() { gc compute ssh $name --zone=$zone --tunnel-through-iap "$@"; }

echo "== waiting for SSH"
for attempt in $(seq 20); do
  ssh_vm --command=true >/dev/null 2>&1 && break
  [ "$attempt" = 20 ] && { echo "SSH did not answer; run this script again in a minute" >&2; exit 1; }
  sleep 10
done

echo "== install (asks for the Cloudflare tunnel token)"
ssh_vm --command="set -e
  command -v git >/dev/null || { sudo apt-get update -q; sudo apt-get install -yq git; }
  if [ -d spacebar-booking ]; then git -C spacebar-booking pull -q --ff-only; else git clone -q $repo; fi
  sudo bash spacebar-booking/deploy/setup.sh" -- -t

echo "== inbound rules on this network"
gc compute firewall-rules list --filter="network:$name" --format="table(name,direction,sourceRanges.list(),allowed[].map().firewall_rule().list())"
