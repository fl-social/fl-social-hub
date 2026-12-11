import { groupScope, newItemGroup } from "@/lib/groups";
import { requireMember } from "@/lib/session";
import { EventsPanel } from "@/components/events-panel";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { CalendarFilters } from "@/components/calendar-filters";
import { DayContextMenu } from "@/components/day-context-menu";
import { CalendarDnD } from "@/components/calendar-dnd";
import { CAL_KINDS } from "@/lib/calendar-kinds";
import { PLAN_PLATFORMS } from "@/lib/platforms";
import { calendarEntries } from "@/components/calendar/entries";
import { dayKey, monthKey, type DayData } from "@/components/calendar/shared";
import { CalendarControls, CampaignStrip, calendarTitle } from "@/components/calendar/controls";
import { MonthView } from "@/components/calendar/month-view";
import { DayView, WeekView, YearView } from "@/components/calendar/other-views";
import { ItemPreview } from "@/components/calendar/item-preview";
import { UnscheduledList } from "@/components/calendar/unscheduled";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; d?: string; view?: string; show?: string; platform?: string; campaign?: string; mine?: string; post?: string }>;
}) {
  const me = await requireMember();
  const { m, d: dParam, view: vParam, show, platform: fPlatform, campaign: fCampaign, mine, post: openPost } = await searchParams;
  const view: "month" | "week" | "day" | "year" = vParam === "week" || vParam === "day" || vParam === "year" ? vParam : "month";
  // Filter views (see CalendarFilters): which kinds are visible, plus platform / campaign / "only mine".
  const shown = new Set(show === undefined ? CAL_KINDS.map((k) => k.id) : show === "none" ? [] : show.split(","));
  const onlyMine = mine === "1";
  const now = new Date();
  // The date the view is centred on: ?d=YYYY-MM-DD, else ?m=YYYY-MM, else today.
  const anchor = dParam && /^\d{4}-\d{2}-\d{2}$/.test(dParam) ? new Date(dParam + "T12:00:00")
    : m && /^\d{4}-\d{2}$/.test(m) ? new Date(`${m}-01T12:00:00`) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const [y, mo] = [anchor.getFullYear(), anchor.getMonth() + 1];
  const first = new Date(y, mo - 1, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(y, mo, 0).getDate();
  /** Calendar link that keeps the current filters. */
  const link = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ view, d: dayKey(anchor), show, platform: fPlatform, campaign: fCampaign, mine, ...p })) if (v) q.set(k, v);
    if (q.get("view") === "month") q.delete("view");
    return `/calendar?${q}`;
  };
  const shift = (days: number, months = 0) => { const x = new Date(anchor); x.setMonth(x.getMonth() + months); x.setDate(x.getDate() + days); return dayKey(x); };
  const weekStart = new Date(anchor); weekStart.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => { const x = new Date(weekStart); x.setDate(weekStart.getDate() + i); return x; });

  const scope = await groupScope(me);
  const { posts, campaigns, events, byDay, eventsByDay, nativeById } = await calendarEntries(
    me, scope, { shown, platform: fPlatform, campaign: fCampaign, onlyMine }, link,
  );
  const preview = openPost ? nativeById.get(openPost) : undefined;
  const closeHref = link({ post: undefined });

  const unscheduled = posts.filter((p) => !p.scheduledAt && p.status !== "published");
  const cells = Array.from({ length: Math.ceil((startOffset + daysInMonth) / 7) * 7 }, (_, i) => {
    const day = i - startOffset + 1;
    return day >= 1 && day <= daysInMonth ? new Date(y, mo - 1, day) : null;
  });
  const monthCampaigns = campaigns.filter((c) => [...byDay.values()].flat().some((e) => e.campaign?.id === c.id));
  const showGroups = scope.active === "all" && scope.groups.length > 1;
  const data: DayData = {
    byDay, eventsByDay, link, todayKey: dayKey(now), month: monthKey(first), showGroups,
    canPlan: can.plan(me), canPost: can.createPost(me),
  };
  const step = (dir: 1 | -1) => view === "year" ? shift(0, 12 * dir) : view === "month" ? shift(0, dir) : shift((view === "week" ? 7 : 1) * dir);

  return (
    <>
      <PageHeader
        title={calendarTitle(view, anchor, weekDays)}
        doodle="calendar"
        subtitle="Posts, plan items and events together. Times are in your local time."
        action={<CalendarControls view={view} link={link} prev={step(-1)} today={dayKey(now)} next={step(1)} />}
      />

      <EventsPanel
        events={events}
        canPlan={can.plan(me)}
        groups={scope.groups.map((g) => ({ id: g.id, name: g.name, color: g.color }))}
        defaultGroupId={newItemGroup(scope)}
      />

      {/* Filter views: the toggles double as the legend */}
      <CalendarFilters
        platforms={PLAN_PLATFORMS.map((p) => ({ id: p.id, name: p.name }))}
        campaigns={campaigns.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      />
      <CampaignStrip campaigns={monthCampaigns} />

      <DayContextMenu canPlan={can.plan(me)} canPost={can.createPost(me)} />
      <CalendarDnD />
      <p className="-mt-2 mb-3 hidden text-xs text-muted md:block">Tip: drag a plan item, draft or scheduled post to another day to move it (or right-click it, or focus it and press M, to pick a date). Right-click a day (or use its +) to add something.</p>

      {view === "month" && <MonthView data={data} cells={cells} />}
      {view === "week" && <WeekView data={data} days={weekDays} />}
      {view === "day" && <DayView data={data} day={anchor} />}
      {view === "year" && <YearView data={data} year={y} />}

      {preview && <ItemPreview preview={preview} closeHref={closeHref} showGroups={showGroups} />}

      <UnscheduledList posts={unscheduled} />
    </>
  );
}
