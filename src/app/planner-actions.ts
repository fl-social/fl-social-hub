"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import {
  deleteCampaign, deletePlanItem, getCampaign, getPlanItem, listPlanItems, logActivity, saveCampaign, savePlanItem, savePost,
} from "@/lib/data";
import { newId, nowIso } from "@/lib/db";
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
});

export async function saveCampaignAction(input: z.input<typeof CampaignInput>): Promise<{ error?: string; id?: string }> {
  const me = await planner();
  const parsed = CampaignInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const existing = parsed.data.id ? await getCampaign(parsed.data.id) : null;
  const c: Campaign = {
    id: existing?.id ?? newId(),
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
  // Keep the content plan; just detach it from the campaign.
  for (const item of (await listPlanItems()).filter((i) => i.campaignId === id)) {
    await savePlanItem({ ...item, campaignId: undefined, updatedAt: nowIso() });
  }
  await deleteCampaign(id);
  await logActivity(me.id, "deleted campaign", c.name);
  refresh();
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
});
type ItemInputT = z.input<typeof ItemInput>;

function buildItem(data: z.output<typeof ItemInput>, me: string, existing: PlanItem | null, source: PlanItem["source"]): PlanItem {
  return {
    id: existing?.id ?? newId(),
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
  const item = buildItem(parsed.data, me.id, existing, "manual");
  await savePlanItem(item);
  if (!existing) await logActivity(me.id, "planned", item.title);
  refresh();
  return { item };
}

export async function addPlanItemsAction(inputs: ItemInputT[], source: "manual" | "minutes" = "minutes"): Promise<{ error?: string; count?: number }> {
  const me = await planner();
  if (inputs.length > 200) return { error: "Too many items at once." };
  const parsed = inputs.map((i) => ItemInput.safeParse(i));
  const bad = parsed.find((p) => !p.success);
  if (bad && !bad.success) return { error: bad.error.issues[0].message };
  for (const p of parsed) if (p.success) await savePlanItem(buildItem(p.data, me.id, null, source));
  await logActivity(me.id, `added ${inputs.length} plan item${inputs.length === 1 ? "" : "s"}`, source === "minutes" ? "from meeting minutes" : undefined);
  refresh();
  return { count: inputs.length };
}

export async function movePlanItemAction(id: string, status: z.infer<typeof Status>) {
  await planner();
  const item = await getPlanItem(id);
  if (!item) return;
  await savePlanItem({ ...item, status: Status.parse(status), updatedAt: nowIso() });
  refresh();
}

export async function deletePlanItemAction(id: string) {
  const me = await planner();
  const item = await getPlanItem(id);
  if (!item) return;
  await deletePlanItem(id);
  await logActivity(me.id, "removed plan item", item.title);
  refresh();
}

/** Turns a plan item into a draft post (pre-filled), linked back to the item. */
export async function createDraftFromItemAction(id: string) {
  const me = await planner();
  const item = await getPlanItem(id);
  if (!item) throw new Error("Plan item not found.");
  if (item.postId) redirect(`/posts/${item.postId}`);
  const post: Post = {
    id: newId(),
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
