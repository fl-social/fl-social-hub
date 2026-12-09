"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { listCampaigns, listMembers, logActivity, savePost } from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import { groupScope, newItemGroup } from "@/lib/groups";
import { approversFor, notify } from "@/lib/notify";
import { displayName, fullName } from "@/lib/member-name";
import { PLAN_PLATFORMS, PLATFORMS } from "@/lib/platforms";
import type { Post } from "@/lib/types";
import { savePlanItemAction } from "./planner-actions";
import { assistantName } from "@/lib/assistant";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined));

/** What Zaza proposes in chat, after the person has reviewed (and maybe edited) it. */
const Proposal = z.object({
  type: z.enum(["plan", "draft", "schedule"]),
  title: z.string().trim().min(1, "It needs a title").max(200),
  caption: z.string().max(10000).optional(),
  notes: z.string().max(5000).optional(),
  platforms: z.array(z.string()).max(12).default([]),
  date: day,
  dueDate: day,
  /** Exact publish time, computed in the person's own time zone by the browser. */
  scheduledAt: z.string().datetime().optional(),
  assignee: z.string().max(120).optional(),
  campaign: z.string().max(160).optional(),
});
export type ZazaProposal = z.input<typeof Proposal>;

/**
 * Create a plan item, draft or scheduled post that Zaza suggested. Only runs when a person clicks
 * Create on the card; scheduled posts still go through the normal approval flow.
 */
export async function applyZazaProposalAction(input: ZazaProposal): Promise<{ error?: string; href?: string; label?: string }> {
  const me = await requireMember();
  const parsed = Proposal.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const scope = await groupScope(me);

  if (p.type === "plan") {
    if (!can.plan(me)) return { error: "You don't have permission to plan content." };
    const [members, campaigns] = await Promise.all([listMembers(), listCampaigns()]);
    const who = p.assignee?.trim().toLowerCase();
    const assignee = who
      ? members.find((m) => m.email === who || displayName(m).toLowerCase() === who || fullName(m).toLowerCase() === who || m.firstName?.toLowerCase() === who || m.nickname?.toLowerCase() === who)?.id
      : undefined;
    const campaign = p.campaign ? campaigns.filter(scope.inScope).find((c) => c.name.toLowerCase() === p.campaign!.trim().toLowerCase()) : undefined;
    const r = await savePlanItemAction({
      title: p.title,
      notes: [p.notes, p.caption && `Caption idea:\n${p.caption}`].filter(Boolean).join("\n\n") || undefined,
      platforms: p.platforms.filter((x) => PLAN_PLATFORMS.some((pl) => pl.id === x)),
      publishDate: p.date,
      dueDate: p.dueDate,
      assignee,
      campaignId: campaign?.id,
      status: "planned",
    });
    if (r.error) return { error: r.error };
    return { href: "/planner", label: "Open the planner" };
  }

  if (!can.createPost(me)) return { error: "You don't have permission to create posts." };
  const platforms = p.platforms.filter((x) => PLATFORMS.some((pl) => pl.id === x));
  if (!platforms.length) return { error: "Pick at least one platform that can be posted to." };
  if (p.type === "schedule") {
    if (!p.scheduledAt) return { error: "Pick a date and time to schedule it." };
    if (Date.parse(p.scheduledAt) < Date.now() - 60_000) return { error: "That time has already passed. Pick a later one." };
  }

  const scheduling = p.type === "schedule";
  const status: Post["status"] = scheduling ? (can.approve(me) ? "approved" : "pending_approval") : "draft";
  const post: Post = {
    id: newId(),
    groupId: newItemGroup(scope),
    title: p.title,
    caption: p.caption ?? "",
    mediaIds: [],
    targets: platforms.map((platform) => ({ platform })),
    scheduledAt: scheduling ? p.scheduledAt : p.date ? new Date(p.date + "T10:00:00").toISOString() : undefined,
    publishMode: scheduling ? "schedule" : "draft",
    captionMode: "same",
    status,
    createdBy: me.id,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    approvedBy: status === "approved" ? me.id : undefined,
    approvedAt: status === "approved" ? nowIso() : undefined,
  };
  await savePost(post);
  if (status === "pending_approval") {
    await notify("approval_needed", await approversFor(post.groupId), {
      title: `Needs approval: ${post.title}`,
      body: `${displayName(me)} sent a post for approval (drafted with ${await assistantName()}), to go out ${new Date(post.scheduledAt!).toUTCString().slice(0, 22)} (UTC).`,
      link: `/posts/${post.id}`,
    }, me.id);
  }
  await logActivity(me.id, scheduling ? (status === "approved" ? "scheduled" : "sent for approval") : "drafted", post.title, `with ${await assistantName()}`);
  revalidatePath("/", "layout");
  return {
    href: `/posts/${post.id}`,
    label: status === "draft" ? "Open the draft" : status === "approved" ? "Open (add media before it goes out)" : "Open (sent for approval)",
  };
}
