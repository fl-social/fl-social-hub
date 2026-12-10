#!/usr/bin/env bash
# Deploys FL Social Hub to Google Cloud Run (free tier) in the "FL Social Hub" Google Cloud project.
# Prerequisites (one-time, see DEPLOY.md): billing account linked, OAuth client created,
# and secrets AUTH_SECRET + AUTH_GOOGLE_SECRET stored in Secret Manager.
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT (your Google Cloud project ID)}"
REGION="${REGION:-europe-west1}"
SERVICE="${SERVICE:-fl-social-hub}"
APP_URL="${APP_URL:?Set APP_URL, e.g. https://social.example.com}"
AUTH_GOOGLE_ID="${AUTH_GOOGLE_ID:?Set AUTH_GOOGLE_ID (OAuth client ID)}"
ADMIN_EMAILS="${ADMIN_EMAILS:?Set ADMIN_EMAILS (comma-separated first admins)}"

gcloud run deploy "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --memory 512Mi \
  --timeout 3600 \
  --set-env-vars "DATA_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=$PROJECT,APP_URL=$APP_URL,AUTH_URL=$APP_URL,AUTH_GOOGLE_ID=$AUTH_GOOGLE_ID,ADMIN_EMAILS=$ADMIN_EMAILS" \
  --set-secrets "AUTH_SECRET=AUTH_SECRET:latest,AUTH_GOOGLE_SECRET=AUTH_GOOGLE_SECRET:latest"
