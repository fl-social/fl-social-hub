# Deploying FL Social Hub to Google Cloud Run

Everything runs in the **FL Social Hub** Google Cloud project (`YOUR_GCP_PROJECT_ID`) on the free tier.

## One-time setup

1. **Billing (card required, free tier applies).** In Google Cloud console → Billing, link a billing
   account to the FL Social Hub project. Then create a budget alert (e.g. $1) so nobody is surprised.
2. **Turn on the services:**
   ```bash
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
     firestore.googleapis.com secretmanager.googleapis.com --project YOUR_GCP_PROJECT_ID
   ```
3. **Create the database** (Firestore, Native mode, free tier):
   ```bash
   gcloud firestore databases create --location=europe-west1 --project YOUR_GCP_PROJECT_ID
   ```
4. **OAuth client.** Google Auth Platform → Clients → Create client → *Web application*.
   Authorised redirect URIs:
   - `https://social.example.com/api/auth/callback/google`
   - `https://social.example.com/api/drive/callback`
   - `http://localhost:3000/api/auth/callback/google` and `http://localhost:3000/api/drive/callback` (local testing)
5. **Secrets:**
   ```bash
   openssl rand -base64 32 | gcloud secrets create AUTH_SECRET --data-file=- --project YOUR_GCP_PROJECT_ID
   printf '%s' 'PASTE_CLIENT_SECRET' | gcloud secrets create AUTH_GOOGLE_SECRET --data-file=- --project YOUR_GCP_PROJECT_ID
   ```
   Then give the Cloud Run service account access (Secret Manager Secret Accessor role).
6. **Custom domain.** Cloud Run → Manage custom domains → map `social.example.com`.
   Whoever manages the your domain's DNS adds the CNAME record Google shows.

## Deploy (and every update)

```bash
APP_URL=https://social.example.com \
AUTH_GOOGLE_ID=xxxxx.apps.googleusercontent.com \
ADMIN_EMAILS=admin@example.com \
./deploy.sh
```

## After the first deploy

- Sign in, then go to **Settings → Connect Google Drive** with the church's Google account.
- Invite the team on the **Team** page.
- Publish the Google sign-in screen (Google Auth Platform → Audience → Publish app) so sign-ins
  don't expire every 7 days.
