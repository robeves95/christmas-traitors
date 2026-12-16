#!/usr/bin/env bash
# Deploys The Traitors to Google Cloud, next to Race Night in the same project. Safe to re-run.
#   ./deploy/deploy.sh                              (uses the defaults below)
#   ADMIN_PASSWORD='my pass' ./deploy/deploy.sh     (sets or rotates the facilitator password)
#   DEPLOY_ONLY=1 ./deploy/deploy.sh                (skips the one-time setup: used by GitHub Actions)
#
# What it creates (all separate from Race Night's own resources):
#   Cloud Run service "traitors", service accounts traitors-run and traitors-build,
#   bucket gs://<project>-traitors for photos and host audio, secrets tr-admin-password and
#   tr-session-secret. Game state lives in the existing (default) Firestore database under tr_state.
set -euo pipefail

PROJECT="${PROJECT:-race-night-app}"
REGION="${REGION:-europe-west2}"
SERVICE="${SERVICE:-traitors}"
BUCKET="${BUCKET:-${PROJECT}-traitors}"
SA_NAME="${SA_NAME:-traitors-run}"
SA="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"
BUILD_SA="traitors-build@${PROJECT}.iam.gserviceaccount.com"
cd "$(dirname "$0")/.."

g() { gcloud --project "$PROJECT" --quiet "$@"; }

if [ -z "${DEPLOY_ONLY:-}" ]; then
echo "==> Enabling APIs (already on for Race Night; harmless to repeat)"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com firestore.googleapis.com storage.googleapis.com

echo "==> Firestore: shares the (default) database; this app only touches tr_state"
g firestore databases describe --database='(default)' >/dev/null 2>&1 || \
  g firestore databases create --database='(default)' --location="$REGION" --type=firestore-native

echo "==> Runtime service account"
g iam service-accounts describe "$SA" >/dev/null 2>&1 || \
  g iam service-accounts create "$SA_NAME" --display-name="The Traitors (Cloud Run)"
g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role=roles/datastore.user --condition=None >/dev/null

echo "==> Build service account (Cloud Build)"
g iam service-accounts describe "$BUILD_SA" >/dev/null 2>&1 || \
  g iam service-accounts create traitors-build --display-name="The Traitors (Cloud Build)"
for role in roles/run.builder roles/logging.logWriter; do
  g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILD_SA" --role="$role" --condition=None >/dev/null
done
# The person deploying must be allowed to act as both accounts.
for acct in "$BUILD_SA" "$SA"; do
  g iam service-accounts add-iam-policy-binding "$acct" --member="user:$(gcloud config get-value account 2>/dev/null)" --role=roles/iam.serviceAccountUser >/dev/null 2>&1 || true
done

echo "==> Media bucket gs://$BUCKET (private: the app serves photos and audio itself)"
g storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 || \
  g storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access --public-access-prevention
g storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null

echo "==> Secrets"
secret() { # name value-if-new
  if ! g secrets describe "$1" >/dev/null 2>&1; then
    g secrets create "$1" --replication-policy=automatic >/dev/null
    printf '%s' "$2" | g secrets versions add "$1" --data-file=- >/dev/null
    echo "    created $1"
  fi
  g secrets add-iam-policy-binding "$1" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor >/dev/null
}
secret tr-session-secret "$(openssl rand -hex 32)"
if [ -n "${ADMIN_PASSWORD:-}" ]; then
  g secrets describe tr-admin-password >/dev/null 2>&1 && printf '%s' "$ADMIN_PASSWORD" | g secrets versions add tr-admin-password --data-file=- >/dev/null
fi
secret tr-admin-password "${ADMIN_PASSWORD:-$(openssl rand -base64 18 | tr -dc 'a-zA-Z0-9' | head -c 14)}"
fi

echo "==> Building and deploying Cloud Run service (scales to zero)"
# One instance at most: the live game is held in memory and saved to Firestore on every change.
deploy() { g run deploy "$SERVICE" --source . --region "$REGION" \
  --service-account "$SA" \
  --build-service-account "projects/$PROJECT/serviceAccounts/$BUILD_SA" \
  --allow-unauthenticated --no-invoker-iam-check \
  --min-instances 0 --max-instances 1 \
  --concurrency 250 --cpu 1 --memory 512Mi --timeout 3600 \
  --set-env-vars "MEDIA_BUCKET=$BUCKET,FIRESTORE_PREFIX=tr_" \
  --set-secrets "ADMIN_PASSWORD=tr-admin-password:latest,SESSION_SECRET=tr-session-secret:latest"; }
# New service accounts can take a minute to get their permissions, so a first deploy may need a retry.
deploy || { [ -z "${DEPLOY_ONLY:-}" ] && echo "    retrying in 60s (new permissions settling)" && sleep 60 && deploy; }

URL=$(g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
echo
echo "The Traitors is live:"
echo "  TV          : $URL/display"
echo "  Facilitator : $URL/admin"
echo "Password: gcloud secrets versions access latest --secret=tr-admin-password --project $PROJECT"
echo "On the night, set min instances to 1 so the TV never waits for a cold start:"
echo "  gcloud run services update $SERVICE --region $REGION --project $PROJECT --min-instances 1"
