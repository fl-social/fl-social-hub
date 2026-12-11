"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { deleteEventRecord, getCampaign, getEvent, listCampaigns, listEvents, listPlanItems, logActivity, saveCampaign, saveEvent } from "@/lib/data";
import { assertGroupAccess, groupScope, newItemGroup } from "@/lib/groups";
import { newId, nowIso } from "@/lib/db";
import type { Campaign, ChurchEvent, Member } from "@/lib/types";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optDay = day.optional().or(z.literal("").transform(() => undefined));

const EventInput = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, "Give the event a name").max(160),
  date: day,
  endDate: optDay,
  time: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("").transform(() => undefined)),
  location: z.string().max(200).optional(),
  notes: z.string().max(3000).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  groupId: z.string().optional(),
});

const refresh = () => revalidatePath("/", "layout");

export async function saveEventAction(input: z.input<typeof EventInput>): Promise<{ error?: string; id?: string }> {
  const me = await requireMember();
  if (!can.plan(me)) return { error: "You don't have permission to add events." };
  const parsed = EventInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.endDate && d.endDate < d.date) return { error: "The end date is before the start date." };
  const existing = d.id ? await getEvent(d.id) : null;
  if (existing) { try { await assertGroupAccess(me, existing); } catch (e) { return { error: (e as Error).message }; } }
  const scope = await groupScope(me);
  const groupId = d.groupId || existing?.groupId || newItemGroup(scope);
  if (!scope.groups.some((g) => g.id === groupId)) return { error: "You don't have access to that profile group." };
  const ev: ChurchEvent = {
    id: existing?.id ?? newId(), groupId, title: d.title, date: d.date, endDate: d.endDate, time: d.time,
    location: d.location || undefined, notes: d.notes || undefined, color: d.color, campaignId: existing?.campaignId,
    createdBy: existing?.createdBy ?? me.id, createdAt: existing?.createdAt ?? nowIso(),
  };
  await saveEvent(ev);
  await logActivity(me.id, existing ? "updated event" : "added event", ev.title);
  refresh();
  return { id: ev.id };
}

export async function deleteEventAction(id: string): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!can.plan(me)) return { error: "You don't have permission to remove events." };
  const ev = await getEvent(id);
  if (!ev) return {};
  try { await assertGroupAccess(me, ev); } catch (e) { return { error: (e as Error).message }; }
  await deleteEventRecord(id);
  await logActivity(me.id, "removed event", ev.title);
  refresh();
  return {};
}

const shift = (d: string, days: number) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + days);
  return x.toISOString().slice(0, 10);
};

/** Lower-case words without years or punctuation: "Christmas Convention 2026!" -> "christmas convention". */
const normName = (s: string) => s.toLowerCase().replace(/\b(19|20)\d{2}\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function similarName(a: string, b: string) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 5 && ` ${long} `.includes(` ${short} `);
}

/** Campaigns in the event's group with a similar name that no other event is using yet (most plan items first). */
async function similarCampaigns(me: Member, ev: ChurchEvent) {
  const [campaigns, events, items, scope] = await Promise.all([listCampaigns(), listEvents(), listPlanItems(), groupScope(me)]);
  const taken = new Set(events.filter((e) => e.id !== ev.id && e.campaignId).map((e) => e.campaignId));
  const group = scope.groupOf(ev).id;
  return campaigns
    .filter((c) => !taken.has(c.id) && scope.groupOf(c).id === group && similarName(c.name, ev.title))
    .map((c) => ({ id: c.id, name: c.name, color: c.color, items: items.filter((i) => i.campaignId === c.id).length }))
    .sort((a, b) => b.items - a.items);
}

async function planEvent(id: string) {
  const me = await requireMember();
  if (!can.plan(me)) throw new Error("You don't have permission to plan content.");
  const ev = await getEvent(id);
  if (!ev) throw new Error("Event not found.");
  await assertGroupAccess(me, ev);
  return { me, ev };
}

/** For the event dialog: existing campaigns that look like this event's, so the team can link instead of duplicating. */
export async function similarCampaignsForEventAction(id: string): Promise<{ id: string; name: string; color: string; items: number }[]> {
  const { me, ev } = await planEvent(id);
  if (ev.campaignId && (await getCampaign(ev.campaignId))) return [];
  return similarCampaigns(me, ev);
}

/** Links the event to a campaign that already exists, and opens it in the Planner. */
export async function linkEventToCampaignAction(id: string, campaignId: string) {
  const { me, ev } = await planEvent(id);
  const c = await getCampaign(campaignId);
  if (!c) throw new Error("That campaign no longer exists.");
  await assertGroupAccess(me, c);
  await saveEvent({ ...ev, campaignId: c.id });
  await logActivity(me.id, "linked an event to campaign", c.name, ev.title, ev.groupId);
  refresh();
  redirect(`/planner?campaign=${c.id}`);
}

/**
 * Creates a campaign for the event (promo window: two weeks before, through the event) and opens it in the Planner.
 * If a campaign with a similar name already exists and isn't tied to another event, the event is linked to that
 * one instead, so the plan doesn't split in two. `forceNew` (from "Create a new one anyway") skips that check.
 */
async function campaignFromEvent(id: string, forceNew: boolean) {
  const { me, ev } = await planEvent(id);
  if (ev.campaignId && (await getCampaign(ev.campaignId))) redirect(`/planner?campaign=${ev.campaignId}`);
  if (!forceNew) {
    const [match] = await similarCampaigns(me, ev);
    if (match) {
      await saveEvent({ ...ev, campaignId: match.id });
      await logActivity(me.id, "linked an event to campaign", match.name, ev.title, ev.groupId);
      refresh();
      redirect(`/planner?campaign=${match.id}`);
    }
  }
  const c: Campaign = {
    id: newId(), groupId: ev.groupId, name: ev.title, color: ev.color,
    description: [ev.location && `At ${ev.location}`, ev.notes].filter(Boolean).join(". ") || undefined,
    startDate: shift(ev.date, -14), endDate: ev.endDate ?? ev.date,
    createdBy: me.id, createdAt: nowIso(),
  };
  await saveCampaign(c);
  await saveEvent({ ...ev, campaignId: c.id });
  await logActivity(me.id, "created a campaign from event", ev.title, undefined, ev.groupId);
  refresh();
  redirect(`/planner?campaign=${c.id}`);
}

export async function createCampaignFromEventAction(id: string) {
  await campaignFromEvent(id, false);
}

export async function createNewCampaignFromEventAction(id: string) {
  await campaignFromEvent(id, true);
}
