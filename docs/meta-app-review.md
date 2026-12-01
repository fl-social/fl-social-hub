# Meta App Review: First Love Socials Connector

Goal: move the Meta app from **Testing** to **Live** with Advanced Access, so FL Social Hub receives every comment and DM instantly (webhooks), shows real names on Facebook comments, and anyone on the team can connect accounts without being an Instagram Tester.

App: **First Love Socials Connector** (app ID 2574783542948612, Instagram app ID 1642521740867508), owned by the **First Love Church** business portfolio.

## Already done

| Item | Status |
|---|---|
| Business verification (First Love Church) | ✅ Verified |
| Privacy policy URL | ✅ https://firstlovecenter.com/privacy |
| Terms of service URL | ✅ https://firstlovecenter.com/terms |
| Data deletion instructions URL | ✅ https://fl-social-hub.vercel.app/data-deletion |
| Category | ✅ Business and pages |
| Webhooks (Page + Instagram) pointed at FL Social Hub | ✅ https://fl-social-hub.vercel.app/api/meta/webhook |
| All 4 connected accounts subscribed to webhooks | ✅ |
| Permissions added and used at least once (API calls) | ✅ (publishing, inbox and analytics run every few minutes) |

## Still to do (in this order)

### 1. App icon (2 minutes)
App settings → **Basic** → App icon: upload a 1024×1024 PNG or JPG of the church or FL Social Hub logo. Save.

### 2. Become a Tech Provider (10 minutes)
Dashboard → **Become a Tech Provider**. Answer for First Love Church. Describe the app as *"an internal tool the church's media team uses to manage the church's own Facebook Pages and Instagram accounts"*. Meta asks this of every app that submits App Review.

### 3. A login for Meta's reviewers
Reviewers must be able to sign in to FL Social Hub and see each feature. FL Social Hub only lets in invited Google accounts.
- Create a Google account just for this, e.g. `fl-social-hub-review@gmail.com`, and invite it on the **Team** page as an **Admin** (so it sees Settings and Profile groups).
- Give the email and password to Meta in the App Review form's "testing instructions" (Meta keeps them private). Remove the account once the review is approved.

### 4. Record the screencasts
One short screen recording (1–2 minutes, no sound needed, English captions or a typed note help) for each group below. Use the live site, signed in as an admin.

**A. Connecting accounts (pages_show_list, business_management, instagram_basic, Facebook Login for Business)**
1. Profile groups → press **Connect Facebook & Instagram** on a group.
2. Show the Facebook dialog listing the church's Pages, approve.
3. Pick the Page and Instagram account for the group, press Save. Show them listed under "Automatic publishing".

**B. Publishing (pages_manage_posts, instagram_content_publish)**
1. New post → write a caption, add a photo, tick Facebook and Instagram, choose **Publish now**, submit.
2. Open the post: show "Published automatically" with links.
3. Click the links to show the live posts on Facebook and Instagram.

**C. Inbox: comments and replies (pages_read_engagement, pages_read_user_content, pages_manage_engagement, instagram_manage_comments, Business Asset User Profile Access)**
1. Open Inbox, filter Comments. Show comments from the church's Page and Instagram with the commenter's name.
2. Open one, type a reply, Send. Show the reply under the comment on Facebook/Instagram.

**D. Inbox: direct messages (pages_messaging, instagram_manage_messages, pages_manage_metadata)**
1. From a personal account, send a DM to the church's Page or Instagram.
2. Show it appearing in the FL Social Hub Inbox within seconds.
3. Reply from the Inbox and show the reply arriving on the phone.

**E. Analytics (read_insights / instagram_manage_insights, pages_read_engagement)**
1. Analytics → show Channel performance: followers, accounts reached, post views, engagement and top posts for the connected accounts.

**F. Instagram-only accounts (Instagram Login: instagram_business_basic, instagram_business_content_publish, instagram_business_manage_comments, instagram_business_manage_messages, instagram_business_manage_insights)**
1. Profile groups → **Connect Instagram only** → sign in with Instagram → back in FL Social Hub, show the account connected.
2. Repeat B–E briefly for that account (publish, a comment reply, a DM, analytics).

### 5. Submit App Review
App Review → **Requests** → request **Advanced Access** for each item below. Paste the matching description, attach the screencast, and add the reviewer login from step 3 in the testing instructions.

| Permission / feature | Screencast | Description to paste |
|---|---|---|
| pages_show_list | A | FL Social Hub lists the Facebook Pages the signed-in church admin manages so they can choose which Page belongs to each of the church's ministry groups. |
| business_management | A | Needed to read the church's Pages and Instagram accounts that belong to the First Love Church business portfolio when an admin connects them. |
| pages_manage_posts | B | The church's media team writes and approves posts in FL Social Hub; once approved, the post is published to the church's own Facebook Page at the scheduled time. |
| pages_read_engagement | C, E | Reads comments, reactions and post results on the church's own Page to show them in the team's shared Inbox and Analytics. |
| pages_read_user_content | C | Reads comments people leave on the church's Page posts so the media team can read and answer them from one Inbox. |
| pages_manage_engagement | C | Lets the media team reply to comments on the church's Page from FL Social Hub. |
| pages_messaging | D | Shows Messenger conversations with the church's Page in the team's Inbox and lets the team reply. Replies are only sent by a person, in response to someone who wrote to the church. |
| pages_manage_metadata | D | Subscribes the church's Page to webhooks so new comments and messages reach the Inbox immediately. |
| instagram_basic | A, E | Reads the church's Instagram account profile and posts (username, follower count, media) to connect it and show analytics. |
| instagram_content_publish | B | Publishes posts the church's media team has approved to the church's own Instagram account. |
| instagram_manage_comments | C | Shows comments on the church's Instagram posts in the team's Inbox and lets the team reply. |
| instagram_manage_messages | D | Shows Instagram Direct messages sent to the church's account in the team's Inbox and lets the team reply. |
| instagram_manage_insights / read_insights | E | Shows reach, views and engagement of the church's own accounts and posts in FL Social Hub's Analytics. |
| Business Asset User Profile Access | C | Shows the name of the person who commented or messaged the church, so the team knows who they are replying to. |
| instagram_business_basic | F | Same as instagram_basic, for church accounts connected with Instagram Login (no Facebook Page). |
| instagram_business_content_publish | F | Same as instagram_content_publish, for accounts connected with Instagram Login. |
| instagram_business_manage_comments | F | Same as instagram_manage_comments, for accounts connected with Instagram Login. |
| instagram_business_manage_messages | F | Same as instagram_manage_messages, for accounts connected with Instagram Login. |
| instagram_business_manage_insights | F | Same as instagram_manage_insights, for accounts connected with Instagram Login. |

Don't request the ads permissions (ads_management, ads_read). FL Social Hub doesn't use them.

### 6. After approval
- Dashboard → **Publish** the app (switch to Live).
- Nothing needs reconnecting. Webhooks start delivering everyone's comments and DMs, and Facebook comments show real names.
- Remove the reviewer account from the Team page.
- When the site moves to social.firstlovecenter.com, update in the Meta app: the Facebook Login redirect (`/api/meta/callback`), the Instagram Login redirect (`/api/instagram/callback`), the data deletion URL, and re-run `/api/meta/setup-webhooks` so webhooks point at the new address.

## Useful admin links (FL Social Hub)
- Re-run webhook setup: https://fl-social-hub.vercel.app/api/meta/setup-webhooks
- Connection health check: https://fl-social-hub.vercel.app/api/meta/check
