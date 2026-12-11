"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { getURLFromRedirectError } from "next/dist/client/components/redirect";
import { savePostAction, type FormState } from "@/app/actions";
import { requireMember } from "@/lib/session";
import { atLeast, can } from "@/lib/permissions";
import { getPost, logActivity } from "@/lib/data";
import { nowIso } from "@/lib/db";
import { assertGroupAccess } from "@/lib/groups";
import {
  canApproveSeries, generateRecurring, getSeries, newSeries, saveSeries, seriesForPost, templateFromPost, type RecurringSeries,
} from "@/lib/recurring";
import { isRepeatFreq, safeZone } from "@/components/composer/repeat-rule";
import type { Member } from "@/lib/types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The composer's form action: saves the post exactly as before (savePostAction), then starts, changes or
 * stops its repeating series. savePostAction ends by redirecting to the post, so the series work happens
 * when that redirect comes through, and the redirect then carries on.
 */
export async function savePostWithRepeatAction(prev: FormState, formData: FormData): Promise<FormState> {
  const repeat = String(formData.get("repeat") ?? "none");
  const endDate = String(formData.get("repeatEnd") ?? "");
  const intent = String(formData.get("intent") ?? "draft");
  const wantsRepeat = isRepeatFreq(repeat) && intent === "schedule";
  if (wantsRepeat) {
    if (endDate && !DATE.test(endDate)) return { error: "Pick a valid end date for the repeats." };
    const when = String(formData.get("scheduledAt") ?? "");
    if (endDate && when && endDate < when.slice(0, 10)) return { error: "The repeat end date is before the first post." };
  }

  try {
    return await savePostAction(prev, formData);
  } catch (e) {
    if (!isRedirectError(e)) throw e;
    const postId = /^\/posts\/([\w-]+)/.exec(getURLFromRedirectError(e))?.[1];
    if (postId) {
      try {
        await applyRepeat(postId, {
          freq: wantsRepeat ? repeat : "none",
          endDate: endDate || undefined,
          timeZone: String(formData.get("timeZone") ?? ""),
          seriesId: String(formData.get("repeatSeriesId") ?? "") || undefined,
        });
      } catch (err) {
        // The post itself is saved; don't lose that over the series.
        console.error("[recurring] couldn't save the repeat", err);
      }
    }
    throw e;
  }
}

async function applyRepeat(postId: string, r: { freq: string; endDate?: string; timeZone: string; seriesId?: string }) {
  const me = await requireMember();
  const post = await getPost(postId);
  if (!post) return;
  const existing = (r.seriesId ? await getSeries(r.seriesId) : null) ?? (await seriesForPost(postId));
  const mine = existing && existing.sourcePostId === postId && !existing.stoppedAt ? existing : null;

  if (!isRepeatFreq(r.freq) || !post.scheduledAt) {
    // Only stop a series the composer showed as repeating and the person switched off.
    if (mine && r.seriesId === mine.id && canManage(me, mine)) {
      await saveSeries({ ...mine, stoppedAt: nowIso(), stoppedBy: me.id, updatedAt: nowIso() });
      await logActivity(me.id, "stopped repeating", post.title, undefined, post.groupId);
    }
    return;
  }

  const platforms = post.targets.map((t) => t.platform);
  const approvedBy = canApproveSeries(me, platforms, post.groupId) ? me.id : undefined;
  const fields = {
    sourcePostId: post.id,
    rule: { freq: r.freq, timeZone: safeZone(r.timeZone || mine?.rule.timeZone) },
    anchorAt: post.scheduledAt,
    endDate: r.endDate,
    groupId: post.groupId,
    template: templateFromPost(post),
    approvedBy,
    approvedAt: approvedBy ? nowIso() : undefined,
  };
  const series: RecurringSeries = mine
    ? { ...mine, ...fields, nextAt: undefined, updatedAt: nowIso() }
    : newSeries({ ...fields, createdBy: me.id });
  await saveSeries(series);
  if (!mine) await logActivity(me.id, "set to repeat", post.title, r.freq, post.groupId);
  await generateRecurring(14, series.id);
  revalidatePath("/", "layout");
}

const canManage = (me: Member, s: RecurringSeries) => atLeast(me, "publisher") || (can.createPost(me) && s.createdBy === me.id);

/** For the composer when editing: does this post start a repeating series? */
export async function seriesForPostAction(postId: string): Promise<{ id: string; freq: RecurringSeries["rule"]["freq"]; endDate?: string } | null> {
  const me = await requireMember();
  if (!can.createPost(me)) return null;
  const s = await seriesForPost(postId);
  if (!s) return null;
  try { await assertGroupAccess(me, s); } catch { return null; }
  return { id: s.id, freq: s.rule.freq, endDate: s.endDate };
}

async function loadManaged(formData: FormData) {
  const me = await requireMember();
  const s = await getSeries(String(formData.get("id") ?? ""));
  if (!s) throw new Error("That repeating post no longer exists.");
  await assertGroupAccess(me, s);
  return { me, s };
}

/** Stops future repeats. Posts already created stay on the calendar (delete them there if needed). */
export async function stopSeriesAction(formData: FormData) {
  const { me, s } = await loadManaged(formData);
  if (!canManage(me, s)) throw new Error("Only the person who set it up, or a publisher, can stop this.");
  if (s.stoppedAt) return;
  await saveSeries({ ...s, stoppedAt: nowIso(), stoppedBy: me.id, nextAt: undefined, updatedAt: nowIso() });
  await logActivity(me.id, "stopped repeating", s.template.title, undefined, s.groupId);
  revalidatePath("/templates");
}

/** A publisher OKs every future repeat, so they're scheduled without asking each time. */
export async function approveSeriesAction(formData: FormData) {
  const { me, s } = await loadManaged(formData);
  if (!canApproveSeries(me, s.template.targets.map((t) => t.platform), s.groupId)) {
    throw new Error("Only a publisher who looks after all of its platforms can approve every repeat.");
  }
  await saveSeries({ ...s, approvedBy: me.id, approvedAt: nowIso(), updatedAt: nowIso() });
  await logActivity(me.id, "approved repeats of", s.template.title, undefined, s.groupId);
  revalidatePath("/templates");
}
