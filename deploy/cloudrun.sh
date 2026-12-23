#!/usr/bin/env bash
# One-time Google Cloud setup: puts SPACEBAR on Cloud Run and lets GitHub Actions release to it without a stored key.
# Run it in Cloud Shell from a clone of this repository. Safe to run again.
# Usage: bash deploy/cloudrun.sh PROJECT_ID
set -euo pipefail

project=${1:?usage: bash deploy/cloudrun.sh PROJECT_ID}
github_repo=otsukishiro/spacebar-booking
name=spacebar
# us-central1 keeps Cloud Run, storage and outbound traffic inside the free tier.
region=us-central1
registry=$region-docker.pkg.dev
images=$registry/$project/$name
runtime=$name-run@$project.iam.gserviceaccount.com
deployer=$name-deploy@$project.iam.gserviceaccount.com

cd "$(dirname "$0")/.."

gc() { gcloud --project "$project" --quiet "$@"; }
exists() { gc "$@" >/dev/null 2>&1; }
# New accounts take a few seconds to become visible to other Google services.
retry() {
  for _ in 1 2 3 4 5 6; do "$@" >/dev/null 2>&1 && return; sleep 10; done
  "$@" >/dev/null
}

echo "== APIs (about a minute the first time)"
number=$(gc projects describe "$project" --format='value(projectNumber)')
gc services enable run.googleapis.com artifactregistry.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

echo "== image registry, keeping only recent images so storage stays small"
exists artifacts repositories describe $name --location=$region ||
  retry gc artifacts repositories create $name --location=$region --repository-format=docker
policy=$(mktemp)
cat > "$policy" <<'JSON'
[
  { "name": "keep-recent", "action": { "type": "Keep" }, "mostRecentVersions": { "keepCount": 3 } },
  { "name": "delete-old", "action": { "type": "Delete" }, "condition": { "tagState": "any", "olderThan": "1d" } }
]
JSON
gc artifacts repositories set-cleanup-policies $name --location=$region --policy="$policy" --no-dry-run >/dev/null
rm "$policy"

echo "== service accounts"
exists iam service-accounts describe "$runtime" || gc iam service-accounts create $name-run --display-name="SPACEBAR app (no permissions)"
exists iam service-accounts describe "$deployer" || gc iam service-accounts create $name-deploy --display-name="SPACEBAR releases from GitHub"

echo "== website"
if ! exists run services describe $name --region=$region; then
  version=$(git rev-parse HEAD)
  docker build -t "$images/app:$version" --build-arg APP_VERSION="$version" .
  gc auth configure-docker $registry
  docker push -q "$images/app:$version"
  # At most 2 small instances, and none while nobody visits, so a traffic spike cannot run up a bill.
  retry gc run deploy $name --region=$region --image="$images/app:$version" \
    --service-account="$runtime" --allow-unauthenticated \
    --cpu=1 --memory=512Mi --min-instances=0 --max-instances=2 --concurrency=80 --timeout=30 --cpu-boost \
    --startup-probe=httpGet.path=/api/health,httpGet.port=8080,periodSeconds=1,timeoutSeconds=1,failureThreshold=30
fi

echo "== what GitHub may do: push images here and release this one service"
retry gc artifacts repositories add-iam-policy-binding $name --location=$region --member="serviceAccount:$deployer" --role=roles/artifactregistry.writer
retry gc run services add-iam-policy-binding $name --region=$region --member="serviceAccount:$deployer" --role=roles/run.developer
retry gc iam service-accounts add-iam-policy-binding "$runtime" --member="serviceAccount:$deployer" --role=roles/iam.serviceAccountUser

echo "== trust: only the main branch of $github_repo"
exists iam workload-identity-pools describe github --location=global ||
  gc iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
exists iam workload-identity-pools providers describe $name --location=global --workload-identity-pool=github ||
  retry gc iam workload-identity-pools providers create-oidc $name --location=global --workload-identity-pool=github \
    --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository == '$github_repo' && assertion.ref == 'refs/heads/main'"
retry gc iam service-accounts add-iam-policy-binding "$deployer" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/github/attribute.repository/$github_repo"

url=$(gc run services describe $name --region=$region --format='value(status.url)')
echo
echo "Website: $url"
curl -fsS --retry 5 --retry-all-errors "$url/api/health" && echo || echo "The website is not answering yet; run this script again or check the Cloud Run logs." >&2
cat <<TEXT

Last step. Add these two variables (they are not secrets) at
https://github.com/$github_repo/settings/variables/actions

  GCP_PROJECT_ID      $project
  GCP_PROJECT_NUMBER  $number
TEXT
