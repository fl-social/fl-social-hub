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
};

const postKind = (p: Post): Kind =>
  p.status === "published" ? "published" : p.status === "approved" ? "scheduled" : p.status === "pending_approval" ? "review" : "draft";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; show?: string; platform?: string; campaign?: string; mine?: string; post?: string }>;
}) {
  const me = await requireMember();
  const { m, show, platform: fPlatform, campaign: fCampaign, mine, post: openPost } = await searchParams;
  // Filter views (see CalendarFilters): which kinds are visible, plus platform / campaign / "only mine".
  const shown = new Set(show === undefined ? CAL_KINDS.map((k) => k.id) : show === "none" ? [] : show.split(","));
  const onlyMine = mine === "1";
  const now = new Date();
  const [y, mo] = m && /^\d{4}-\d{2}$/.test(m) ? m.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1];
  const first = new Date(y, mo - 1, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(y, mo, 0).getDate();
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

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
      for (const cp of doc.posts) {
        if (cp.permalink && appUrls.has(cp.permalink)) continue; // already shown as the FL Social Hub post
        const id = `${c.id}|${cp.id}`;
        nativeById.set(id, { ...cp, platform: c.platform, account: c.name, accountUrl: c.url, groupColor: g?.color, groupName: g?.name });
        const d = new Date(cp.date);
        push(key(d), {
          id, href: `?${new URLSearchParams({ ...(m ? { m } : { m: ym(first) }), ...(show ? { show } : {}), ...(fPlatform ? { platform: fPlatform } : {}), post: id })}`,
          title: (cp.caption.split("\n")[0] || (cp.type ? cp.type[0].toUpperCase() + cp.type.slice(1) : "Post")).slice(0, 80),
          kind: "published", native: true, time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
          platforms: [c.platform], groupColor: g?.color, groupName: g?.name,
        });
      }
    }
  }
  const preview = openPost ? nativeById.get(openPost) : undefined;
  const closeHref = `?${new URLSearchParams({ m: m ?? ym(first), ...(show ? { show } : {}), ...(fPlatform ? { platform: fPlatform } : {}) })}`;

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
        title={`${e.native ? `Published on ${platformById(e.platforms[0])?.name}` : k.label}${e.campaign ? ` · ${e.campaign.name}` : ""}: ${e.title}`}
        className={`relative block overflow-hidden rounded-xl px-2 py-1.5 text-xs transition hover:-translate-y-0.5 hover:shadow-soft ${k.cls}`}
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

  return (
    <>
      <PageHeader
        title={first.toLocaleString("en-GB", { month: "long", year: "numeric" })}
        doodle="calendar"
        subtitle="Posts and plan items together. Times are in your local time."
        action={
          <div className="flex gap-2">
            <Link className="btn-ghost" href={`/calendar?m=${ym(new Date(y, mo - 2, 1))}`}>← Prev</Link>
            <Link className="btn-ghost" href="/calendar">Today</Link>
            <Link className="btn-ghost" href={`/calendar?m=${ym(new Date(y, mo, 1))}`}>Next →</Link>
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

      {/* Month grid on wider screens */}
      <div className="card hidden overflow-hidden md:block animate-rise">
        <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-xs font-semibold text-muted">
          {DAYS.map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => (
            <div key={i} className={`min-h-28 border-r border-b border-line p-1.5 ${d ? "" : "bg-surface-2/50"}`}>
              {d && (
                <>
                  <div className={`mb-1 text-xs ${key(d) === todayKey ? "inline-grid h-6 w-6 place-items-center rounded-full bg-lime font-bold text-lime-ink" : "text-muted"}`}>
                    {d.getDate()}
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

      {/* Agenda list on phones */}
      <ul className="stagger space-y-3 md:hidden">
        {cells.filter((d): d is Date => !!d && hasAnything(d)).map((d) => (
          <li key={key(d)} className="card p-3">
            <div className="mb-2 text-xs font-semibold text-muted">{d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })}</div>
            <div className="space-y-1.5">
              {(eventsByDay.get(key(d)) ?? []).map((ev) => <EventChip key={"ev" + ev.id} ev={ev} />)}
              {(byDay.get(key(d)) ?? []).map((e) => <EntryChip key={e.kind + e.id} e={e} />)}
            </div>
          </li>
        ))}
        {!cells.some((d) => d && hasAnything(d)) && <li className="card p-6 text-center text-sm text-muted">Nothing planned or scheduled this month.</li>}
      </ul>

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
                  {preview.type ? ` · ${preview.type}` : ""}{showGroups && preview.groupName ? ` · ${preview.groupName}` : ""}
                </div>
              </div>
              <Link href={closeHref} scroll={false} aria-label="Close preview" className="grid h-8 w-8 place-items-center rounded-full hover:bg-surface-2"><X className="h-4 w-4" /></Link>
            </div>
            {preview.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.image} alt="" referrerPolicy="no-referrer" className="max-h-96 w-full bg-surface-2 object-contain" />
            )}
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
