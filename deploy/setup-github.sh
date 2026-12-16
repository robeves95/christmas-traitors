#!/usr/bin/env bash
# Optional one-time setup so merges to main deploy themselves through GitHub Actions.
# Safe to re-run. Needs gcloud (project owner) and gh (repo admin). Run deploy.sh once first.
# Reuses Race Night's Workload Identity pool ("github") with its own provider, which trusts only
# this repository's main branch, and its own deploy service account. No keys are created.
set -euo pipefail
PROJECT="${PROJECT:-race-night-app}"
REPO="${REPO:-robeves95/christmas-traitors}"
g() { gcloud --project "$PROJECT" --quiet "$@"; }
N=$(g projects describe "$PROJECT" --format='value(projectNumber)')
DEPLOY_SA="traitors-deploy@$PROJECT.iam.gserviceaccount.com"
POOL="projects/$N/locations/global/workloadIdentityPools/github"

echo "==> Workload Identity provider (GitHub, $REPO main only)"
g iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  g iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
g iam workload-identity-pools providers describe traitors --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  g iam workload-identity-pools providers create-oidc traitors --location=global --workload-identity-pool=github \
    --display-name="GitHub (The Traitors)" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"

echo "==> Deploy service account"
g iam service-accounts describe "$DEPLOY_SA" >/dev/null 2>&1 || \
  g iam service-accounts create traitors-deploy --display-name="The Traitors (GitHub deploy)"
for role in roles/run.admin roles/cloudbuild.builds.editor roles/storage.admin roles/artifactregistry.repoAdmin \
            roles/serviceusage.serviceUsageConsumer roles/logging.viewer; do
  g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOY_SA" --role="$role" --condition=None >/dev/null
done
for acct in traitors-run traitors-build; do
  g iam service-accounts add-iam-policy-binding "$acct@$PROJECT.iam.gserviceaccount.com" \
    --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser >/dev/null
done
g iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO" >/dev/null

echo "==> GitHub repo variables"
gh variable set GCP_WIF_PROVIDER --repo "$REPO" --body "$POOL/providers/traitors"
gh variable set GCP_DEPLOY_SA --repo "$REPO" --body "$DEPLOY_SA"
echo "Done. Merges to main now test and deploy."
