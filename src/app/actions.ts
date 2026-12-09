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
  deletePost, getPost, listMembers, logActivity, removeMember, saveMember, savePost, findMember,
} from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import { assertGroupAccess, groupScope, listGroups, newItemGroup } from "@/lib/groups";
import { approversFor, notify } from "@/lib/notify";
import { PLATFORMS, platformById } from "@/lib/platforms";
import { PLATFORM_SETTINGS, cleanOptions, validateOptions } from "@/lib/platform-settings";
import type { Member, Post, PostStatus, Role } from "@/lib/types";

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

export async function inviteMember(formData: FormData) {
  const me = await requireMember();
  if (!can.manageTeam(me)) throw new Error("Only admins can invite people.");
  const email = z.string().email().parse(String(formData.get("email") ?? "").trim().toLowerCase());
  const role = RoleSchema.parse(formData.get("role"));
  if (await findMember(email)) throw new Error(`${email} is already on the team.`);
  const m: Member = {
    id: email, email, role, platforms: [], canReply: role === "admin" || role === "publisher",
    invitedBy: me.id, createdAt: nowIso(),
  };
  await saveMember(m);
  await logActivity(me.id, "invited", email, role);
  const sent = await sendInvite(m, me).catch(() => false);
  revalidatePath("/team");
  redirect(`/team?invite=${sent ? "sent" : "unsent"}&to=${encodeURIComponent(email)}`);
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
    "You're invited to FL Social Hub",
    `${displayName(by)} added you to FL Social Hub, First Love Church's social media workspace, as ${ROLE_WORDS[m.role] ?? m.role}.\n\n` +
      `Sign in with your Google account ${m.email} to get started. You'll find the content calendar, the planner, the shared inbox and analytics for the church's channels.`,
    "/login",
    { button: "Sign in to FL Social Hub", footer: "You're getting this because someone on First Love Church's media team invited you. If you weren't expecting it, you can ignore this email." },
  );
}

/** Team page: send the invitation email again. */
export async function resendInviteAction(formData: FormData) {
  const me = await requireMember();
  if (!can.manageTeam(me)) throw new Error("Only admins can invite people.");
  const m = await findMember(String(formData.get("id") ?? ""));
  if (!m) throw new Error("That person isn't on the team.");
  const sent = await sendInvite(m, me).catch(() => false);
  await logActivity(me.id, "resent invitation to", m.email);
  redirect(`/team?invite=${sent ? "sent" : "unsent"}&to=${encodeURIComponent(m.email)}`);
}

export async function updateMember(formData: FormData) {
  const me = await requireMember();
  if (!can.manageTeam(me)) throw new Error("Only admins can change roles.");
  const id = String(formData.get("id"));
  const m = await findMember(id);
  if (!m) throw new Error("Member not found.");
  const role = RoleSchema.parse(formData.get("role")) as Role;
  const admins = (await listMembers()).filter((x) => x.role === "admin");
  if (m.role === "admin" && role !== "admin" && admins.length <= 1) throw new Error("The team needs at least one admin.");
  const platforms = formData.getAll("platforms").map(String).filter((p) => platformIds.includes(p));
  const known = new Set((await listGroups()).map((g) => g.id));
  const groups = formData.getAll("groups").map(String).filter((g) => known.has(g));
  await saveMember({ ...m, role, platforms, groups, canReply: formData.get("canReply") === "on" });
  await logActivity(me.id, "updated access for", m.email, role);
  revalidatePath("/team");
}

