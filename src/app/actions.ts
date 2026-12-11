"use server";

import { after } from "next/server";
import { publishPost } from "@/lib/publisher";
import { displayName } from "@/lib/member-name";
import { sendMail } from "@/lib/mailer";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import {
  deletePost, getPost, listMembers, logActivity, removeMember, saveMember, savePost, findMember, updatePost,
} from "@/lib/data";
import { churchTimeZone, dateClock, zonedTimeToIso } from "@/lib/clock";
import { COMMENT_MAX, threadOf } from "@/lib/post-comments";
import { newId, nowIso } from "@/lib/db";
import { assertGroupAccess, groupScope, listGroups, newItemGroup } from "@/lib/groups";
import { approversFor, notify } from "@/lib/notify";
import { PLATFORMS, platformById } from "@/lib/platforms";
import { PLATFORM_SETTINGS, cleanOptions, validateOptions } from "@/lib/platform-settings";
import type { Member, Post, PostComment, PostStatus, Role } from "@/lib/types";

/* ---------- auth ---------- */

export async function signInWithGoogle() {
  await signIn("google", { redirectTo: "/" });
}

export async function devSignIn(formData: FormData) {
  await signIn("dev", { email: String(formData.get("email") ?? ""), redirectTo: "/" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

/* ---------- team ---------- */

const RoleSchema = z.enum(["admin", "publisher", "creator", "viewer"]);
const platformIds = PLATFORMS.map((p) => p.id);

/**
 * What a form action returns: `error` is shown next to the form (rules like "the team needs an admin"
 * aren't crashes), `ok` is a short success note.
 */
export type FormState = { error?: string; ok?: string } | undefined;

export async function inviteMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.manageTeam(me)) return { error: "Only admins can invite people." };
  const email = z.string().email().safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "That doesn't look like an email address." };
  const role = RoleSchema.safeParse(formData.get("role"));
  if (!role.success) return { error: "Pick a role." };
  if (await findMember(email.data)) return { error: `${email.data} is already on the team.` };
  const m: Member = {
    id: email.data, email: email.data, role: role.data, platforms: [], canReply: role.data === "admin" || role.data === "publisher",
    invitedBy: me.id, createdAt: nowIso(),
  };
  await saveMember(m);
  await logActivity(me.id, "invited", m.email, m.role);
  const sent = await sendInvite(m, me).catch((e) => { console.warn("[invite] email failed", m.email, e); return false; });
  revalidatePath("/team");
  redirect(`/team?invite=${sent ? "sent" : "unsent"}&to=${encodeURIComponent(m.email)}`);
}

const ROLE_WORDS: Record<string, string> = {
  admin: "an admin (you can manage the team, settings and connections)",
  publisher: "a publisher (you can approve and publish posts)",
  creator: "a creator (you can plan and draft posts)",
  viewer: "a viewer (you can see plans, posts and analytics)",
};

/** Email a new teammate their invitation (sent from the church's connected Gmail). */
async function sendInvite(m: Member, by: Member) {
  return sendMail(
    m.email,
    "You're invited to Tables",
    `${displayName(by)} added you to Tables, First Love Church's social media workspace, as ${ROLE_WORDS[m.role] ?? m.role}.\n\n` +
      `Sign in with your Google account ${m.email} to get started. You'll find the content calendar, the planner, the shared inbox and analytics for the church's channels.`,
    "/login",
    { button: "Sign in to Tables", footer: "You're getting this because someone on First Love Church's media team invited you. If you weren't expecting it, you can ignore this email." },
  );
}

/** Team page: send the invitation email again. */
export async function resendInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.manageTeam(me)) return { error: "Only admins can invite people." };
  const m = await findMember(String(formData.get("id") ?? ""));
  if (!m) return { error: "That person isn't on the team any more." };
  const sent = await sendInvite(m, me).catch((e) => { console.warn("[invite] resend failed", m.email, e); return false; });
  await logActivity(me.id, "resent invitation to", m.email);
  redirect(`/team?invite=${sent ? "sent" : "unsent"}&to=${encodeURIComponent(m.email)}`);
}

