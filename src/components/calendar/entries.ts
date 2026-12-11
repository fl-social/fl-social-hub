import "server-only";
import { listCampaigns, listEvents, listPlanItems, listPosts } from "@/lib/data";
import { can } from "@/lib/permissions";
import type { GroupScope } from "@/lib/groups";
import type { ChurchEvent, Member, PlanItem } from "@/lib/types";
import { listConnections } from "@/lib/connections";
import { listChannelData, type ChannelPost } from "@/lib/channel-sync";
import { listSeries } from "@/lib/recurring";
import { dayKey, postKind, type CalLink, type Entry } from "./shared";
import type { NativePost } from "./item-preview";

export type CalendarFilter = {
  /** Kinds on show (plan, draft, review, scheduled, published, events). */
  shown: Set<string>;
  platform?: string;
  campaign?: string;
  onlyMine: boolean;
};

/** Everything the calendar shows, filtered and indexed by day (YYYY-MM-DD). */
export async function calendarEntries(me: Member, scope: GroupScope, f: CalendarFilter, link: CalLink) {
  const [posts, items, campaigns, events] = await Promise.all([listPosts(), listPlanItems(), listCampaigns(), listEvents()]).then(
    ([p, i, c, e]) => [p.filter(scope.inScope), i.filter(scope.inScope), c.filter(scope.inScope), e.filter(scope.inScope)] as const,
  );
  // Events can span several days; index them by every day they cover.
  const eventsByDay = new Map<string, ChurchEvent[]>();
  for (const ev of f.shown.has("events") ? events : []) {
    const start = new Date(ev.date + "T12:00:00");
    const end = new Date((ev.endDate ?? ev.date) + "T12:00:00");
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d);
      eventsByDay.set(k, [...(eventsByDay.get(k) ?? []), ev]);
    }
  }
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  // A post started from a plan item inherits the item's campaign colour.
  const itemByPost = new Map(items.filter((i) => i.postId).map((i) => [i.postId!, i]));
  // Posts that start a repeating series (the copies carry recurringSeriesId themselves).
  const seriesSources = new Set((await listSeries().catch(() => [])).map((s) => s.sourcePostId));

  const byDay = new Map<string, Entry[]>();
  const push = (day: string, e: Entry) => byDay.set(day, [...(byDay.get(day) ?? []), e]);
  for (const p of posts) {
    if (!p.scheduledAt) continue;
    if (!f.shown.has(postKind(p))) continue;
    if (f.platform && !p.targets.some((t) => t.platform === f.platform)) continue;
    if (f.campaign && itemByPost.get(p.id)?.campaignId !== f.campaign) continue;
    if (f.onlyMine && p.createdBy !== me.id) continue;
    const d = new Date(p.scheduledAt);
    push(dayKey(d), {
      id: p.id, href: `/posts/${p.id}`, title: p.title, kind: postKind(p),
      time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      platforms: p.targets.map((t) => t.platform),
      campaign: campaignById.get(itemByPost.get(p.id)?.campaignId ?? ""),
      groupColor: scope.groupOf(p).color, groupName: scope.groupOf(p).name,
      repeats: !!p.recurringSeriesId || seriesSources.has(p.id),
      drag: p.status !== "published" && can.editPost(me, p) && (p.status !== "approved" || can.approve(me))
        ? { kind: "post", id: p.id, at: p.scheduledAt, from: dayKey(d), title: p.title } : undefined,
    });
  }
  for (const i of items as PlanItem[]) {
    if (!i.publishDate || i.postId) continue; // once a draft exists, the post represents it
    if (!f.shown.has("plan")) continue;
    if (f.platform && !i.platforms.includes(f.platform as never)) continue;
    if (f.campaign && i.campaignId !== f.campaign) continue;
    if (f.onlyMine && i.assignee !== me.id && i.createdBy !== me.id) continue;
    push(i.publishDate, {
      id: i.id, href: "/planner", title: i.title, kind: "plan", platforms: i.platforms, campaign: campaignById.get(i.campaignId ?? ""),
      groupColor: scope.groupOf(i).color, groupName: scope.groupOf(i).name,
      drag: can.plan(me) ? { kind: "plan", id: i.id, from: i.publishDate, title: i.title } : undefined,
    });
  }
  // Posts the connected accounts published themselves (including ones posted natively on the platform).
  const [conns, channel] = await Promise.all([listConnections(), listChannelData()]);
  const appUrls = new Set(posts.flatMap((p) => p.targets.map((t) => t.postedUrl).filter(Boolean)));
  const nativeById = new Map<string, NativePost>();
  if (f.shown.has("published") && !f.onlyMine && !f.campaign) {
    for (const doc of channel.posts) {
      const c = conns.find((x) => x.id === doc.conn);
      if (!c || (f.platform && c.platform !== f.platform)) continue;
      const gid = c.groups.find((g) => scope.inScope({ groupId: g }));
      if (!gid) continue;
      const g = scope.groups.find((x) => x.id === gid);
      for (const cp of mergeAlbums(doc.posts, c.platform)) {
        if (cp.permalink && appUrls.has(cp.permalink)) continue; // already shown as the Tables post
        const id = `${c.id}|${cp.id}`;
        nativeById.set(id, { ...cp, platform: c.platform, account: c.name, accountUrl: c.url, groupColor: g?.color, groupName: g?.name });
        const d = new Date(cp.date);
        push(dayKey(d), {
          id, href: link({ post: id }),
          title: (cp.caption.split("\n")[0] || (cp.type ? cp.type[0].toUpperCase() + cp.type.slice(1) : "Post")).slice(0, 80),
          kind: "published", native: true, time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
          platforms: [c.platform], groupColor: g?.color, groupName: g?.name,
        });
      }
    }
  }
  for (const list of byDay.values()) list.sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));

  return { posts, campaigns, events, byDay, eventsByDay, nativeById };
}

/** Photos uploaded together (same caption, within 30 minutes) are one album: show them as one post. */
function mergeAlbums(posts: ChannelPost[], platform: string) {
  const merged: ChannelPost[] = [];
  for (const cp of [...posts].sort((a, b) => a.date.localeCompare(b.date))) {
    const prev = merged.at(-1);
    const sameAlbum = prev && platform === "facebook" && prev.caption.trim() === cp.caption.trim() && !prev.video && !cp.video
      && Math.abs(Date.parse(cp.date) - Date.parse(prev.date)) < 30 * 60_000;
    if (!sameAlbum) { merged.push({ ...cp }); continue; }
    const pics = [...(prev.images ?? (prev.image ? [prev.image] : [])), ...(cp.images ?? (cp.image ? [cp.image] : []))];
    Object.assign(prev, {
      images: [...new Set(pics)], type: "album",
      likes: prev.likes + cp.likes, comments: prev.comments + cp.comments, shares: prev.shares + cp.shares,
      reach: prev.reach !== undefined || cp.reach !== undefined ? (prev.reach ?? 0) + (cp.reach ?? 0) : undefined,
    });
  }
  return merged;
}