export async function removeMemberAction(formData: FormData) {
  const me = await requireMember();
  if (!can.manageTeam(me)) throw new Error("Only admins can remove people.");
  const id = String(formData.get("id"));
  if (id === me.id) throw new Error("You can't remove yourself.");
  const m = await findMember(id);
  if (m?.role === "admin" && (await listMembers()).filter((x) => x.role === "admin").length <= 1) {
    throw new Error("The team needs at least one admin.");
  }
  await removeMember(id);
  await logActivity(me.id, "removed", id);
  revalidatePath("/team");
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
  const tz = Number(formData.get("tzOffset") ?? 0); // minutes, from the browser
  let scheduledAt: string | undefined;
  if (when) {
    // datetime-local has no timezone: interpret it in the user's browser timezone.
    const local = new Date(when + "Z");
    scheduledAt = new Date(local.getTime() + tz * 60_000).toISOString();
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

export type FormState = { error?: string } | undefined;

export async function savePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireMember();
  if (!can.createPost(me)) return { error: "You don't have permission to create posts." };
  let input;
  try {
    input = parsePostForm(formData);
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : (e as Error).message };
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
  if (existing && !can.editPost(me, existing)) return { error: "You can't edit this post." };
  if (existing) { try { await assertGroupAccess(me, existing); } catch (e) { return { error: (e as Error).message }; } }

  const scope = await groupScope(me);
  const groupId = String(formData.get("groupId") ?? "") || existing?.groupId || newItemGroup(scope);
  if (!scope.groups.some((g) => g.id === groupId) && groupId !== existing?.groupId) return { error: "You don't have access to that profile group." };

  const prevTargets = new Map((existing?.targets ?? []).map((t) => [t.platform, t]));
  let status: PostStatus = existing?.status === "published" ? "published" : "draft";
  if (intent === "submit") status = can.approve(me) ? "approved" : "pending_approval";

  const post: Post = {
    id: existing?.id ?? newId(),
    groupId,
    title: input.title,
    caption: input.caption,
    mediaIds: input.mediaIds,
    targets: input.platforms.map((p) => ({ ...(prevTargets.get(p) ?? {}), platform: p, caption: input.overrides[p], options: options[p] })),
    scheduledAt,
    publishMode,
    captionMode,
    thumbnail,
    status,
    createdBy: existing?.createdBy ?? me.id,
    createdAt: existing?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
    approvedBy: status === "approved" ? existing?.approvedBy ?? (can.approve(me) ? me.id : undefined) : undefined,
    approvedAt: status === "approved" ? existing?.approvedAt ?? nowIso() : undefined,
    reviewNote: intent === "submit" ? undefined : existing?.reviewNote,
  };
  await savePost(post);
  if (post.status === "approved") after(() => publishPost(post.id, { by: me.id }).then(() => undefined));
  // Ask the group's publishers to review when a post is sent for approval.
  if (post.status === "pending_approval" && existing?.status !== "pending_approval") {
    const when = post.publishMode === "now" ? "as soon as it's approved" : post.scheduledAt ? `on ${new Date(post.scheduledAt).toUTCString().slice(0, 22)} (UTC)` : "";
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
  );
  revalidatePath("/", "layout");
  redirect(`/posts/${post.id}?saved=1`);
}

export async function approvePostAction(formData: FormData) {
  await reviewPost(formData, "approve");
}

export async function requestChangesAction(formData: FormData) {
  await reviewPost(formData, "changes");
}

async function reviewPost(formData: FormData, decision: "approve" | "changes") {
  const me = await requireMember();
  if (!can.approve(me)) throw new Error("Only publishers and admins can review posts.");
  const post = await getPost(String(formData.get("id")));
  if (!post) throw new Error("Post not found.");
  await assertGroupAccess(me, post);
  if (post.status !== "pending_approval") return; // already reviewed (e.g. double click)
  const note = String(formData.get("note") ?? "").slice(0, 2000) || undefined;
  if (decision === "approve") {
    await savePost({ ...post, status: "approved", approvedBy: me.id, approvedAt: nowIso(), reviewNote: note, updatedAt: nowIso() });
    await logActivity(me.id, "approved", post.title);
    after(() => publishPost(post.id, { by: me.id }).then(() => undefined));
    await notify("post_reviewed", [post.createdBy], {
      title: `Approved: ${post.title}`,
      body: `${displayName(me)} approved your post.${note ? `\n\nNote: ${note}` : ""}`,
      link: `/posts/${post.id}`,
    }, me.id);
  } else {
    await savePost({ ...post, status: "changes_requested", reviewNote: note ?? "Changes requested", updatedAt: nowIso() });
    await logActivity(me.id, "requested changes on", post.title, note);
    await notify("post_reviewed", [post.createdBy], {
      title: `Changes requested: ${post.title}`,
      body: `${displayName(me)} asked for changes.${note ? `\n\n"${note}"` : ""}`,
      link: `/posts/${post.id}`,
    }, me.id);
  }
  revalidatePath("/", "layout");
}

export async function markPostedAction(formData: FormData) {
  const me = await requireMember();
  const post = await getPost(String(formData.get("id")));
  if (!post) throw new Error("Post not found.");
  const platform = String(formData.get("platform"));
  if (!can.publishTo(me, platform)) throw new Error("You can't publish to this platform.");
  await assertGroupAccess(me, post);
  if (post.status !== "approved" && post.status !== "published") throw new Error("Only approved posts can be marked as posted.");
  const url = String(formData.get("url") ?? "").trim();
  if (url && !/^https:\/\//.test(url)) throw new Error("Links must start with https://");
  const targets = post.targets.map((t) =>
    t.platform === platform ? { ...t, state: "posted" as const, postedUrl: url || undefined, postedAt: nowIso(), postedBy: me.id } : t,
  );
  // Platforms that were removed from the app don't block a post from counting as published.
  const allDone = targets.filter((t) => platformById(t.platform)).every((t) => t.state === "posted");
  await savePost({ ...post, targets, status: allDone ? "published" : post.status, updatedAt: nowIso() });
  await logActivity(me.id, `marked posted on ${platformById(platform)?.name ?? platform}`, post.title);
  revalidatePath("/", "layout");
}

/** Try a failed automatic publish again (after fixing the cause). */
export async function retryPublishAction(formData: FormData) {
  const me = await requireMember();
  const post = await getPost(String(formData.get("id")));
  if (!post) throw new Error("Post not found.");
  const platform = String(formData.get("platform"));
  if (!can.publishTo(me, platform)) throw new Error("You can't publish to this platform.");
  await assertGroupAccess(me, post);
  await publishPost(post.id, { retry: true, by: me.id });
  revalidatePath("/", "layout");
}

export async function deletePostAction(formData: FormData) {
  const me = await requireMember();
  const post = await getPost(String(formData.get("id")));
  if (!post) return;
  if (!can.editPost(me, post)) throw new Error("You can't delete this post.");
  await assertGroupAccess(me, post);
  await deletePost(post.id);
  await logActivity(me.id, "deleted", post.title);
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