export async function updateMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.manageTeam(me)) return { error: "Only admins can change roles." };
  const id = String(formData.get("id"));
  const m = await findMember(id);
  if (!m) return { error: "That person isn't on the team any more." };
  const parsed = RoleSchema.safeParse(formData.get("role"));
  if (!parsed.success) return { error: "Pick a role." };
  const role = parsed.data as Role;
  const admins = (await listMembers()).filter((x) => x.role === "admin");
  if (m.role === "admin" && role !== "admin" && admins.length <= 1) return { error: "The team needs at least one admin. Make someone else an admin first." };
  const platforms = formData.getAll("platforms").map(String).filter((p) => platformIds.includes(p));
  const known = new Set((await listGroups()).map((g) => g.id));
  const groups = formData.getAll("groups").map(String).filter((g) => known.has(g));
  await saveMember({ ...m, role, platforms, groups, canReply: formData.get("canReply") === "on" });
  await logActivity(me.id, "updated access for", displayName(m), role);
  revalidatePath("/team");
  return { ok: `Saved. ${displayName(m)} is now ${ROLES_LABEL[role] ?? role}.` };
}

const ROLES_LABEL: Record<string, string> = { admin: "an admin", publisher: "a publisher", creator: "a creator", viewer: "a viewer" };

export async function removeMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.manageTeam(me)) return { error: "Only admins can remove people." };
  const id = String(formData.get("id"));
  if (id === me.id) return { error: "You can't remove yourself. Ask another admin to do it." };
  const m = await findMember(id);
  if (m?.role === "admin" && (await listMembers()).filter((x) => x.role === "admin").length <= 1) {
    return { error: "The team needs at least one admin. Make someone else an admin first." };
  }
  await removeMember(id);
  await logActivity(me.id, "removed", m ? displayName(m) : id, m && displayName(m) !== m.email ? m.email : undefined);
  revalidatePath("/team");
  return undefined;
}

/* ---------- posts ---------- */

const PostInput = z.object({
  title: z.string().trim().min(1, "Give the post a title").max(200),
  caption: z.string().max(100000),
  mediaIds: z.array(z.string()).max(20),
  platforms: z.array(z.enum(platformIds as [string, ...string[]])).min(1, "Pick at least one platform"),
  overrides: z.record(z.string(), z.string()),
  scheduledAt: z.string().optional(),
});

function parsePostForm(formData: FormData) {
  const overrides: Record<string, string> = {};
  for (const p of platformIds) {
    const v = formData.get(`caption_${p}`);
    if (typeof v === "string" && v.trim()) overrides[p] = v;
  }
  const when = String(formData.get("scheduledAt") ?? "");
  let scheduledAt: string | undefined;
  if (when) {
    // datetime-local has no time zone: read it in the person's own zone. With the zone's name (timeZone,
    // from the browser) the offset is the one in force on that date, so a post scheduled across a
    // daylight-saving change still goes out at the time they picked.
    const zone = String(formData.get("timeZone") ?? "").trim();
    const zoned = zone ? zonedTimeToIso(when, zone) : null;
    if (zoned) scheduledAt = zoned;
    else {
      const tz = Number(formData.get("tzOffset") ?? 0); // minutes, from the browser (today's offset)
      const local = new Date(when + "Z");
      scheduledAt = new Date(local.getTime() + (Number.isFinite(tz) ? tz : 0) * 60_000).toISOString();
    }
    if (Number.isNaN(Date.parse(scheduledAt))) throw new Error("That date and time doesn't look right.");
  }
  return PostInput.parse({
    title: formData.get("title"),
    caption: String(formData.get("caption") ?? ""),
    mediaIds: formData.getAll("mediaIds").map(String),
    platforms: formData.getAll("platforms").map(String),
    overrides,
    scheduledAt,
  });
}

/** A rule broken while saving (shown to the person, not logged as a crash). */
class RuleError extends Error {}

/** "Wed 1 Jul, 6:30 pm GMT": a time in the church's zone, for emails and notifications. */
function churchTime(iso: string) {
  const zone = churchTimeZone();
  const short = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "short" }).formatToParts(new Date(iso)).find((p) => p.type === "timeZoneName")?.value;
  return `${dateClock(iso, { weekday: "short", day: "numeric", month: "short" }, zone)}${short ? ` ${short}` : ""}`;
}

/** A friendly note naming the platforms this member can't publish to, or null when they may publish to all of them. */
function platformsNotAllowed(me: Member, platforms: string[], fix = "Ask a publisher who looks after them.") {
  const names = platforms.filter((p) => platformById(p) && !can.publishTo(me, p)).map((p) => platformById(p)!.name);
  return names.length ? `You can't publish to ${names.join(", ")}. ${fix}` : null;
}

const errorText = (e: unknown) => (e instanceof z.ZodError ? e.issues[0].message : (e as Error).message);

