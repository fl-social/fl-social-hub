export type Role = "admin" | "publisher" | "creator" | "viewer";

export const ROLES: { id: Role; label: string; description: string }[] = [
  { id: "admin", label: "Admin", description: "Everything: team, connections, settings, publishing." },
  { id: "publisher", label: "Publisher", description: "Approve and publish/schedule posts." },
  { id: "creator", label: "Creator", description: "Upload media, write drafts, send for approval." },
  { id: "viewer", label: "Viewer", description: "See the calendar and analytics only." },
];

export interface Member {
  id: string; // lower-cased email
  email: string;
  /** Name from Google; used only until the member fills in their own profile. */
  name?: string;
  /** Google profile picture. */
  image?: string;
  /** Profile the member edits themselves on /me. */
  firstName?: string;
  lastName?: string;
  nickname?: string;
  /** Which team they're on, e.g. "Video", "Design". Free text so new teams need no setup. */
  team?: string;
  /** Uploaded profile picture: a small JPEG data URL (resized in the browser to keep the record tiny). */
  photo?: string;
  role: Role;
  /** Platforms a publisher may publish to. Empty = all platforms. */
  platforms: string[];
  /** May reply to comments / DMs in the inbox (Phase 2). */
  canReply: boolean;
  /** Profile groups this member can work in. Missing/empty = all groups. */
  groups?: string[];
  /** Notification preferences; missing entries fall back to the defaults in NOTIFICATION_TYPES. */
  notify?: Partial<Record<NotificationType, { app: boolean; email: boolean }>>;
  invitedBy?: string;
  createdAt: string;
  lastSeenAt?: string;
}

export type NotificationType =
  | "approval_needed"
  | "post_reviewed"
  | "assigned"
  | "due_soon"
  | "event_soon"
  | "publish_failed"
  | "channel_disconnected";

export const NOTIFICATION_TYPES: {
  id: NotificationType;
  label: string;
  description: string;
  /** Who it applies to; others don't see the setting. */
  for: "everyone" | "approvers" | "admins";
  defaults: { app: boolean; email: boolean };
  /** Not sent until automatic publishing is switched on (Phase 2). */
  comingSoon?: boolean;
}[] = [
  { id: "approval_needed", label: "Posts waiting for my approval", description: "When someone sends a post for approval.", for: "approvers", defaults: { app: true, email: true } },
  { id: "post_reviewed", label: "My post was approved or sent back", description: "When a publisher approves or requests changes on your post.", for: "everyone", defaults: { app: true, email: true } },
  { id: "assigned", label: "I'm assigned to a plan item", description: "When someone assigns you content in the Planner.", for: "everyone", defaults: { app: true, email: true } },
  { id: "due_soon", label: "My plan items are due tomorrow", description: "A morning reminder for content due the next day.", for: "everyone", defaults: { app: true, email: true } },
  { id: "event_soon", label: "Upcoming events", description: "A heads-up three days before an event.", for: "everyone", defaults: { app: true, email: false } },
  { id: "publish_failed", label: "A post failed to publish", description: "If a channel rejects a post you created or approved.", for: "everyone", defaults: { app: true, email: true }, comingSoon: true },
  { id: "channel_disconnected", label: "A channel got disconnected", description: "When a social account needs reconnecting.", for: "admins", defaults: { app: true, email: true }, comingSoon: true },
];

export interface AppNotification {
  id: string;
  memberId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  createdAt: string;
  read?: boolean;
}

export type PostStatus =
  | "draft"
  | "pending_approval"
  | "changes_requested"
  | "approved"
  | "published";

export interface PlatformTarget {
  platform: string;
  /** Caption override for this platform; falls back to the post's base caption. */
  caption?: string;
  /** For manual platforms: link to the live post once someone has posted it. */
  postedUrl?: string;
  postedAt?: string;
  postedBy?: string;
  /** Platform-specific settings, e.g. YouTube format/title, TikTok privacy. */
  options?: Record<string, string | boolean | undefined>;
  /**
   * Automated publish state. "sending" (with sendingSince) is written before a send starts, so a run
   * that's cut off mid-upload shows up and is reported as failed after a while.
   */
  state?: "pending" | "sending" | "posted" | "failed";
  error?: string;
  /** Set when Tables published it automatically (rather than someone marking it posted). */
  auto?: boolean;
  /** When the current send started (state "sending"). */
  sendingSince?: string;
  /** How many times "Try again" was pressed; each attempt has its own claim. */
  retries?: number;
  /** Checks on an Instagram video that's still processing. */
  checks?: number;
  /** An Instagram video container still processing; the next run checks it instead of re-uploading. */
  igContainer?: string;
  igContainerAt?: string;
}

/** One entry in a post's review thread. */
export interface PostComment {
  id: string;
  /** Member id (email). */
  by: string;
  at: string;
  text: string;
  /** "changes" / "approved" come from a review, "edited" when the post is sent again after changes. */
  kind?: "comment" | "changes" | "approved" | "edited";
}

export interface Post {
  id: string;
  /** Profile group (brand) this post belongs to. Missing = the default group. */
  groupId?: string;
  title: string;
  caption: string;
  mediaIds: string[];
  targets: PlatformTarget[];
  scheduledAt?: string; // ISO
  /** "now" = publish as soon as it's approved; otherwise at scheduledAt. */
  publishMode?: "draft" | "now" | "schedule";
  /** "same" = one caption everywhere; "custom" = per-platform captions. */
  captionMode?: "same" | "custom";
  /** Cover image (uploaded or captured from a video frame) for platforms that support one. */
  thumbnail?: { mediaId: string; frameTime?: number };
  status: PostStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  /** The latest review note (older posts only have this; newer ones also keep the full thread in comments). */
  reviewNote?: string;
  /** Review thread: comments, requested changes, approvals and edits, oldest first. */
  comments?: PostComment[];
  /** Set on posts created by a repeating series (src/lib/recurring.ts). */
  recurringSeriesId?: string;
}

