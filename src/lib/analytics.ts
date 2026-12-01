import "server-only";
import { listMembers, listPosts } from "./data";
import { groupScope } from "./groups";
import { displayName } from "./member-name";
import { PLATFORMS, platformById } from "./platforms";
import type { Member, Post } from "./types";

const DAY = 86_400_000;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseDay = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T00:00:00") : undefined);
const fmtRange = (from: Date, to: Date) =>
  `${from.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: from.getFullYear() === to.getFullYear() ? undefined : "numeric" })} – ${to.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY) + 1;

export const RANGE_PRESETS = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "365d", label: "12 months", days: 365 },
] as const;

export const COMPARE_MODES = [
  { id: "prev", label: "Previous period" },
  { id: "year", label: "Same dates last year" },
  { id: "custom", label: "Custom range" },
  { id: "off", label: "No comparison" },
] as const;
export type CompareMode = (typeof COMPARE_MODES)[number]["id"];

export type AnalyticsQuery = { from?: string; to?: string; range?: string; platform?: string; cmp?: string; cfrom?: string; cto?: string; group?: string };

/** Turn URL params into concrete, inclusive date ranges (defaults: last 30 days vs the 30 days before). */
export function resolveRange(q: AnalyticsQuery) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let from = parseDay(q.from);
  let to = parseDay(q.to);
  const preset = RANGE_PRESETS.find((p) => p.id === q.range);
  if (!from || !to || from > to) {
    const days = preset?.days ?? 30;
    to = today;
    from = new Date(today.getTime() - (days - 1) * DAY);
  }
  const platform = PLATFORMS.some((p) => p.id === q.platform) ? q.platform! : "";
  const days = daysBetween(from, to);

  // The range to compare against.
  let mode: CompareMode = COMPARE_MODES.some((m) => m.id === q.cmp) ? (q.cmp as CompareMode) : "prev";
  let cFrom: Date | undefined;
  let cTo: Date | undefined;
  if (mode === "custom") {
    cFrom = parseDay(q.cfrom);
    cTo = parseDay(q.cto);
    if (!cFrom || !cTo || cFrom > cTo) mode = "prev";
  }
  if (mode === "year") {
    cFrom = new Date(from); cFrom.setFullYear(cFrom.getFullYear() - 1);
    cTo = new Date(to); cTo.setFullYear(cTo.getFullYear() - 1);
  }
  if (mode === "prev") {
    cTo = new Date(from.getTime() - DAY);
    cFrom = new Date(cTo.getTime() - (days - 1) * DAY);
  }
  const compare =
    mode === "off" || !cFrom || !cTo
      ? null
      : { mode, from: cFrom, to: cTo, fromIso: iso(cFrom), toIso: iso(cTo), days: daysBetween(cFrom, cTo), label: fmtRange(cFrom, cTo) };

  return {
    from, to, fromIso: iso(from), toIso: iso(to), days, platform,
    preset: q.from ? "custom" : (preset?.id ?? "30d"),
    /** Profile group picked on the Analytics page (only used when the sidebar shows all groups). */
    group: q.group && /^[\w-]{1,64}$/.test(q.group) ? q.group : "",
    label: fmtRange(from, to),
    compareMode: mode,
    compare,
  };
}
export type Range = ReturnType<typeof resolveRange>;

/** When a post "happened" for reporting: its publish time if set, else when it was created. */
const when = (p: Post) => Date.parse(p.scheduledAt ?? p.createdAt);

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_approval: "Awaiting approval",
  changes_requested: "Changes requested",
  approved: "Scheduled",
  published: "Published",
};

/** Everything measured for one date window. */
function measure(allPosts: Post[], from: Date, to: Date, platform: string, unit: "day" | "week") {
  const start = from.getTime();
  const end = to.getTime() + DAY;
  const posts = allPosts
    .filter((p) => when(p) >= start && when(p) < end)
    .filter((p) => !platform || p.targets.some((t) => t.platform === platform));
  const targets = posts.flatMap((p) => p.targets.filter((t) => !platform || t.platform === platform));
  const approvalHours = posts.filter((p) => p.approvedAt).map((p) => (Date.parse(p.approvedAt!) - Date.parse(p.createdAt)) / 3_600_000);

  const buckets: { start: Date; label: string; count: number; published: number }[] = [];
  const cursor = new Date(from);
  if (unit === "week") cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  while (cursor.getTime() < end) {
    const s = cursor.getTime();
    const e = s + (unit === "week" ? 7 : 1) * DAY;
    const inB = posts.filter((p) => when(p) >= s && when(p) < e);
    buckets.push({
      start: new Date(s),
      label: new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      count: inB.length,
      published: inB.filter((p) => p.status === "published").length,
    });
    cursor.setDate(cursor.getDate() + (unit === "week" ? 7 : 1));
  }

  return {
    posts,
    totals: {
      posts: posts.length,
      published: posts.filter((p) => p.status === "published").length,
      delivered: targets.filter((t) => t.state === "posted" || t.postedAt).length,
      failed: targets.filter((t) => t.state === "failed").length,
      avgApprovalHours: approvalHours.length ? approvalHours.reduce((a, b) => a + b, 0) / approvalHours.length : null,
    },
    byPlatform: Object.fromEntries(
      PLATFORMS.map((p) => [p.id, {
        count: posts.filter((x) => x.targets.some((t) => t.platform === p.id)).length,
        delivered: posts.flatMap((x) => x.targets).filter((t) => t.platform === p.id && (t.state === "posted" || t.postedAt)).length,
      }]),
    ) as Record<string, { count: number; delivered: number }>,
    byStatus: Object.fromEntries(Object.keys(STATUS_LABEL).map((id) => [id, posts.filter((p) => p.status === id).length])) as Record<string, number>,
    buckets,
  };
}

/** Percentage change from b to a; null when there's nothing to compare with. */
export const pctChange = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? null : 0);

export function computeAnalytics(allPosts: Post[], members: Member[], range: Range) {
  const unit = range.days > 35 ? ("week" as const) : ("day" as const);
  const cur = measure(allPosts, range.from, range.to, range.platform, unit);
  const cmp = range.compare ? measure(allPosts, range.compare.from, range.compare.to, range.platform, range.compare.days > 35 ? "week" : "day") : null;
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const teams = new Map(members.map((m) => [m.id, m.team]));
  const change = (k: "posts" | "published" | "delivered" | "failed") => (cmp ? pctChange(cur.totals[k], cmp.totals[k]) : null);

  return {
    range,
    totals: {
      ...cur.totals,
      postsChange: change("posts"),
      publishedChange: change("published"),
      deliveredChange: change("delivered"),
    },
    byPlatform: PLATFORMS.filter((p) => !range.platform || p.id === range.platform).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      count: cur.byPlatform[p.id].count,
      delivered: cur.byPlatform[p.id].delivered,
      compareCount: cmp?.byPlatform[p.id].count ?? null,
    })),
    byStatus: Object.entries(STATUS_LABEL).map(([id, label]) => ({ id, label, count: cur.byStatus[id], compareCount: cmp?.byStatus[id] ?? null })),
    series: { unit, buckets: cur.buckets },
    /** The comparison window, measured the same way. */
    compare: cmp && range.compare
      ? { ...range.compare, totals: cmp.totals, series: { unit: range.compare.days > 35 ? "week" : "day", buckets: cmp.buckets } }
      : null,
    contributors: [...cur.posts.reduce((m, p) => m.set(p.createdBy, (m.get(p.createdBy) ?? 0) + 1), new Map<string, number>())]
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({ id, name: names.get(id) ?? id, team: teams.get(id), count })),
    rows: cur.posts
      .sort((a, b) => when(a) - when(b))
      .map((p) => ({
        date: new Date(when(p)).toISOString(),
        title: p.title,
        status: STATUS_LABEL[p.status] ?? p.status,
        platforms: p.targets.map((t) => platformById(t.platform)?.name ?? t.platform).join(", "),
        author: names.get(p.createdBy) ?? p.createdBy,
        approvedBy: p.approvedBy ? names.get(p.approvedBy) ?? p.approvedBy : "",
      })),
    /** Channel metrics (views, reach, followers) need the platform connections from phase 2. */
    channelMetricsAvailable: false,
  };
}
export type Analytics = ReturnType<typeof computeAnalytics>;

/** Which groups this view covers: the sidebar's group, or (when it shows all) the group picked on the page. */
async function viewScope(me: Member, group?: string) {
  const scope = await groupScope(me);
  const picked = scope.active === "all" && group ? scope.groups.find((g) => g.id === group) : undefined;
  const ids = new Set(picked ? [picked.id] : scope.groups.filter((g) => scope.active === "all" || g.id === scope.active).map((g) => g.id));
  const groupName = picked ? picked.name : scope.active === "all" ? "All groups" : scope.groups.find((g) => g.id === scope.active)?.name ?? "";
  return { scope, ids, picked, groupName, inView: (x: { groupId?: string }) => scope.inScope(x) && (!picked || scope.groupOf(x).id === picked.id) };
}

/** Analytics for the signed-in member, scoped to the profile groups they can see. */
export async function analyticsFor(me: Member, q: AnalyticsQuery) {
  const v = await viewScope(me, q.group);
  const [posts, members] = await Promise.all([listPosts(), listMembers()]);
  const range = resolveRange(q);
  return { ...computeAnalytics(posts.filter(v.inView), members, range), groupName: v.groupName };
}

/** The URL params that reproduce a view (used by exports, the report and Zaza). */
export function rangeParams(r: Range): Record<string, string> {
  return {
    from: r.fromIso,
    to: r.toIso,
    ...(r.platform ? { platform: r.platform } : {}),
    ...(r.group ? { group: r.group } : {}),
    ...(r.compareMode !== "prev" ? { cmp: r.compareMode } : {}),
    ...(r.compareMode === "custom" && r.compare ? { cfrom: r.compare.fromIso, cto: r.compare.toIso } : {}),
  };
}

/** A compact text version for Zaza to reason over. */
export function analyticsBrief(a: Analytics & { groupName: string }) {
  return JSON.stringify({
    period: a.range.label,
    days: a.range.days,
    platformFilter: a.range.platform ? platformById(a.range.platform)?.name : "All platforms",
    profileGroup: a.groupName,
    totals: a.totals,
    comparedWith: a.compare
      ? { period: a.compare.label, kind: a.compare.mode, days: a.compare.days, totals: a.compare.totals, perPlatform: a.byPlatform.map((p) => ({ name: p.name, posts: p.compareCount })), perStatus: a.byStatus.map((s) => ({ status: s.label, posts: s.compareCount })) }
      : "none",
    byPlatform: a.byPlatform.map(({ name, count, delivered }) => ({ name, posts: count, delivered })),
    byStatus: a.byStatus.map(({ label, count }) => ({ status: label, posts: count })),
    [a.series.unit === "week" ? "perWeek" : "perDay"]: a.series.buckets.map((b) => ({ from: iso(b.start), posts: b.count, published: b.published })),
    contributors: a.contributors.slice(0, 10).map(({ name, team, count }) => ({ name, team, posts: count })),
    posts: a.rows.slice(-60),
    note: "Views, reach, likes and followers are not available yet: platform accounts are not connected (coming in phase 2). Only team workflow data is available.",
  });
}

/**
 * Numbers from the connected accounts themselves (followers, reach, views, engagement),
 * for the period and comparison period, limited to the profile groups and platform in view.
 */
export async function channelAnalytics(me: Member, q: AnalyticsQuery) {
  const { listConnections } = await import("./connections");
  const { listChannelData } = await import("./channel-sync");
  const range = resolveRange(q);
  const visible = (await viewScope(me, q.group)).ids;
  const conns = (await listConnections()).filter(
    (c) => ["facebook", "instagram", "tiktok", "youtube", "pinterest"].includes(c.platform) && c.groups.some((g) => visible.has(g)) && (!range.platform || c.platform === range.platform),
  );
  const { days, posts } = await listChannelData();
  const inWin = (d: string, from: Date, to: Date) => d >= iso(from) && d <= iso(to);
  const inWinIso = (d: string, from: Date, to: Date) => { const t = Date.parse(d); return t >= from.getTime() && t < to.getTime() + DAY; };

  const measureAccount = (connId: string, from: Date, to: Date, strict = false) => {
    const ds = days.filter((d) => d.conn === connId).sort((a, b) => a.date.localeCompare(b.date));
    const win = ds.filter((d) => inWin(d.date, from, to));
    const stored = posts.find((p) => p.conn === connId)?.posts ?? [];
    // Only report a number when the stored data actually covers this window (otherwise comparisons mislead).
    const daysInWin = Math.round((to.getTime() - from.getTime()) / DAY) + 1;
    const reachCovered = !strict || win.filter((d) => d.reach !== undefined).length >= Math.ceil(daysInWin * 0.8);
    const oldestPost = stored.reduce((m, p) => (p.date < m ? p.date : m), "9999");
    const postsCovered = !strict || stored.length < 50 || Date.parse(oldestPost) <= from.getTime();
    const withF = ds.filter((d) => d.followers !== undefined && d.date <= iso(to));
    const end = withF.at(-1)?.followers;
    const startSnap = ds.filter((d) => d.followers !== undefined && d.date >= iso(from) && d.date <= iso(to))[0];
    const ps = stored.filter((p) => inWinIso(p.date, from, to));
    const reachDays = win.filter((d) => d.reach !== undefined);
    return {
      followers: end,
      followerGrowth: end !== undefined && startSnap?.followers !== undefined && startSnap.date !== withF.at(-1)?.date ? end - startSnap.followers : undefined,
      reach: reachDays.length && reachCovered ? reachDays.reduce((s, d) => s + (d.reach ?? 0), 0) : undefined,
      views: postsCovered && ps.some((p) => p.views !== undefined) ? ps.reduce((s, p) => s + (p.views ?? 0), 0) : undefined,
      engagement: postsCovered ? ps.reduce((s, p) => s + p.likes + p.comments + p.shares, 0) : undefined,
      posts: ps,
    };
  };
  const sum = (xs: (number | undefined)[]) => (xs.some((x) => x !== undefined) ? xs.reduce<number>((s, x) => s + (x ?? 0), 0) : undefined);

  const accounts = conns.map((c) => {
    const now = measureAccount(c.id, range.from, range.to);
    const was = range.compare ? measureAccount(c.id, range.compare.from, range.compare.to, true) : null;
    return { id: c.id, platform: c.platform, name: c.name, url: c.url, statsAt: c.statsAt, statsError: c.statsError, now, was };
  });
  // A comparison total only counts when every account with a number now also has one for the earlier period.
  const totals = (k: "followers" | "followerGrowth" | "reach" | "views" | "engagement", w: "now" | "was") =>
    w === "was" && accounts.some((a) => a.now[k] !== undefined && a.was?.[k] === undefined)
      ? undefined
      : sum(accounts.map((a) => (w === "now" ? a.now[k] : a.was?.[k])));
  // What was actually posted on the connected accounts: per day/week and per platform.
  const unit = range.days > 35 ? ("week" as const) : ("day" as const);
  const nowPosts = accounts.flatMap((a) => a.now.posts.map((p) => ({ ...p, platform: a.platform })));
  const rhythm: { start: string; label: string; total: number; byPlatform: Record<string, number> }[] = [];
  const cursor = new Date(range.from);
  if (unit === "week") cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  while (cursor.getTime() < range.to.getTime() + DAY) {
    const s = cursor.getTime();
    const e = s + (unit === "week" ? 7 : 1) * DAY;
    const inB = nowPosts.filter((p) => { const t = Date.parse(p.date); return t >= s && t < e; });
    const byPlatform: Record<string, number> = {};
    for (const p of inB) byPlatform[p.platform] = (byPlatform[p.platform] ?? 0) + 1;
    rhythm.push({ start: new Date(s).toISOString(), label: new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), total: inB.length, byPlatform });
    cursor.setDate(cursor.getDate() + (unit === "week" ? 7 : 1));
  }
  const platforms = [...new Set(accounts.map((a) => a.platform))];
  const postedBy = platforms.map((id) => {
    const accs = accounts.filter((a) => a.platform === id);
    const wasCovered = !!range.compare && accs.every((a) => a.was?.engagement !== undefined);
    return { id, now: accs.reduce((n, a) => n + a.now.posts.length, 0), was: wasCovered ? accs.reduce((n, a) => n + (a.was?.posts.length ?? 0), 0) : undefined };
  });
  const posted = { now: postedBy.reduce((n, p) => n + p.now, 0), was: postedBy.every((p) => p.was !== undefined) && postedBy.length ? postedBy.reduce((n, p) => n + (p.was ?? 0), 0) : undefined };

  const topPosts = accounts
    .flatMap((a) => a.now.posts.map((p) => ({ ...p, platform: a.platform, account: a.name, score: p.likes + p.comments + p.shares })))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return {
    connected: conns.length,
    syncing: conns.filter((c) => !c.statsAt).length,
    accounts: accounts.map(({ now, was, ...a }) => ({ ...a, now: { ...now, posts: now.posts.length }, was: was ? { ...was, posts: was.posts.length } : null })),
    totals: (["followers", "followerGrowth", "reach", "views", "engagement"] as const).map((k) => ({ key: k, now: totals(k, "now"), was: range.compare ? totals(k, "was") : undefined })),
    topPosts,
    rhythm: { unit, buckets: rhythm },
    postedBy,
    posted,
  };
}
export type ChannelAnalytics = Awaited<ReturnType<typeof channelAnalytics>>;
