# FL Social Hub

A self-hosted social media workspace for a small volunteer media team. The team plans, writes, approves and publishes posts on several platforms in one place. It also handles comments and DMs and tracks how posts perform.

FL Social Hub was built by the media team at First Love Church and runs their church accounts day to day. It's published under the MIT license so other churches, nonprofits and small teams can run their own copy.

## What it does

- **Publish to six platforms.** Schedule and publish posts to YouTube (videos and Shorts), Facebook Pages (posts and Reels), Instagram (posts, carousels and Reels), TikTok, Pinterest and Telegram channels.
- **Plan everything in one place.** A planner and calendar cover campaigns, events and posts, with drag and drop. X, Snapchat, WhatsApp and Medium appear in the planner too and are marked for manual posting, since they have no usable publishing API. The planner can also import meeting minutes (Word or text) and turn them into planned items.
- **Approvals.** Drafts go through review before they publish, with roles and permissions for each team member.
- **Groups.** Accounts are organised into groups, such as separate ministries or branches, so each member sees only the groups they work on.
- **Shared inbox.** Facebook, Instagram, YouTube and Telegram comments and messages arrive in one inbox. Meta webhooks deliver them as they happen.
- **Analytics.** Reports, a weekly summary, highlights and suggested best times to post, with Excel export.
- **Media library.** Uploads with thumbnails, plus a Google Drive connection for pulling in large video files.
- **AI team assistant.** An optional assistant powered by Google Gemini, named whatever your team likes (an admin sets the name in Settings; ours is called Zaza). It answers questions about the team's work from a snapshot that respects each member's permissions. It can read images, PDFs, Word documents and voice notes, and it can propose posts and plan items.
- **Notifications.** In-app notifications, email, and a Telegram bot, plus a daily digest.

## Tech stack

Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS 4. Sign-in uses Auth.js (NextAuth v5) with Google; only invited accounts can get in. Data lives in Firestore, Turso (libSQL), or a local file store for development.

## Run it locally

```bash
npm install
npm run dev   # add a .env.local first if you want any of the settings below
```

Then open http://localhost:3000. Locally, data is saved to a `.data/` folder, so no database is needed to try it.

To skip Google sign-in while developing, set `DEV_LOGIN=true`. This only works when `NODE_ENV` is `development`.

## Configuration

Set these as environment variables. Every platform is optional: leave its keys out and that platform stays switched off.

| Area | Variables |
|---|---|
| Core | `APP_URL`, `AUTH_SECRET` (required), `ADMIN_EMAILS`, `OWNER_EMAIL`, `CRON_SECRET` (an outside scheduler calling `/api/publish` sends it as `Authorization: Bearer <CRON_SECRET>`) |
| Time zone | `CHURCH_TIME_ZONE`: the church's time zone as an IANA name (default `Africa/Accra`). Dates shown by the server, emails and notifications use it. People scheduling posts pick times in their own browser's zone. |
| Token encryption | `TOKEN_ENC_KEY`: a long random string used to encrypt saved account tokens (Drive, email sender, connected platforms). If it's missing, `AUTH_SECRET` is used. Keep it once set: changing it means reconnecting the accounts. |
| Google sign-in and Drive | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` |
| Data | `DATA_BACKEND` (`local`, `firestore` or `turso`), `GOOGLE_CLOUD_PROJECT`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` |
| Facebook and Instagram | `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_GRAPH_VERSION`, `META_SCOPES`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_SCOPES` |
| TikTok | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_SCOPES` |
| Pinterest | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` |
| Telegram | `TELEGRAM_BOT_TOKEN` |
| AI assistant | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_LIGHT_MODEL`, `ASSISTANT_NAME` (default name until an admin sets one in Settings) |
| Vercel to Google Cloud (optional) | `GCP_PROJECT_NUMBER`, `GCP_SERVICE_ACCOUNT_EMAIL`, `GCP_WORKLOAD_IDENTITY_POOL_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER_ID` |

YouTube publishing uses the same Google OAuth client as sign-in.

## Deploy

- **Google Cloud Run (free tier):** see [DEPLOY.md](DEPLOY.md) and `deploy.sh`.
- **Vercel:** `vercel.json` sets up the daily cron job (`/api/cron/daily`).

Getting Facebook and Instagram out of Meta's testing mode takes an App Review. [docs/meta-app-review.md](docs/meta-app-review.md) has the checklist we followed.

## Contributing

Issues and pull requests are welcome. If you run FL Social Hub for your own organisation, we'd love to hear about it.

## License

[MIT](LICENSE)