export async function savePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.createPost(me)) return { error: "You don't have permission to create posts." };
  let input;
  try {
    input = parsePostForm(formData);
  } catch (e) {
    return { error: errorText(e) };
  }
  const captionMode = formData.get("captionMode") === "custom" ? "custom" : "same";
  if (captionMode === "same") input.overrides = {};

  // Per-platform settings (YouTube format/title, TikTok privacy, …)
  let rawOptions: Record<string, unknown> = {};
  try { rawOptions = JSON.parse(String(formData.get("options") || "{}")); } catch { /* ignore malformed */ }
  const options = Object.fromEntries(input.platforms.map((p) => [p, cleanOptions(p, rawOptions[p])]));
  for (const p of input.platforms) {
    const info = platformById(p)!;
    const err = validateOptions(p, info.name, options[p]);
    if (err) return { error: err };
    if (!PLATFORM_SETTINGS[p]?.captionLabel(options[p])) continue; // e.g. YouTube Shorts use the title instead
    const text = input.overrides[p] ?? input.caption;
    if (text.length > info.captionLimit) return { error: `${info.name} caption is ${text.length} characters (limit ${info.captionLimit}).` };
  }

  let thumbnail: Post["thumbnail"];
  try {
    const t = JSON.parse(String(formData.get("thumbnail") || "null"));
    if (t && typeof t.mediaId === "string" && /^[\w-]{4,64}$/.test(t.mediaId)) {
      thumbnail = { mediaId: t.mediaId, frameTime: typeof t.frameTime === "number" && t.frameTime >= 0 ? Math.round(t.frameTime * 10) / 10 : undefined };
    }
  } catch { /* ignore malformed */ }

  const id = String(formData.get("id") ?? "");
  // "draft" | "now" | "schedule" (older forms sent "save" / "submit")
  const rawIntent = String(formData.get("intent") ?? "draft");
  const publishMode: Post["publishMode"] = rawIntent === "now" ? "now" : rawIntent === "schedule" || rawIntent === "submit" ? "schedule" : "draft";
  const intent = publishMode === "draft" ? "save" : "submit";
  if (publishMode === "schedule" && !input.scheduledAt) return { error: "Pick a date and time to schedule it." };
  const scheduledAt = publishMode === "now" ? nowIso() : input.scheduledAt;
  const existing = id ? await getPost(id) : null;
  if (id && !existing) return { error: "This post was deleted, so it can't be saved. Copy your text and start a new post." };
  if (existing && !can.editPost(me, existing)) return { error: "You can't edit this post." };
  if (existing) { try { await assertGroupAccess(me, existing); } catch (e) { return { error: (e as Error).message }; } }

  const scope = await groupScope(me);
  const groupId = String(formData.get("groupId") ?? "") || existing?.groupId || newItemGroup(scope);
  if (!scope.groups.some((g) => g.id === groupId) && groupId !== existing?.groupId) return { error: "You don't have access to that profile group." };

  const status: PostStatus = intent === "submit" ? (can.approve(me) ? "approved" : "pending_approval") : existing?.status === "published" ? "published" : "draft";
  if (status === "approved") { const blocked = platformsNotAllowed(me, input.platforms, "Take those platforms off, or ask a publisher who looks after them."); if (blocked) return { error: blocked }; }

  /**
   * The saved post, built on the latest stored copy (`fresh`) so what the publisher wrote in the
   * meantime (a platform marked "sending" or "posted", its link, retries) is kept, never wiped.
   */
  let prevStatus: PostStatus | undefined = existing?.status;
  const build = (fresh: Post | null): Post => {
    if (fresh && !can.editPost(me, fresh)) throw new RuleError("You can't edit this post any more (it may have just been published).");
    prevStatus = fresh?.status;
    const prevTargets = new Map((fresh?.targets ?? []).map((t) => [t.platform, t]));
    const st: PostStatus = intent === "submit" ? status : fresh?.status === "published" ? "published" : "draft";
    const resubmitted = intent === "submit" && fresh?.status === "changes_requested";
    const comments = fresh ? threadOf(fresh) : [];
    return {
      id: fresh?.id ?? newId(),
      groupId,
      title: input.title,
      caption: input.caption,
      mediaIds: input.mediaIds,
      targets: input.platforms.map((p) => ({ ...(prevTargets.get(p) ?? {}), platform: p, caption: input.overrides[p], options: options[p] })),
      scheduledAt,
      publishMode,
      captionMode,
      thumbnail,
      status: st,
      createdBy: fresh?.createdBy ?? me.id,
      createdAt: fresh?.createdAt ?? nowIso(),
      updatedAt: nowIso(),
      approvedBy: st === "approved" ? fresh?.approvedBy ?? (can.approve(me) ? me.id : undefined) : undefined,
      approvedAt: st === "approved" ? fresh?.approvedAt ?? nowIso() : undefined,
      reviewNote: intent === "submit" ? undefined : fresh?.reviewNote,
      comments: resubmitted
        ? [...comments, { id: newId(), by: me.id, at: nowIso(), text: "Edited after review and sent again.", kind: "edited" }]
        : comments.length ? comments : undefined,
    };
  };

  let post: Post;
  try {
    if (existing) {
      const saved = await updatePost(existing.id, (fresh) => build(fresh));
      if (!saved) return { error: "This post was deleted, so it can't be saved. Copy your text and start a new post." };
      post = saved;
    } else {
      post = build(null);
      await savePost(post);
    }
  } catch (e) {
    return { error: (e as Error).message };
  }

  if (post.status === "approved") after(() => publishPost(post.id, { by: me.id }).then(() => undefined));
  // Ask the group's publishers to review when a post is sent for approval.
  if (post.status === "pending_approval" && prevStatus !== "pending_approval") {
    const when = post.publishMode === "now" ? "as soon as it's approved" : post.scheduledAt ? `on ${churchTime(post.scheduledAt)}` : "";
    await notify("approval_needed", await approversFor(post.groupId), {
      title: `Needs approval: ${post.title}`,
      body: `${displayName(me)} sent a post for approval${when ? `, to go out ${when}` : ""}.`,
      link: `/posts/${post.id}`,
    }, me.id);
  }
  await logActivity(
    me.id,
    publishMode === "draft" ? (existing ? "edited draft" : "drafted") : status === "approved" ? (publishMode === "now" ? "approved to publish now" : "scheduled") : "sent for approval",
    post.title,
    status,
    post.groupId,
  );
  revalidatePath("/", "layout");
  redirect(`/posts/${post.id}?saved=1`);
}

