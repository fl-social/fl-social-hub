"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { deleteEventRecord, getCampaign, getEvent, logActivity, saveCampaign, saveEvent } from "@/lib/data";
import { assertGroupAccess, groupScope, newItemGroup } from "@/lib/groups";
import { newId, nowIso } from "@/lib/db";
import type { Campaign, ChurchEvent } from "@/lib/types";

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

/** Creates a campaign for the event (promo window: two weeks before, through the event) and opens it in the Planner. */
export async function createCampaignFromEventAction(id: string) {
  const me = await requireMember();
  if (!can.plan(me)) throw new Error("You don't have permission to plan content.");
  const ev = await getEvent(id);
  if (!ev) throw new Error("Event not found.");
  await assertGroupAccess(me, ev);
  if (ev.campaignId && (await getCampaign(ev.campaignId))) redirect(`/planner?campaign=${ev.campaignId}`);
  const c: Campaign = {
    id: newId(), groupId: ev.groupId, name: ev.title, color: ev.color,
    description: [ev.location && `At ${ev.location}`, ev.notes].filter(Boolean).join(". ") || undefined,
    startDate: shift(ev.date, -14), endDate: ev.endDate ?? ev.date,
    createdBy: me.id, createdAt: nowIso(),
  };
  await saveCampaign(c);
  await saveEvent({ ...ev, campaignId: c.id });
  await logActivity(me.id, "created a campaign from event", ev.title);
  refresh();
  redirect(`/planner?campaign=${c.id}`);
}
