"use server";

import { displayName } from "@/lib/member-name";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import {
  deleteCampaign, deletePlanItem, getCampaign, getPlanItem, listEvents, listPlanItems, logActivity, saveCampaign, saveEvent, savePlanItem, savePost,
} from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
import { assertGroupAccess, groupScope, newItemGroup, type GroupScope } from "@/lib/groups";
import { notify } from "@/lib/notify";
import { PLAN_PLATFORMS, PLATFORMS } from "@/lib/platforms";
import type { Campaign, PlanItem, Post } from "@/lib/types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined));
const platformIds = PLAN_PLATFORMS.map((p) => p.id);
const publishIds = new Set(PLATFORMS.map((p) => p.id));
const Status = z.enum(["idea", "planned", "in_progress", "ready", "done"]);

async function planner() {
  const me = await requireMember();
  if (!can.plan(me)) throw new Error("You don't have permission to plan content.");
  return me;
}

async function notifyAssigned(item: PlanItem, me: { id: string; name?: string; email: string }) {
  const fmt = (d?: string) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : null);
  await notify("assigned", [item.assignee!], {
    title: `You're on: ${item.title}`,
    body: [
      `${displayName(me)} assigned you a plan item.`,
      fmt(item.dueDate) && `Ready by: ${fmt(item.dueDate)}`,
      fmt(item.publishDate) && `Publishes: ${fmt(item.publishDate)}`,
      item.notes && `\nBrief: ${item.notes}`,
    ].filter(Boolean).join("\n"),
    link: "/planner",
  }, me.id);
}

const refresh = () => {
  revalidatePath("/planner");
  revalidatePath("/calendar");
};

/* ---------- campaigns ---------- */

const CampaignInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Give the campaign a name").max(120),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
  description: z.string().max(2000).optional(),
  startDate: date,
  endDate: date,
  groupId: z.string().optional(),
});

export async function saveCampaignAction(input: z.input<typeof CampaignInput>): Promise<{ error?: string; id?: string }> {
  const me = await planner();
  const parsed = CampaignInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const existing = parsed.data.id ? await getCampaign(parsed.data.id) : null;
  if (existing) { try { await assertGroupAccess(me, existing); } catch (e) { return { error: (e as Error).message }; } }
  const scope = await groupScope(me);
  const groupId = parsed.data.groupId || existing?.groupId || newItemGroup(scope);
  if (!scope.groups.some((g) => g.id === groupId)) return { error: "You don't have access to that profile group." };
  const c: Campaign = {
    id: existing?.id ?? newId(),
    groupId,
    name: parsed.data.name,
    color: parsed.data.color,
    description: parsed.data.description || undefined,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    createdBy: existing?.createdBy ?? me.id,
    createdAt: existing?.createdAt ?? nowIso(),
  };
  await saveCampaign(c);
  await logActivity(me.id, existing ? "updated campaign" : "created campaign", c.name);
  refresh();
  return { id: c.id };
}

export async function deleteCampaignAction(id: string) {
  const me = await requireMember();
  if (!can.deleteCampaign(me)) throw new Error("Only publishers and admins can delete campaigns.");
  const c = await getCampaign(id);
  if (!c) return;
  await assertGroupAccess(me, c);
  // Keep the content plan; just detach it from the campaign.
  for (const item of (await listPlanItems()).filter((i) => i.campaignId === id)) {
    await savePlanItem({ ...item, campaignId: undefined, updatedAt: nowIso() });
  }
  await deleteCampaign(id);
  await logActivity(me.id, "deleted campaign", c.name);
  refresh();
}

/**
 * Moves everything from one campaign into another and deletes the empty one: its plan items (and so the posts
 * made from them, which belong to a campaign through their plan item) and any event linked to it.
 */
export async function mergeCampaignAction(fromId: string, intoId: string): Promise<{ error?: string; moved?: number }> {
  const me = await requireMember();
  if (!can.deleteCampaign(me)) return { error: "Only publishers and admins can merge campaigns." };
  if (fromId === intoId) return { error: "Pick a different campaign to merge into." };
  const [from, into] = await Promise.all([getCampaign(fromId), getCampaign(intoId)]);
  if (!from || !into) return { error: "One of those campaigns no longer exists. Refresh and try again." };
  try { await assertGroupAccess(me, from); await assertGroupAccess(me, into); } catch (e) { return { error: (e as Error).message }; }
  const scope = await groupScope(me);
  if (scope.groupOf(from).id !== scope.groupOf(into).id) return { error: "Both campaigns need to be in the same profile group." };

  const items = (await listPlanItems()).filter((i) => i.campaignId === fromId);
  for (const item of items) await savePlanItem({ ...item, campaignId: into.id, groupId: into.groupId ?? item.groupId, updatedAt: nowIso() });
  for (const ev of (await listEvents()).filter((e) => e.campaignId === fromId)) await saveEvent({ ...ev, campaignId: into.id });

  // The merged campaign covers both date windows.
  const min = (a?: string, b?: string) => (a && b ? (a < b ? a : b) : a ?? b);
  const max = (a?: string, b?: string) => (a && b ? (a > b ? a : b) : a ?? b);
  const startDate = min(into.startDate, from.startDate), endDate = max(into.endDate, from.endDate);
  if (startDate !== into.startDate || endDate !== into.endDate) await saveCampaign({ ...into, startDate, endDate });

  await deleteCampaign(fromId);
  await logActivity(me.id, "merged campaign", from.name, `into ${into.name}`, into.groupId);
  refresh();
  revalidatePath("/", "layout");
  return { moved: items.length };
}