export interface MediaItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  storage: "drive" | "local";
  driveFileId?: string;
  driveFolderId?: string;
  durationMs?: number;
  width?: number;
  height?: number;
  uploadedBy: string;
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target?: string;
  detail?: string;
}

export interface Campaign {
  id: string;
  groupId?: string;
  name: string;
  /** Hex colour chosen by the team; used across the planner and main calendar. */
  color: string;
  description?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  createdBy: string;
  createdAt: string;
}

export type PlanStatus = "idea" | "planned" | "in_progress" | "ready" | "done";

export const PLAN_STATUSES: { id: PlanStatus; label: string; doodle: "bulb" | "calendar" | "clapper" | "check" | "party" }[] = [
  { id: "idea", label: "Ideas", doodle: "bulb" },
  { id: "planned", label: "Planned", doodle: "calendar" },
  { id: "in_progress", label: "In progress", doodle: "clapper" },
  { id: "ready", label: "Ready", doodle: "check" },
  { id: "done", label: "Done", doodle: "party" },
];

/** A placeholder for content that should go out on a given day; can be turned into a draft post. */
export interface PlanItem {
  id: string;
  groupId?: string;
  title: string;
  notes?: string;
  campaignId?: string;
  platforms: string[];
  publishDate?: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD (when the content must be ready)
  assignee?: string; // member id (email)
  status: PlanStatus;
  postId?: string; // draft post created from this item
  source: "manual" | "minutes";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** A notable date (service, convention, outreach…) shown on the calendar; can seed a campaign. */
export interface ChurchEvent {
  id: string;
  groupId?: string;
  title: string;
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD for multi-day events
  time?: string; // HH:MM
  location?: string;
  notes?: string;
  color: string;
  campaignId?: string;
  createdBy: string;
  createdAt: string;
}

/** A brand / ministry whose channels the media team manages, e.g. "Meeting God". */
export interface ProfileGroup {
  id: string;
  name: string;
  color: string;
  description?: string;
  /** The church-wide group that older content without a group belongs to. */
  isDefault?: boolean;
  /** The accounts this group posts to, one per platform (connected for auto-publishing in Phase 2). */
  accounts: GroupAccount[];
  createdBy: string;
  createdAt: string;
}

export interface GroupAccount {
  platform: string;
  /** Handle or page name as shown on the platform, e.g. "@meetinggod". */
  handle: string;
  url?: string;
  /** Filled in when the account is connected for automatic publishing (Phase 2). */
  connected?: boolean;
}

export interface DriveSettings {
  connectedEmail?: string;
  refreshToken?: string;
  rootFolderId?: string;
  connectedAt?: string;
  connectedBy?: string;
}

/* ---------- inbox ---------- */

export type InboxCategory = "prayer" | "question" | "testimony" | "feedback" | "complaint" | "event" | "partnership" | "spam" | "other";
export type Sentiment = "positive" | "neutral" | "negative";

export const INBOX_CATEGORIES: { id: InboxCategory; label: string; doodle: "sprout" | "bulb" | "party" | "chat" | "alarm" | "calendar" | "team" | "key" | "letter" }[] = [
  { id: "prayer", label: "Prayer requests", doodle: "sprout" },
  { id: "question", label: "Questions", doodle: "bulb" },
  { id: "testimony", label: "Testimonies & praise", doodle: "party" },
  { id: "feedback", label: "Feedback", doodle: "chat" },
  { id: "complaint", label: "Complaints", doodle: "alarm" },
  { id: "event", label: "Event info", doodle: "calendar" },
  { id: "partnership", label: "Partnership & giving", doodle: "team" },
  { id: "spam", label: "Spam", doodle: "key" },
  { id: "other", label: "Other", doodle: "letter" },
];

export const SENTIMENTS: { id: Sentiment; label: string }[] = [
  { id: "positive", label: "Positive" },
  { id: "neutral", label: "Neutral" },
  { id: "negative", label: "Needs care" },
];

/** A comment or direct message from a connected channel. */
export interface InboxMessage {
  id: string;
  groupId?: string;
  platform: string;
  kind: "comment" | "message";
  author: { name: string; handle?: string; avatar?: string };
  text: string;
  receivedAt: string;
  /** For comments: the post it was left on. */
  postTitle?: string;
  permalink?: string;
  read: boolean;
  readBy?: string;
  flagged: boolean;
  assignee?: string;
  assignedBy?: string;
  /** Set by Zaza's automatic grouping (or by a person). */
  category?: InboxCategory;
  sentiment?: Sentiment;
  /** Example data for trying the inbox locally. Never created in production. */
  sample?: boolean;
  /** Where it came from on the platform, so a reply can be sent back (Telegram: chat and message ids). */
  source?: { chatId: string; messageId: number };
  /** Facebook/Instagram: what to reply to (connection id, item type, platform id, and the person for DMs). */
  ref?: { conn: string; type: "fb_comment" | "ig_comment" | "fb_dm" | "ig_dm" | "yt_comment"; id: string; to?: string };
  /** Replies the team sent from Tables. */
  replies?: { by: string; text: string; at: string }[];
}
