import "server-only";
import { listMembers, listPosts } from "./data";
import { groupScope } from "./groups";
import { displayName } from "./member-name";
import { PLATFORMS, platformById } from "./platforms";
import type { Member, Post } from "./types";

const DAY = 86_400_000;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const RANGE_PRESETS = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "365d", label: "12 months", days: 365 },
] as const;

export type AnalyticsQuery = { from?: string; to?: string; range?: string; platform?: string };

/** Turn URL params into a concrete, inclusive date range (defaults to the last 30 days). */
export function resolveRange(q: AnalyticsQuery) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const valid = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T00:00:00") : undefined);
  let from = valid(q.from);
  let to = valid(q.to);
  const preset = RANGE_PRESETS.find((p) => p.id === q.range);
  if (!from || !to || from > to) {
    const days = preset?.days ?? 30;
    to = today;
    from = new Date(today.getTime() - (days - 1) * DAY);
  }
  const platform = PLATFORMS.some((p) => p.id === q.platform) ? q.platform! : "";
  const days = Math.round((to.getTime() - from.getTime()) / DAY) + 1;
  const label = `${from.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: from.getFullYear() === to.getFullYear() ? undefined : "numeric" })} – ${to.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  return { from, to, fromIso: iso(from), toIso: iso(to), days, platform, preset: q.from ? "custom" : (preset?.id ?? "30d"), label };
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

export function computeAnalytics(allPosts: Post[], members: Member[], range: Range) {
  const start = range.from.getTime();
  const end = range.to.getTime() + DAY;
  const posts = allPosts
    .filter((p) => when(p) >= start && when(p) < end)
    .filter((p) => !range.platform || p.targets.some((t) => t.platform === range.platform));
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const teams = new Map(members.map((m) => [m.id, m.team]));

  // Same-length window just before this one, for "vs previous period".
  const prevStart = start - range.days * DAY;
  const prev = allPosts.filter((p) => when(p) >= prevStart && when(p) < start && (!range.platform || p.targets.some((t) => t.platform === range.platform)));

  const targets = posts.flatMap((p) => p.targets.filter((t) => !range.platform || t.platform === range.platform));
  const published = posts.filter((p) => p.status === "published").length;
  const delivered = targets.filter((t) => t.state === "posted" || t.postedAt).length;
  const failed = targets.filter((t) => t.state === "failed").length;
  const approvalHours = posts.filter((p) => p.approvedAt).map((p) => (Date.parse(p.approvedAt!) - Date.parse(p.createdAt)) / 3_600_000);
  const avgApproval = approvalHours.length ? approvalHours.reduce((a, b) => a + b, 0) / approvalHours.length : null;

  const byPlatform = PLATFORMS.filter((p) => !range.platform || p.id === range.platform).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    count: posts.filter((x) => x.targets.some((t) => t.platform === p.id)).length,
    delivered: posts.flatMap((x) => x.targets).filter((t) => t.platform === p.id && (t.state === "posted" || t.postedAt)).length,
  }));

  const byStatus = Object.entries(STATUS_LABEL).map(([id, label]) => ({ id, label, count: posts.filter((p) => p.status === id).length }));

  // Daily buckets for short ranges, weekly (Monday) for longer ones.
  const weekly = range.days > 35;
  const buckets: { start: Date; label: string; count: number; published: number }[] = [];
  const cursor = new Date(range.from);
  if (weekly) cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  while (cursor.getTime() < end) {
    const s = cursor.getTime();
    const e = s + (weekly ? 7 : 1) * DAY;
    const inB = posts.filter((p) => when(p) >= s && when(p) < e);
    buckets.push({
      start: new Date(s),
      label: new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      count: inB.length,
      published: inB.filter((p) => p.status === "published").length,
    });
    cursor.setDate(cursor.getDate() + (weekly ? 7 : 1));
  }

  const contributors = [...posts.reduce((m, p) => m.set(p.createdBy, (m.get(p.createdBy) ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({ id, name: names.get(id) ?? id, team: teams.get(id), count }));

  const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);

  return {
    range,
    totals: {
      posts: posts.length,
      published,
      delivered,
      failed,
      avgApprovalHours: avgApproval,
      postsChange: pct(posts.length, prev.length),
      publishedChange: pct(published, prev.filter((p) => p.status === "published").length),
    },
    byPlatform,
    byStatus,
    series: { unit: weekly ? ("week" as const) : ("day" as const), buckets },
    contributors,
    rows: posts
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

/** Analytics for the signed-in member, scoped to the profile groups they can see. */
export async function analyticsFor(me: Member, q: AnalyticsQuery) {
  const scope = await groupScope(me);
  const [posts, members] = await Promise.all([listPosts(), listMembers()]);
  const range = resolveRange(q);
  const groupName = scope.active === "all" ? "All groups" : scope.groups.find((g) => g.id === scope.active)?.name ?? "";
  return { ...computeAnalytics(posts.filter(scope.inScope), members, range), groupName };
}

/** A compact text version for Zaza to reason over. */
export function analyticsBrief(a: Analytics & { groupName: string }) {
  return JSON.stringify({
    period: a.range.label,
    days: a.range.days,
    platformFilter: a.range.platform ? platformById(a.range.platform)?.name : "All platforms",
    profileGroup: a.groupName,
    totals: a.totals,
    byPlatform: a.byPlatform.map(({ name, count, delivered }) => ({ name, posts: count, delivered })),
    byStatus: a.byStatus,
    [a.series.unit === "week" ? "perWeek" : "perDay"]: a.series.buckets.map((b) => ({ from: iso(b.start), posts: b.count, published: b.published })),
    contributors: a.contributors.slice(0, 10).map(({ name, team, count }) => ({ name, team, posts: count })),
    posts: a.rows.slice(-60),
    note: "Views, reach, likes and followers are not available yet: platform accounts are not connected (coming in phase 2). Only team workflow data is available.",
  });
}