/* ---------- plan items ---------- */

const ItemInput = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, "Give the item a title").max(200),
  notes: z.string().max(5000).optional(),
  campaignId: z.string().optional().or(z.literal("").transform(() => undefined)),
  platforms: z.array(z.string()).transform((a) => a.filter((p) => platformIds.includes(p))),
  publishDate: date,
  dueDate: date,
  assignee: z.string().optional().or(z.literal("").transform(() => undefined)),
  status: Status.default("planned"),
  groupId: z.string().optional(),
});
type ItemInputT = z.input<typeof ItemInput>;

/** A plan item belongs to its campaign's group; without a campaign, to the chosen (or active) group. */
async function itemGroup(data: z.output<typeof ItemInput>, existing: PlanItem | null, scope: GroupScope) {
  const campaign = data.campaignId ? await getCampaign(data.campaignId) : null;
  const groupId = campaign?.groupId ?? data.groupId ?? existing?.groupId ?? newItemGroup(scope);
  if (!scope.groups.some((g) => g.id === groupId) && groupId !== existing?.groupId) throw new Error("You don't have access to that profile group.");
  return groupId;
}

function buildItem(data: z.output<typeof ItemInput>, me: string, existing: PlanItem | null, source: PlanItem["source"], groupId?: string): PlanItem {
  return {
    id: existing?.id ?? newId(),
    groupId,
    title: data.title,
    notes: data.notes || undefined,
    campaignId: data.campaignId,
    platforms: data.platforms,
    publishDate: data.publishDate,
    dueDate: data.dueDate,
    assignee: data.assignee,
    status: data.status,
    postId: existing?.postId,
    source: existing?.source ?? source,
    createdBy: existing?.createdBy ?? me,
    createdAt: existing?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
  };
}

export async function savePlanItemAction(input: ItemInputT): Promise<{ error?: string; item?: PlanItem }> {
  const me = await planner();
  const parsed = ItemInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const existing = parsed.data.id ? await getPlanItem(parsed.data.id) : null;
  if (existing) { try { await assertGroupAccess(me, existing); } catch (e) { return { error: (e as Error).message }; } }
  let groupId: string;
  try { groupId = await itemGroup(parsed.data, existing, await groupScope(me)); } catch (e) { return { error: (e as Error).message }; }
  const item = buildItem(parsed.data, me.id, existing, "manual", groupId);
  await savePlanItem(item);
  if (!existing) await logActivity(me.id, "planned", item.title);
  if (item.assignee && item.assignee !== existing?.assignee) await notifyAssigned(item, me);
  refresh();
  return { item };
}

export async function addPlanItemsAction(inputs: ItemInputT[], source: "manual" | "minutes" = "minutes"): Promise<{ error?: string; count?: number }> {
  const me = await planner();
  if (inputs.length > 200) return { error: "Too many items at once." };
  const parsed = inputs.map((i) => ItemInput.safeParse(i));
  const bad = parsed.find((p) => !p.success);
  if (bad && !bad.success) return { error: bad.error.issues[0].message };
  const scope = await groupScope(me);
  for (const p of parsed) {
    if (!p.success) continue;
    try {
      const item = buildItem(p.data, me.id, null, source, await itemGroup(p.data, null, scope));
      await savePlanItem(item);
      if (item.assignee) await notifyAssigned(item, me);
    } catch (e) { return { error: (e as Error).message }; }
  }
  await logActivity(me.id, `added ${inputs.length} plan item${inputs.length === 1 ? "" : "s"}`, source === "minutes" ? "from meeting minutes" : undefined);
  refresh();
  return { count: inputs.length };
}

export async function movePlanItemAction(id: string, status: z.infer<typeof Status>) {
  const me = await planner();
  const item = await getPlanItem(id);
  if (!item) return;
  await assertGroupAccess(me, item);
  await savePlanItem({ ...item, status: Status.parse(status), updatedAt: nowIso() });
  refresh();
}

export async function deletePlanItemAction(id: string) {
  const me = await planner();
  const item = await getPlanItem(id);
  if (!item) return;
  await assertGroupAccess(me, item);
  await deletePlanItem(id);
  await logActivity(me.id, "removed plan item", item.title);
  refresh();
}

/** Turns a plan item into a draft post (pre-filled), linked back to the item. */
export async function createDraftFromItemAction(id: string) {
  const me = await planner();
  const item = await getPlanItem(id);
  if (!item) throw new Error("Plan item not found.");
  await assertGroupAccess(me, item);
  if (item.postId) redirect(`/posts/${item.postId}`);
  const post: Post = {
    id: newId(),
    groupId: item.groupId,
    title: item.title,
    caption: item.notes ?? "",
    mediaIds: [],
    // Only auto-publish platforms become post targets; manual ones (X, Snapchat…) stay on the plan item.
    targets: (item.platforms.some((p) => publishIds.has(p)) ? item.platforms.filter((p) => publishIds.has(p)) : ["youtube", "facebook", "instagram"]).map((platform) => ({ platform })),
    // Default to 10:00 on the planned day; the team can adjust the time in the composer.
    scheduledAt: item.publishDate ? new Date(`${item.publishDate}T10:00:00Z`).toISOString() : undefined,
    status: "draft",
    createdBy: me.id,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await savePost(post);
  await savePlanItem({ ...item, postId: post.id, status: item.status === "idea" || item.status === "planned" ? "in_progress" : item.status, updatedAt: nowIso() });
  await logActivity(me.id, "started a draft from plan item", item.title);
  refresh();
  redirect(`/posts/${post.id}`);
}
