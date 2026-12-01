import Link from "next/link";
import { groupScope } from "@/lib/groups";
import { requireMember } from "@/lib/session";
import { listCampaigns, listEvents, listPlanItems, listPosts } from "@/lib/data";
import { EventsPanel } from "@/components/events-panel";
import { can } from "@/lib/permissions";
import { newItemGroup } from "@/lib/groups";
import { PageHeader, PlatformIcon } from "@/components/ui";
import { Doodle, type DoodleName } from "@/components/doodles";
import { readableOn } from "@/components/planner/shared";
import { CalendarFilters } from "@/components/calendar-filters";
import { DayContextMenu } from "@/components/day-context-menu";
import { CalendarDnD } from "@/components/calendar-dnd";
import { CAL_KINDS } from "@/lib/calendar-kinds";
import { PLAN_PLATFORMS } from "@/lib/platforms";
import type { Campaign, PlanItem, Post } from "@/lib/types";
import { listConnections } from "@/lib/connections";
import { listChannelData, type ChannelPost } from "@/lib/channel-sync";
import { platformById } from "@/lib/platforms";
import { ExternalLink, Eye, Heart, MessageCircle, Repeat2, Users, X } from "lucide-react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Kind = "plan" | "draft" | "review" | "scheduled" | "published";

/** How each kind of entry looks, so the calendar reads at a glance. */
const KINDS: Record<Kind, { label: string; icon: DoodleName; cls: string }> = {
  plan: { label: "Plan item", icon: "compass", cls: "border-2 border-dashed text-ink" },
  draft: { label: "Draft", icon: "pencil", cls: "border-2 border-dotted border-muted/50 bg-surface-2 text-muted" },
  review: { label: "Awaiting approval", icon: "hourglass", cls: "border-2 border-warn/40 bg-warn-soft text-warn" },
  scheduled: { label: "Scheduled", icon: "clock", cls: "border-2 border-accent bg-accent text-accent-ink" },
  published: { label: "Published", icon: "tick", cls: "border-2 border-ok/40 bg-ok-soft text-ok" },
};

type Entry = {
  id: string;
  href: string;
  title: string;
  kind: Kind;
  time?: string;
  platforms: string[];
  campaign?: Campaign;
  groupColor?: string;
  groupName?: string;
  /** Published directly on the platform (not through FL Social Hub): opens a preview. */
  native?: boolean;
  /** Can be dragged to another day to reschedule. */
  drag?: { kind: "plan" | "post"; id: string; at?: string; from: string; title: string };
};