/** Approve a post or send it back with a note. The form's submit button sends decision=approve|changes. */
export async function reviewPostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return reviewPost(formData, formData.get("decision") === "changes" ? "changes" : "approve");
}

async function reviewPost(formData: FormData, decision: "approve" | "changes"): Promise<FormState> {
  const me = await requireMember();
  if (!can.approve(me)) return { error: "Only publishers and admins can review posts." };
  const id = String(formData.get("id"));
  const post = await getPost(id);
  if (!post) return { error: "This post no longer exists." };
  try { await assertGroupAccess(me, post); } catch (e) { return { error: (e as Error).message }; }
  const note = String(formData.get("note") ?? "").trim().slice(0, COMMENT_MAX) || undefined;
  if (decision === "changes" && !note) return { error: "Say what needs changing, so the creator knows what to fix." };
  if (decision === "approve") {
    const blocked = platformsNotAllowed(me, post.targets.map((t) => t.platform));
    if (blocked) return { error: blocked };
  }
  let saved: Post | null;
  try {
    saved = await updatePost(id, (fresh) => {
      if (fresh.status !== "pending_approval") return null; // already reviewed (e.g. double click, or someone else)
      const entry: PostComment = { id: newId(), by: me.id, at: nowIso(), text: note ?? "", kind: decision === "approve" ? "approved" : "changes" };
      const comments = [...threadOf(fresh), entry];
      return decision === "approve"
        ? { ...fresh, status: "approved", approvedBy: me.id, approvedAt: nowIso(), reviewNote: note, comments }
        : { ...fresh, status: "changes_requested", reviewNote: note, comments };
    });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/", "layout");
  if (!saved) return { error: "Someone has already reviewed this post." };

  if (decision === "approve") {
    await logActivity(me.id, "approved", post.title, undefined, post.groupId);
    after(() => publishPost(post.id, { by: me.id }).then(() => undefined));
    await notify("post_reviewed", [post.createdBy], {
      title: `Approved: ${post.title}`,
      body: `${displayName(me)} approved your post.${note ? `\n\nNote: ${note}` : ""}`,
      link: `/posts/${post.id}`,
    }, me.id);
    return { ok: "Approved." };
  }
  await logActivity(me.id, "requested changes on", post.title, note, post.groupId);
  await notify("post_reviewed", [post.createdBy], {
    title: `Changes requested: ${post.title}`,
    body: `${displayName(me)} asked for changes.\n\n"${note}"`,
    link: `/posts/${post.id}`,
  }, me.id);
  return { ok: "Sent back with your note." };
}

/** A plain comment on a post's review thread (creators and up, in the post's group). */
export async function addPostCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.createPost(me)) return { error: "Viewers can't comment on posts." };
  const id = String(formData.get("id"));
  const post = await getPost(id);
  if (!post) return { error: "This post no longer exists." };
  try { await assertGroupAccess(me, post); } catch (e) { return { error: (e as Error).message }; }
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return { error: "Write a comment first." };
  if (text.length > COMMENT_MAX) return { error: `Comments can be up to ${COMMENT_MAX} characters.` };
  let saved: Post | null;
  try {
    saved = await updatePost(id, (fresh) => ({ ...fresh, comments: [...threadOf(fresh), { id: newId(), by: me.id, at: nowIso(), text, kind: "comment" }] }));
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!saved) return { error: "This post no longer exists." };
  await logActivity(me.id, "commented on", post.title, text.slice(0, 200), post.groupId);
  // The creator hears about every comment; others who have joined the thread do too.
  const people = [saved.createdBy, ...(saved.comments ?? []).map((c) => c.by).filter(Boolean)];
  await notify("post_reviewed", people, {
    title: `New comment on ${post.title}`,
    body: `${displayName(me)}: "${text}"`,
    link: `/posts/${post.id}#comments`,
  }, me.id);
  revalidatePath(`/posts/${post.id}`);
  return { ok: "Comment added." };
}

