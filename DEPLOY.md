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

## Publishing on time (Vercel Hobby)

Vercel's free plan runs the built-in cron (`/api/cron/daily`) only once a day, so scheduled posts need an
outside clock. Set up a free scheduler to call the publish check **every 5 minutes**:

- **URL:** `GET https://YOUR_APP_URL/api/publish`
- **Header:** `Authorization: Bearer $CRON_SECRET` (the same `CRON_SECRET` set in Vercel's environment variables)

Either of these works and costs nothing:

1. **cron-job.org:** create a cron job with the URL above, schedule "every 5 minutes", and under
   *Advanced → Headers* add `Authorization` with the value `Bearer <your CRON_SECRET>`.
2. **GitHub Actions:** add `CRON_SECRET` and `APP_URL` as repository secrets and commit
   `.github/workflows/publish.yml`:
   ```yaml
   name: Publish due posts
   on:
     schedule: [{ cron: "*/5 * * * *" }]
     workflow_dispatch:
   jobs:
     publish:
       runs-on: ubuntu-latest
       steps:
         - run: curl -fsS -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}" "${{ secrets.APP_URL }}/api/publish"
   ```
   (GitHub can run scheduled jobs a few minutes late when it's busy.)

Each check publishes at most one post with a video (uploads are slow) and leaves the rest for the next
check. Tables records when the last check ran (`lastPublishSweep` in settings). A send that gets cut off
is reported as failed after 10 minutes, so it can be retried with "Try again".

The daily cron still runs reminders, token renewals, inbox and channel sync, and clears notifications
and activity older than 90 days.