const postKind = (p: Post): Kind =>
  p.status === "published" ? "published" : p.status === "approved" ? "scheduled" : p.status === "pending_approval" ? "review" : "draft";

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
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  /** Calendar link that keeps the current filters. */
  const link = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ view, d: key(anchor), show, platform: fPlatform, campaign: fCampaign, mine, ...p })) if (v) q.set(k, v);
    if (q.get("view") === "month") q.delete("view");
    return `/calendar?${q}`;
  };
  const shift = (days: number, months = 0) => { const x = new Date(anchor); x.setMonth(x.getMonth() + months); x.setDate(x.getDate() + days); return key(x); };
  const weekStart = new Date(anchor); weekStart.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => { const x = new Date(weekStart); x.setDate(weekStart.getDate() + i); return x; });

  const scope = await groupScope(me);
  const [posts, items, campaigns, events] = await Promise.all([listPosts(), listPlanItems(), listCampaigns(), listEvents()]).then(
    ([p, i, c, e]) => [p.filter(scope.inScope), i.filter(scope.inScope), c.filter(scope.inScope), e.filter(scope.inScope)] as const,
  );
  // Events can span several days; index them by every day they cover.
  const eventsByDay = new Map<string, typeof events[number][]>();
  for (const ev of shown.has("events") ? events : []) {
    const start = new Date(ev.date + "T12:00:00");
    const end = new Date((ev.endDate ?? ev.date) + "T12:00:00");
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = key(d);
      eventsByDay.set(k, [...(eventsByDay.get(k) ?? []), ev]);
    }
  }
  const hasAnything = (d: Date) => byDay.has(key(d)) || eventsByDay.has(key(d));
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  // A post started from a plan item inherits the item's campaign colour.
  const itemByPost = new Map(items.filter((i) => i.postId).map((i) => [i.postId!, i]));

  const byDay = new Map<string, Entry[]>();
  const push = (day: string, e: Entry) => byDay.set(day, [...(byDay.get(day) ?? []), e]);
  for (const p of posts) {
    if (!p.scheduledAt) continue;
    if (!shown.has(postKind(p))) continue;
    if (fPlatform && !p.targets.some((t) => t.platform === fPlatform)) continue;
    if (fCampaign && itemByPost.get(p.id)?.campaignId !== fCampaign) continue;
    if (onlyMine && p.createdBy !== me.id) continue;
    const d = new Date(p.scheduledAt);
    push(key(d), {
      id: p.id, href: `/posts/${p.id}`, title: p.title, kind: postKind(p),
      time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      platforms: p.targets.map((t) => t.platform),
      campaign: campaignById.get(itemByPost.get(p.id)?.campaignId ?? ""),
      groupColor: scope.groupOf(p).color, groupName: scope.groupOf(p).name,
      drag: p.status !== "published" && can.editPost(me, p) && (p.status !== "approved" || can.approve(me))
        ? { kind: "post", id: p.id, at: p.scheduledAt, from: key(d), title: p.title } : undefined,
    });
  }
  for (const i of items as PlanItem[]) {
    if (!i.publishDate || i.postId) continue; // once a draft exists, the post represents it
    if (!shown.has("plan")) continue;
    if (fPlatform && !i.platforms.includes(fPlatform as never)) continue;
    if (fCampaign && i.campaignId !== fCampaign) continue;
    if (onlyMine && i.assignee !== me.id && i.createdBy !== me.id) continue;
    push(i.publishDate, {
      id: i.id, href: "/planner", title: i.title, kind: "plan", platforms: i.platforms, campaign: campaignById.get(i.campaignId ?? ""),
      groupColor: scope.groupOf(i).color, groupName: scope.groupOf(i).name,
      drag: can.plan(me) ? { kind: "plan", id: i.id, from: i.publishDate, title: i.title } : undefined,
    });
  }
  // Posts the connected accounts published themselves (including ones posted natively on the platform).
  const [conns, channel] = await Promise.all([listConnections(), listChannelData()]);
  const appUrls = new Set(posts.flatMap((p) => p.targets.map((t) => t.postedUrl).filter(Boolean)));
  const nativeById = new Map<string, ChannelPost & { platform: string; account: string; accountUrl?: string; groupColor?: string; groupName?: string }>();
  if (shown.has("published") && !onlyMine && !fCampaign) {
    for (const doc of channel.posts) {
      const c = conns.find((x) => x.id === doc.conn);
      if (!c || (fPlatform && c.platform !== fPlatform)) continue;
      const gid = c.groups.find((g) => scope.inScope({ groupId: g }));
      if (!gid) continue;
      const g = scope.groups.find((x) => x.id === gid);
      // Photos uploaded together (same caption, within 30 minutes) are one album: show them as one post.
      const merged: ChannelPost[] = [];
      for (const cp of [...doc.posts].sort((a, b) => a.date.localeCompare(b.date))) {
        const prev = merged.at(-1);
        const sameAlbum = prev && c.platform === "facebook" && prev.caption.trim() === cp.caption.trim() && !prev.video && !cp.video
          && Math.abs(Date.parse(cp.date) - Date.parse(prev.date)) < 30 * 60_000;
        if (!sameAlbum) { merged.push({ ...cp }); continue; }
        const pics = [...(prev.images ?? (prev.image ? [prev.image] : [])), ...(cp.images ?? (cp.image ? [cp.image] : []))];
        Object.assign(prev, {
          images: [...new Set(pics)], type: "album",
          likes: prev.likes + cp.likes, comments: prev.comments + cp.comments, shares: prev.shares + cp.shares,
          reach: prev.reach !== undefined || cp.reach !== undefined ? (prev.reach ?? 0) + (cp.reach ?? 0) : undefined,
        });
      }
      for (const cp of merged) {
        if (cp.permalink && appUrls.has(cp.permalink)) continue; // already shown as the FL Social Hub post
        const id = `${c.id}|${cp.id}`;
        nativeById.set(id, { ...cp, platform: c.platform, account: c.name, accountUrl: c.url, groupColor: g?.color, groupName: g?.name });
        const d = new Date(cp.date);
        push(key(d), {
          id, href: link({ post: id }),
          title: (cp.caption.split("\n")[0] || (cp.type ? cp.type[0].toUpperCase() + cp.type.slice(1) : "Post")).slice(0, 80),
          kind: "published", native: true, time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
          platforms: [c.platform], groupColor: g?.color, groupName: g?.name,
        });
      }
    }
  }
  const preview = openPost ? nativeById.get(openPost) : undefined;
  const closeHref = link({ post: undefined });

  for (const list of byDay.values()) list.sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));

  const unscheduled = posts.filter((p) => !p.scheduledAt && p.status !== "published");
  const cells = Array.from({ length: Math.ceil((startOffset + daysInMonth) / 7) * 7 }, (_, i) => {
    const day = i - startOffset + 1;
    return day >= 1 && day <= daysInMonth ? new Date(y, mo - 1, day) : null;
  });
  const todayKey = key(now);
  const monthCampaigns = campaigns.filter((c) => [...byDay.values()].flat().some((e) => e.campaign?.id === c.id));

  const showGroups = scope.active === "all" && scope.groups.length > 1;
  const EventChip = ({ ev }: { ev: typeof events[number] }) => (
    <Link
      href={`/calendar?m=${ym(first)}&event=${ev.id}`}
      scroll={false}
      title={`Event: ${ev.title}${ev.time ? ` at ${ev.time}` : ""}${ev.location ? ` · ${ev.location}` : ""}`}
      className="flex items-center gap-1 truncate rounded-xl px-2 py-1.5 text-xs font-bold transition hover:-translate-y-0.5"
      style={{ background: ev.color, color: readableOn(ev.color) }}
    >
      <Doodle name="party" size={13} tone="none" className="shrink-0" /> <span className="truncate">{ev.title}</span>
    </Link>
  );
  const EntryChip = ({ e }: { e: Entry }) => {
    const k = KINDS[e.kind];
    const tint = e.kind === "plan" && e.campaign ? { borderColor: e.campaign.color, background: `${e.campaign.color}26` } : e.kind === "plan" ? { borderColor: "var(--muted)" } : {};
    return (
      <Link
        href={e.href}
        scroll={e.native ? false : undefined}
        draggable={e.drag ? true : undefined}
        data-drag={e.drag ? JSON.stringify(e.drag) : undefined}
        title={`${e.native ? `Published on ${platformById(e.platforms[0])?.name}` : k.label}${e.campaign ? ` · ${e.campaign.name}` : ""}: ${e.title}`}
        className={`relative block overflow-hidden rounded-xl px-2 py-1.5 text-xs transition hover:-translate-y-0.5 hover:shadow-soft ${e.drag ? "cursor-grab active:cursor-grabbing" : ""} ${k.cls}`}
        style={{ ...tint, ...(e.campaign && e.kind !== "plan" ? { boxShadow: `inset 4px 0 0 ${e.campaign.color}` } : {}) }}
      >
        <div className="truncate font-semibold">
          {showGroups && e.groupColor && <span title={e.groupName} className="mr-1 inline-block h-2 w-2 rounded-full align-middle ring-1 ring-surface" style={{ background: e.groupColor }} />}
          <Doodle name={k.icon} size={13} tone="none" className="-mt-0.5 mr-0.5" /> {e.time && <span className="opacity-80">{e.time}</span>} {e.title}
        </div>
        {e.platforms.length > 0 && (
          <div className="mt-0.5 flex gap-1 opacity-90">{e.platforms.slice(0, 6).map((p) => <PlatformIcon key={p} id={p} size={10} mono={e.kind === "scheduled"} />)}</div>
        )}
      </Link>
    );
  };

  /** "+" on a day: start a plan item, a draft or a scheduled post for that date. */
  const DayAdd = ({ day, always }: { day: string; always?: boolean }) => {
    if (!can.plan(me) && !can.createPost(me)) return null;
    return (
      <details className={`relative ${always ? "" : "md:opacity-0 md:group-hover/day:opacity-100 md:focus-within:opacity-100"}`}>
        <summary aria-label={`Add something on ${day}`} title="Add a plan item, draft or post"
          className="grid h-6 w-6 cursor-pointer list-none place-items-center rounded-full bg-lime text-sm font-bold text-lime-ink transition hover:rotate-90 [&::-webkit-details-marker]:hidden">+</summary>
        <div className="absolute right-0 z-30 mt-1 w-44 rounded-2xl border border-line bg-surface p-1.5 text-xs shadow-soft">
          {can.plan(me) && <Link href={`/planner?new=1&date=${day}`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="compass" size={14} tone="none" /> Plan item</Link>}
          {can.createPost(me) && <Link href={`/posts/new?date=${day}`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="pencil" size={14} tone="none" /> Draft post</Link>}
          {can.createPost(me) && <Link href={`/posts/new?date=${day}&mode=schedule`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="clock" size={14} tone="none" /> Scheduled post</Link>}
        </div>
      </details>
    );
  };

  return (
    <>
      <PageHeader
        title={view === "year" ? String(y) : view === "day" ? anchor.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
          : view === "week" ? `${weekDays[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${weekDays[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
          : first.toLocaleString("en-GB", { month: "long", year: "numeric" })}
        doodle="calendar"
        subtitle="Posts, plan items and events together. Times are in your local time."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Calendar view" className="flex rounded-full border border-line bg-surface p-1">
              {(["day", "week", "month", "year"] as const).map((v) => (
                <Link key={v} href={link({ view: v, post: undefined })} aria-current={view === v ? "page" : undefined}
                  className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${view === v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{v}</Link>
              ))}
            </nav>
            <Link className="btn-ghost" href={link({ d: view === "year" ? shift(0, -12) : view === "month" ? shift(0, -1) : shift(view === "week" ? -7 : -1), post: undefined })}>← Prev</Link>
            <Link className="btn-ghost" href={link({ d: key(now), post: undefined })}>Today</Link>
            <Link className="btn-ghost" href={link({ d: view === "year" ? shift(0, 12) : view === "month" ? shift(0, 1) : shift(view === "week" ? 7 : 1), post: undefined })}>Next →</Link>
          </div>
        }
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
      {monthCampaigns.length > 0 && <div className="-mt-1 mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted">Campaigns this month:</span>
        {monthCampaigns.map((c) => (
          <Link key={c.id} href="/planner" className="pill border border-line bg-surface hover:-translate-y-0.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {c.name}
          </Link>
        ))}
      </div>}

      <DayContextMenu canPlan={can.plan(me)} canPost={can.createPost(me)} />
      <CalendarDnD />
      <p className="-mt-2 mb-3 hidden text-xs text-muted md:block">Tip: drag a plan item, draft or scheduled post to another day to move it. Right-click a day (or use its +) to add something.</p>

      {/* Month grid on wider screens */}
      {view === "month" && (
        <div className="card hidden overflow-hidden md:block animate-rise">
          <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-xs font-semibold text-muted">
            {DAYS.map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((d, i) => (
              <div key={i} data-day={d ? key(d) : undefined} className={`group/day min-h-28 border-r border-b border-line p-1.5 ${d ? "" : "bg-surface-2/50"}`}>
                {d && (
                  <>
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <Link href={link({ view: "day", d: key(d), post: undefined })} className={`text-xs hover:text-accent ${key(d) === todayKey ? "inline-grid h-6 w-6 place-items-center rounded-full bg-lime font-bold text-lime-ink" : "text-muted"}`}>
                        {d.getDate()}
                      </Link>
                      <DayAdd day={key(d)} />
                    </div>
                    <ul className="space-y-1">
                      {(eventsByDay.get(key(d)) ?? []).map((ev) => <li key={"ev" + ev.id}><EventChip ev={ev} /></li>)}
                      {(byDay.get(key(d)) ?? []).map((e) => <li key={e.kind + e.id}><EntryChip e={e} /></li>)}
                    </ul>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Agenda list on phones (month view) */}
      {view === "month" && (
        <ul className="stagger space-y-3 md:hidden">
          {cells.filter((d): d is Date => !!d && hasAnything(d)).map((d) => (
            <li key={key(d)} data-day={key(d)} className="card p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
                <Link href={link({ view: "day", d: key(d), post: undefined })}>{d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })}</Link>
                <DayAdd day={key(d)} always />
              </div>
              <div className="space-y-1.5">
                {(eventsByDay.get(key(d)) ?? []).map((ev) => <EventChip key={"ev" + ev.id} ev={ev} />)}
                {(byDay.get(key(d)) ?? []).map((e) => <EntryChip key={e.kind + e.id} e={e} />)}
              </div>
            </li>
          ))}
          {!cells.some((d) => d && hasAnything(d)) && <li className="card p-6 text-center text-sm text-muted">Nothing planned or scheduled this month.</li>}
        </ul>
      )}

      {view === "week" && (
        <div className="card overflow-hidden animate-rise">
          <div className="grid md:grid-cols-7">
            {weekDays.map((d) => (
              <div key={key(d)} data-day={key(d)} className="group/day min-h-40 border-b border-line p-2 md:min-h-[28rem] md:border-r md:border-b-0">
                <div className="mb-2 flex items-center justify-between gap-1">
                  <Link href={link({ view: "day", d: key(d), post: undefined })} className="text-xs font-semibold hover:text-accent">
                    <span className="text-muted">{d.toLocaleDateString("en-GB", { weekday: "short" })}</span>{" "}
                    <span className={key(d) === todayKey ? "inline-grid h-6 w-6 place-items-center rounded-full bg-lime font-bold text-lime-ink" : ""}>{d.getDate()}</span>
                  </Link>
                  <DayAdd day={key(d)} />
                </div>
                <ul className="space-y-1">
                  {(eventsByDay.get(key(d)) ?? []).map((ev) => <li key={"ev" + ev.id}><EventChip ev={ev} /></li>)}
                  {(byDay.get(key(d)) ?? []).map((e) => <li key={e.kind + e.id}><EntryChip e={e} /></li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {view === "day" && (
        <section data-day={key(anchor)} className="card min-h-64 p-5 animate-rise">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-muted">Add for this day:</span>
            {can.plan(me) && <Link href={`/planner?new=1&date=${key(anchor)}`} className="pill border border-dashed border-muted/50 bg-surface py-1.5 hover:-translate-y-0.5"><Doodle name="compass" size={14} tone="none" /> Plan item</Link>}
            {can.createPost(me) && <Link href={`/posts/new?date=${key(anchor)}`} className="pill border border-line bg-surface-2 py-1.5 hover:-translate-y-0.5"><Doodle name="pencil" size={14} tone="none" /> Draft</Link>}
            {can.createPost(me) && <Link href={`/posts/new?date=${key(anchor)}&mode=schedule`} className="pill bg-accent py-1.5 text-accent-ink hover:-translate-y-0.5"><Doodle name="clock" size={14} tone="none" /> Scheduled post</Link>}
          </div>
          {!hasAnything(anchor) ? (
            <p className="rounded-2xl bg-surface-2 p-6 text-center text-sm text-muted">Nothing on this day yet.</p>
          ) : (
            <ul className="space-y-2">
              {(eventsByDay.get(key(anchor)) ?? []).map((ev) => <li key={"ev" + ev.id}><EventChip ev={ev} /></li>)}
              {(byDay.get(key(anchor)) ?? []).map((e) => <li key={e.kind + e.id} className="text-sm"><EntryChip e={e} /></li>)}
            </ul>
          )}
        </section>
      )}

      {view === "year" && (
        <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, mi) => {
            const mFirst = new Date(y, mi, 1);
            const off = (mFirst.getDay() + 6) % 7;
            const dim = new Date(y, mi + 1, 0).getDate();
            const counts = Array.from({ length: dim }, (_, di) => { const k = key(new Date(y, mi, di + 1)); return (byDay.get(k)?.length ?? 0) + (eventsByDay.get(k)?.length ?? 0); });
            const max = Math.max(1, ...counts);
            const total = counts.reduce((a, b) => a + b, 0);
            return (
              <section key={mi} className="card p-4">
                <Link href={link({ view: "month", d: key(mFirst), post: undefined })} className="mb-2 flex items-baseline justify-between font-bold hover:text-accent">
                  {mFirst.toLocaleDateString("en-GB", { month: "long" })} <span className="text-xs font-normal text-muted">{total} item{total === 1 ? "" : "s"}</span>
                </Link>
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted">
                  {DAYS.map((d) => <span key={d}>{d[0]}</span>)}
                  {Array.from({ length: off }, (_, i) => <span key={"b" + i} />)}
                  {counts.map((n, di) => {
                    const k = key(new Date(y, mi, di + 1));
                    return (
                      <Link key={k} href={link({ view: "day", d: k, post: undefined })} title={`${n} item${n === 1 ? "" : "s"}`}
                        className={`grid aspect-square place-items-center rounded-md text-[10px] transition hover:ring-2 hover:ring-accent ${k === todayKey ? "font-bold ring-2 ring-lime" : ""}`}
                        style={n ? { background: `color-mix(in oklab, var(--accent) ${20 + (n / max) * 70}%, transparent)`, color: n / max > 0.5 ? "var(--accent-ink)" : undefined } : undefined}>
                        {di + 1}
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 animate-pop" role="dialog" aria-modal="true" aria-label="Post preview">
          <Link href={closeHref} scroll={false} aria-label="Close" className="absolute inset-0 cursor-default" />
          <div className="card relative max-h-[90dvh] w-full max-w-md overflow-y-auto p-0">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <PlatformIcon id={preview.platform} size={18} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{preview.account}</div>
                <div className="text-xs text-muted">
                  {new Date(preview.date).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {preview.type ? ` · ${preview.type}${preview.images?.length ? ` (${preview.images.length} photos)` : ""}` : ""}{showGroups && preview.groupName ? ` · ${preview.groupName}` : ""}
                </div>
              </div>
              <Link href={closeHref} scroll={false} aria-label="Close preview" className="grid h-8 w-8 place-items-center rounded-full hover:bg-surface-2"><X className="h-4 w-4" /></Link>
            </div>
            {preview.embed ? (
              <iframe src={preview.embed} title="TikTok video" allow="encrypted-media; fullscreen" className="h-[60dvh] w-full bg-black" />
            ) : preview.video ? (
              <video src={preview.video} poster={preview.image} controls playsInline preload="metadata" className="max-h-[60dvh] w-full bg-black object-contain" />
            ) : (preview.images?.length ?? 0) > 1 ? (
              <div className="flex snap-x snap-mandatory gap-1 overflow-x-auto bg-surface-2" aria-label={`${preview.images!.length} photos`}>
                {preview.images!.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} alt={`Photo ${i + 1} of ${preview.images!.length}`} referrerPolicy="no-referrer" className="max-h-[60dvh] w-[85%] shrink-0 snap-center object-contain" />
                ))}
              </div>
            ) : preview.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.image} alt="" referrerPolicy="no-referrer" className="max-h-[60dvh] w-full bg-surface-2 object-contain" />
            ) : null}
            {preview.caption && <p className="whitespace-pre-wrap px-4 pt-3 text-sm">{preview.caption}{preview.caption.length >= 280 ? "…" : ""}</p>}
            <dl className="grid grid-cols-3 gap-2 p-4 text-center">
              {[
                { l: "Likes", v: preview.likes, i: Heart },
                { l: "Comments", v: preview.comments, i: MessageCircle },
                { l: "Shares", v: preview.shares, i: Repeat2 },
                ...(preview.views !== undefined ? [{ l: "Views", v: preview.views, i: Eye }] : []),
                ...(preview.reach !== undefined ? [{ l: "Reached", v: preview.reach, i: Users }] : []),
              ].map(({ l, v, i: Icon }) => (
                <div key={l} className="rounded-2xl bg-surface-2 p-2">
                  <Icon className="mx-auto h-4 w-4 text-accent" />
                  <dd className="font-display text-lg font-extrabold tabular-nums">{v.toLocaleString("en-GB")}</dd>
                  <dt className="text-[11px] text-muted">{l}</dt>
                </div>
              ))}
            </dl>
            {preview.permalink && (
              <div className="px-4 pb-4">
                <a href={preview.permalink} target="_blank" rel="noreferrer" className="btn-primary w-full justify-center">
                  View post on {platformById(preview.platform)?.name} <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {unscheduled.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-extrabold">Not scheduled yet</h2>
          <ul className="space-y-2">
            {unscheduled.map((p) => (
              <li key={p.id}>
                <Link href={`/posts/${p.id}`} className={`flex items-center justify-between gap-3 rounded-2xl p-3 text-sm transition hover:-translate-y-0.5 ${KINDS[postKind(p)].cls}`}>
                  <span className="truncate font-semibold"><Doodle name={KINDS[postKind(p)].icon} size={15} tone="none" className="mr-1" /> {p.title}</span>
                  <span className="text-xs">{KINDS[postKind(p)].label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