export async function markPostedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  const id = String(formData.get("id"));
  const post = await getPost(id);
  if (!post) return { error: "This post no longer exists." };
  const platform = String(formData.get("platform"));
  if (!can.publishTo(me, platform)) return { error: "You can't publish to this platform." };
  try { await assertGroupAccess(me, post); } catch (e) { return { error: (e as Error).message }; }
  const url = String(formData.get("url") ?? "").trim();
  if (url && !/^https:\/\//.test(url)) return { error: "Links must start with https://" };
  try {
    const saved = await updatePost(id, (fresh) => {
      if (fresh.status !== "approved" && fresh.status !== "published") throw new RuleError("Only approved posts can be marked as posted.");
      const targets = fresh.targets.map((t) =>
        t.platform === platform ? { ...t, state: "posted" as const, postedUrl: url || undefined, postedAt: nowIso(), postedBy: me.id, error: undefined, sendingSince: undefined } : t,
      );
      // Platforms that were removed from the app don't block a post from counting as published.
      const allDone = targets.filter((t) => platformById(t.platform)).every((t) => t.state === "posted");
      return { ...fresh, targets, status: allDone ? "published" : fresh.status };
    });
    if (!saved) return { error: "This post no longer exists." };
  } catch (e) {
    return { error: (e as Error).message };
  }
  await logActivity(me.id, `marked posted on ${platformById(platform)?.name ?? platform}`, post.title, undefined, post.groupId);
  revalidatePath("/", "layout");
  return undefined;
}

/** Try a failed automatic publish again (after fixing the cause). */
export async function retryPublishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  const post = await getPost(String(formData.get("id")));
  if (!post) return { error: "This post no longer exists." };
  const platform = String(formData.get("platform"));
  if (!can.publishTo(me, platform)) return { error: "You can't publish to this platform." };
  // A retry tries every platform that failed, so all of them must be allowed.
  const blocked = platformsNotAllowed(me, post.targets.filter((t) => t.state !== "posted").map((t) => t.platform));
  if (blocked) return { error: blocked };
  try { await assertGroupAccess(me, post); } catch (e) { return { error: (e as Error).message }; }
  try {
    await publishPost(post.id, { retry: true, by: me.id });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/", "layout");
  return undefined;
}

export async function deletePostAction(formData: FormData) {
  const me = await requireMember();
  const post = await getPost(String(formData.get("id")));
  if (!post) return;
  if (!can.editPost(me, post)) throw new Error("You can't delete this post.");
  await assertGroupAccess(me, post);
  await deletePost(post.id);
  await logActivity(me.id, "deleted", post.title, undefined, post.groupId);
  revalidatePath("/", "layout");
  redirect("/calendar");
}

export async function disconnectDriveAction() {
  const me = await requireMember();
  if (!can.manageSettings(me)) throw new Error("Admins only.");
  const { putSetting } = await import("@/lib/data");
  await putSetting("drive", {});
  await logActivity(me.id, "disconnected Google Drive");
  revalidatePath("/settings");
}

/** Admins choose what the team's AI assistant is called (shown across the app and used in its prompts). */
export async function setAssistantNameAction(formData: FormData) {
  const me = await requireMember();
  if (!can.manageSettings(me)) throw new Error("Admins only.");
  const { ASSISTANT_NAME_MAX } = await import("@/lib/assistant");
  const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, ASSISTANT_NAME_MAX);
  const { putSetting } = await import("@/lib/data");
  await putSetting("assistant", { name });
  await logActivity(me.id, "renamed the AI assistant", name || "Assistant");
  revalidatePath("/", "layout");
  redirect("/settings?assistant=saved");
}
