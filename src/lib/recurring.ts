import "server-only";
import { db, newId, nowIso } from "./db";
import { listMembers, savePost } from "./data";
import { notify, approversFor } from "./notify";
import { atLeast, can } from "./permissions";
import type { Member, Post } from "./types";
import {
  firstIndexNear, occurrenceAt, safeZone, zonedDate, type RepeatRule,
} from "@/components/composer/repeat-rule";

/**
 * Repeating posts (the weekly Sunday service post, the monthly prayer night…). A series remembers what
 * to post and how often; `generateRecurring` creates the next couple of weeks' posts from it as ordinary
 * scheduled posts, so they show on the calendar and go through approval like any other.
 * Stored in the settings collection as `recur-series-<id>` (field `doc` = "recur-series").
 */
export interface RecurringSeries {
  doc: "recur-series";
  id: string;
  /** The post the series was started from. */
  sourcePostId: string;
  rule: RepeatRule;
  /** The first post's time; repeats keep its weekday / date and wall-clock time. */
  anchorAt: string;
  /** Last day (YYYY-MM-DD, in the rule's zone) a repeat may fall on. */
  endDate?: string;
  groupId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** A publisher who OK'd every repeat: they go out without asking each time (while that person still may). */
  approvedBy?: string;
  approvedAt?: string;
  /** The next repeat not created yet; missing once the series has ended. */
  nextAt?: string;
  stoppedAt?: string;
  stoppedBy?: string;
  /** What each repeat contains (copied from the source post when the series was saved). */
  template: {
    title: string;
    caption: string;
    captionMode?: Post["captionMode"];
    mediaIds: string[];
    targets: { platform: string; caption?: string; options?: Post["targets"][number]["options"] }[];
    thumbnail?: Post["thumbnail"];
  };
}

const KEY = (id: string) => `recur-series-${id}`;

export async function listSeries(opts: { includeStopped?: boolean } = {}) {
  const all = await (await db()).query<RecurringSeries>("settings", { where: ["doc", "recur-series"] });
  return all.filter((s) => opts.includeStopped || !s.stoppedAt).sort((a, b) => (a.nextAt ?? "~").localeCompare(b.nextAt ?? "~"));
}

export async function getSeries(id: string) {
  const s = await (await db()).get<RecurringSeries>("settings", KEY(id));
  return s?.doc === "recur-series" ? s : null;
}

export async function seriesForPost(postId: string) {
  return (await listSeries()).find((s) => s.sourcePostId === postId) ?? null;
}

export async function saveSeries(s: RecurringSeries) {
  await (await db()).put("settings", KEY(s.id), s);
}

export function templateFromPost(p: Post): RecurringSeries["template"] {
  return {
    title: p.title,
    caption: p.caption,
    captionMode: p.captionMode,
    mediaIds: [...p.mediaIds],
    targets: p.targets.map((t) => ({ platform: t.platform, caption: t.caption, options: t.options })),
    thumbnail: p.thumbnail,
  };
}

/** May this member OK every repeat of a series on these platforms in this group? */
export function canApproveSeries(m: Member | null | undefined, platforms: string[], groupId?: string) {
  return !!m && atLeast(m, "publisher") && platforms.every((p) => can.publishTo(m, p)) && (!m.groups?.length || !groupId || m.groups.includes(groupId));
}

export function newSeries(fields: Omit<RecurringSeries, "doc" | "id" | "createdAt" | "updatedAt">): RecurringSeries {
  return { ...fields, doc: "recur-series", id: newId(), createdAt: nowIso(), updatedAt: nowIso() };
}

/**
 * Creates the posts for every repeat in the next `horizonDays` days. Safe to run any number of times
 * and from several places at once: each repeat is claimed once with `recur-<series>-<date>`.
 * Pass `onlyId` to do just one series (right after it's saved).
 */
export async function generateRecurring(horizonDays = 14, onlyId?: string) {
  const store = await db();
  const now = Date.now();
  const horizon = now + horizonDays * 86_400_000;
  const series = onlyId ? [await getSeries(onlyId)].filter((s): s is RecurringSeries => !!s && !s.stoppedAt) : await listSeries();
  if (!series.length) return { series: 0, created: 0 };
  const members = await listMembers();
  let created = 0;

  for (const s of series) {
    const zone = safeZone(s.rule.timeZone);
    const rule = { ...s.rule, timeZone: zone };
    const platforms = s.template.targets.map((t) => t.platform);
    const approver = s.approvedBy ? members.find((m) => m.id === s.approvedBy) : undefined;
    const approved = canApproveSeries(approver, platforms, s.groupId);
    let next: string | undefined;
    let pending = 0;

    for (let n = firstIndexNear(s.anchorAt, rule, now), guard = 0; guard < 500; n++, guard++) {
      const at = occurrenceAt(s.anchorAt, rule, n);
      if (!at) continue;
      const t = Date.parse(at);
      if (t <= now) continue;
      const date = zonedDate(at, zone);
      if (s.endDate && date > s.endDate) break;
      if (t > horizon) { next = at; break; }

      const claim = `recur-${s.id}-${date}`;
      const postId = newId();
      if (!(await store.create("settings", claim, { at: nowIso(), postId, seriesId: s.id }))) continue;
      const stamp = nowIso();
      const post: Post = {
        id: postId,
        groupId: s.groupId,
        title: s.template.title,
        caption: s.template.caption,
        captionMode: s.template.captionMode,
        mediaIds: [...s.template.mediaIds],
        targets: s.template.targets.map((x) => ({ platform: x.platform, caption: x.caption, options: x.options })),
        thumbnail: s.template.thumbnail,
        scheduledAt: at,
        publishMode: "schedule",
        status: approved ? "approved" : "pending_approval",
        createdBy: s.createdBy,
        createdAt: stamp,
        updatedAt: stamp,
        approvedBy: approved ? approver!.id : undefined,
        approvedAt: approved ? stamp : undefined,
        recurringSeriesId: s.id,
      };
      try {
        await savePost(post);
        created++;
        if (!approved) pending++;
      } catch (e) {
        // Let a later run try this date again.
        await store.remove("settings", claim).catch(() => undefined);
        throw e;
      }
    }

    if (next !== s.nextAt) await saveSeries({ ...s, nextAt: next, updatedAt: nowIso() });
    if (pending) {
      await notify("approval_needed", await approversFor(s.groupId), {
        title: `Needs approval: ${s.template.title}`,
        body: `${pending} repeat${pending === 1 ? "" : "s"} of a repeating post ${pending === 1 ? "is" : "are"} ready for review.`,
        link: "/approvals",
      });
    }
  }
  return { series: series.length, created };
}
