"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getPlanItem, getPost, logActivity, savePlanItem, savePost } from "@/lib/data";
import { assertGroupAccess } from "@/lib/groups";
import { nowIso } from "@/lib/db";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fmt = (d: string) => new Date(d.length === 10 ? d + "T12:00:00Z" : d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/**
 * Drag-to-reschedule on the calendar. Plan items move their publish date; posts move their scheduled
 * time to the new day (the browser sends the new moment so the time of day stays the same locally).
 */
export async function rescheduleAction(input: { kind: "plan" | "post"; id: string; day: string; at?: string }): Promise<{ error?: string }> {
  const me = await requireMember();
  if (!DAY.test(input.day)) return { error: "That isn't a valid day." };
  try {
    if (input.kind === "plan") {
      if (!can.plan(me)) return { error: "You don't have permission to plan content." };
      const item = await getPlanItem(input.id);
      if (!item) return { error: "That plan item no longer exists." };
      await assertGroupAccess(me, item);
      if (item.publishDate === input.day) return {};
      await savePlanItem({ ...item, publishDate: input.day });
      await logActivity(me.id, `moved plan item to ${fmt(input.day)}`, item.title);
    } else {
      const post = await getPost(input.id);
      if (!post) return { error: "That post no longer exists." };
      await assertGroupAccess(me, post);
      if (post.status === "published") return { error: "Published posts can't be moved." };
      if (!can.editPost(me, post)) return { error: "You can't edit this post." };
      if (post.status === "approved" && !can.approve(me)) return { error: "Only publishers and admins can move an approved post." };
      const at = input.at && !Number.isNaN(Date.parse(input.at)) ? new Date(input.at).toISOString() : `${input.day}T09:00:00.000Z`;
      if (!at.startsWith(input.day) && Math.abs(Date.parse(at) - Date.parse(input.day + "T12:00:00Z")) > 36 * 3600_000) return { error: "That time doesn't match the day." };
      if (Date.parse(at) < Date.now() - 60_000 && post.status === "approved") return { error: "That time has already passed. Pick a later day." };
      await savePost({ ...post, scheduledAt: at, publishMode: post.publishMode === "draft" ? "draft" : "schedule", updatedAt: nowIso() });
      await logActivity(me.id, `rescheduled to ${fmt(at)}`, post.title);
    }
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/", "layout");
  return {};
}
