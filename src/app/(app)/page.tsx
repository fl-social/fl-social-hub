import { displayName } from "@/lib/member-name";
import Link from "next/link";
import { groupScope } from "@/lib/groups";
import { ArrowUpRight, CalendarClock, Inbox, BarChart3, PenLine } from "lucide-react";
import { requireMember } from "@/lib/session";
import { Doodle } from "@/components/doodles";
import { readableOn } from "@/components/planner/shared";
import { can } from "@/lib/permissions";
import { listEvents, listMembers, listPostsByStatus, recentActivity } from "@/lib/data";
import { TablesIntro } from "@/components/brand-intro";
import { Burst, Empty, Flower, PlatformChip, Sparkle, StatusPill, fmtDate } from "@/components/ui";
import { channelAnalytics } from "@/lib/analytics";
import { listInbox } from "@/lib/inbox";
import { WeekSummary, platformWeek } from "@/components/week-summary";
import { HighlightCard } from "@/components/highlight-card";
import { buildHighlights } from "@/lib/highlights";
import { clock } from "@/lib/clock";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireMember();
  const { denied } = await searchParams;
  const scope = await groupScope(me);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const weekFrom = iso(new Date(Date.now() - 6 * 86_400_000));
  const [allPosts, activityAll, members, allEvents, week, inboxAll] = await Promise.all([
    listPostsByStatus("approved", "pending_approval", "draft", "changes_requested"),
    // Only this member's profile groups (or the one picked); untagged older entries only under "All groups".
    recentActivity(30, { groups: scope.active === "all" ? scope.groups.map((g) => g.id) : [scope.active], includeUngrouped: scope.active === "all" }),
    listMembers(), listEvents(),
    channelAnalytics(me, { from: weekFrom, to: iso(new Date()) }), listInbox(),
  ]);
  const highlights = await buildHighlights(me, platformWeek(week));
  const groupName = scope.active === "all" ? "All groups" : scope.groups.find((g) => g.id === scope.active)?.name ?? "";
  const weekAgo = Date.now() - 7 * 86_400_000, twoWeeksAgo = Date.now() - 14 * 86_400_000;
  const inboxScoped = inboxAll.filter((m) => scope.inScope(m) && !m.sample);
  const inboxWeek = {
    now: inboxScoped.filter((m) => Date.parse(m.receivedAt) >= weekAgo).length,
    was: inboxScoped.filter((m) => { const t = Date.parse(m.receivedAt); return t >= twoWeeksAgo && t < weekAgo; }).length,
    unread: inboxScoped.filter((m) => !m.read).length,
  };
  const todayKey = new Date().toISOString().slice(0, 10);
  const nextEvent = allEvents.filter((e) => scope.inScope(e) && (e.endDate ?? e.date) >= todayKey)[0];
  const daysTo = nextEvent ? Math.round((Date.parse(nextEvent.date + "T00:00:00Z") - Date.parse(todayKey + "T00:00:00Z")) / 86_400_000) : 0;
  const posts = allPosts.filter(scope.inScope);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  // Keep the feed useful: no meeting-record housekeeping, no test entries; names instead of raw ids.
  const NOISY = /^(started|deleted) a meeting record$/i;
  const isTest = (t?: string) => !!t && /^\s*\[TEST\]/i.test(t);
  const activity = activityAll.filter((a) => !NOISY.test(a.action) && !isTest(a.target) && !isTest(a.action) && !isTest(a.detail)).slice(0, 8);
  const now = new Date().toISOString();
  const first = me.nickname || me.firstName || (me.name && !me.name.includes("@") ? me.name.split(" ")[0] : null);

  const upcoming = posts.filter((p) => p.status !== "published" && p.scheduledAt && p.scheduledAt >= now).slice(0, 5);
  const mine = posts.filter((p) => p.createdBy === me.id && (p.status === "draft" || p.status === "changes_requested"));
  const actions = [
    { href: "/posts/new", title: "Create a post", text: "Write once, tailor per platform, send for approval.", icon: PenLine, cls: "bg-lavender text-lavender-ink", deco: <Burst className="absolute -bottom-4 -left-3 h-20 w-20 text-lime animate-spin-slow" />, show: can.createPost(me) },
    { href: "/inbox", title: "Inbox", text: "Comments and messages from every channel in one place.", icon: Inbox, cls: "bg-lime text-lime-ink", deco: <Flower className="absolute -right-4 -bottom-5 h-20 w-20 text-accent/80 animate-spin-slow" />, show: true },
    { href: "/analytics", title: "Analytics", text: "See what's working and what to post more of.", icon: BarChart3, cls: "bg-accent text-accent-ink", deco: <Flower className="absolute -bottom-6 -left-4 h-24 w-24 text-lavender animate-float" />, show: true },
  ].filter((a) => a.show);

  return (
    <>
      {denied && <p className="mb-4 rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn">You don&apos;t have access to that page.</p>}

      {/* On phones: a short greeting, then Up next and the week's numbers; the illustration waits for bigger screens. */}
      <div className="flex flex-col">
      {/* Hero */}
      <section className="order-1 mb-6 grid items-stretch gap-5 sm:mb-8 lg:grid-cols-[1.3fr_1fr]">
        <div className="animate-rise sm:py-2">
          <h1 className="text-3xl leading-[1.05] font-extrabold sm:text-5xl">
            Welcome{first ? "," : ""} <span className="inline-flex items-center gap-1 align-middle text-accent">
              {[0, 1, 2, 3].map((i) => <span key={i} className="inline-block h-0 w-0 border-y-[9px] border-l-[13px] border-y-transparent border-l-current animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />)}
            </span>
            <br />{first ?? "to Tables"}
          </h1>
          <p className="mt-4 hidden max-w-lg text-muted sm:block sm:text-lg">
            Plan, approve and share First Love&apos;s message across every channel, together. Here&apos;s what&apos;s happening today.
          </p>
          <div className="mt-4 flex flex-wrap gap-3 sm:mt-6">
            {can.createPost(me) && <Link href="/posts/new" className="btn-primary">Start a post</Link>}
            <Link href="/calendar" className="btn-ghost"><CalendarClock className="h-4 w-4" /> Open calendar</Link>
          </div>
        </div>

        <div className="self-center">
          <div className="relative hidden overflow-hidden rounded-[2rem] bg-lavender px-6 py-1 sm:block text-lavender-ink glass animate-pop">
            <Flower className="absolute -right-10 -top-10 h-44 w-44 text-surface/60 animate-spin-slow" />
            <Sparkle className="absolute left-6 top-6 h-6 w-6 text-accent animate-twinkle" />
            <TablesIntro className="relative mx-auto block h-auto w-full max-w-xs" />
          </div>
          <p className="px-2 text-xs italic text-muted sm:mt-3 sm:text-center">
            &ldquo;Write the vision, and make it plain upon tables, that he may run that readeth it.&rdquo; Habakkuk 2:2
          </p>
        </div>
      </section>

      {/* Highlight of the week: changes every day */}
      <div className="order-4 sm:order-2"><HighlightCard items={highlights.items} start={highlights.start} /></div>

      {/* This week across the connected accounts */}
      <div className="order-3"><WeekSummary ch={week} groupName={groupName} inbox={inboxWeek} scheduled={upcoming.length} awaiting={posts.filter((p) => p.status === "pending_approval").length} /></div>

      {/* Up next event */}
      <section className="order-2 mb-8 sm:order-4 sm:mb-10">
        {nextEvent ? (
          <Link
            href={`/calendar?m=${nextEvent.date.slice(0, 7)}&event=${nextEvent.id}`}
            className="group relative flex flex-wrap items-center gap-4 overflow-hidden rounded-[2rem] px-5 py-5 transition hover:-translate-y-0.5 animate-rise"
            style={{ background: `${nextEvent.color}22`, border: `2px solid ${nextEvent.color}` }}
          >
            <Doodle name="party" size={46} tone="none" className="absolute -right-1 -bottom-1 opacity-20" />
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl text-center font-display leading-none font-extrabold transition group-hover:rotate-[-4deg]" style={{ background: nextEvent.color, color: readableOn(nextEvent.color) }}>
              <span>
                <span className="block text-[11px] uppercase">{new Date(nextEvent.date + "T12:00:00").toLocaleDateString("en-GB", { month: "short" })}</span>
                <span className="block text-3xl">{Number(nextEvent.date.slice(8))}</span>
              </span>
            </span>
            <span className="min-w-0 flex-1 basis-[11rem]">
              <span className="block text-xs font-bold uppercase tracking-wide" style={{ color: nextEvent.color }}>Up next · {daysTo <= 0 ? "Happening now" : daysTo === 1 ? "Tomorrow" : `In ${daysTo} days`}</span>
              <span className="block font-display text-2xl leading-tight font-extrabold text-balance sm:truncate">{nextEvent.title}</span>
              <span className="block truncate text-sm text-muted">
                {new Date(nextEvent.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                {nextEvent.time ? ` · ${clock(nextEvent.time)}` : ""}{nextEvent.location ? ` · ${nextEvent.location}` : ""}
              </span>
            </span>
            <span className="pill bg-surface py-1.5 text-ink transition group-hover:bg-accent group-hover:text-accent-ink">
              {nextEvent.campaignId ? "Event & campaign" : "View event"} →
            </span>
          </Link>
        ) : (
          <Link href="/calendar" className="group flex items-center gap-4 rounded-[2rem] border-2 border-dashed border-line px-5 py-5 transition hover:-translate-y-0.5 hover:border-accent animate-rise">
            <Doodle name="party" size={48} tone="lavender" className="group-hover:animate-wiggle" />
            <span>
              <span className="block font-display text-xl font-extrabold">No upcoming events yet</span>
              <span className="text-sm text-muted">Add services, conventions and outreaches on the Calendar so everyone can plan around them.</span>
            </span>
          </Link>
        )}

      </section>

      {/* Quick actions */}
      <section className="order-5 mb-10">
        <h2 className="mb-4 text-2xl font-extrabold">Jump in</h2>
        <div className="stagger grid gap-4 sm:grid-cols-3">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={`group relative min-h-44 overflow-hidden rounded-3xl p-5 transition duration-300 hover:-translate-y-1.5 hover:rotate-[-1deg] glass ${a.cls}`}>
              {a.deco}
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 font-display text-xl font-bold"><a.icon className="h-5 w-5" /> {a.title}</div>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-current transition group-hover:rotate-45">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
              </div>
              <p className="relative mt-2 max-w-[16rem] text-sm opacity-90">{a.text}</p>
            </Link>
          ))}
        </div>
      </section>

      <div className="order-6 grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 text-xl font-extrabold">Coming up</h2>
          {upcoming.length === 0 ? (
            <Empty title="Nothing scheduled yet" doodle="calendar">Create a post and give it a publish time to see it here.</Empty>
          ) : (
            <ul className="stagger space-y-3">
              {upcoming.map((p) => (
                <li key={p.id}>
                  <Link href={`/posts/${p.id}`} className="card card-hover flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{p.title}</div>
                      <div className="text-xs text-muted">{fmtDate(p.scheduledAt)}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={p.status} />
                      {p.targets.map((t) => <PlatformChip key={t.platform} id={t.platform} done={t.state === "posted"} />)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {mine.length > 0 && (
            <>
              <h2 className="mt-8 mb-3 text-xl font-extrabold">Your drafts</h2>
              <ul className="stagger space-y-2">
                {mine.map((p) => (
                  <li key={p.id}>
                    <Link href={`/posts/${p.id}`} className="card card-hover flex items-center justify-between gap-3 p-4">
                      <span className="truncate font-medium">{p.title}</span>
                      <StatusPill status={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-xl font-extrabold">Team activity</h2>
          {activity.length === 0 ? (
            <Empty doodle="wave">Activity from the team will show up here.</Empty>
          ) : (
            <ul className="card stagger divide-y divide-line overflow-hidden text-sm">
              {activity.map((a) => (
                <li key={a.id} className="p-3.5">
                  <span className="font-semibold">{names.get(a.actor) ?? a.actor}</span>{" "}
                  <span className="text-muted">{a.action}</span> {a.target && <span>{names.get(a.target) ?? a.target}</span>}
                  <div className="mt-0.5 text-xs text-muted">{fmtDate(a.at)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      </div>
    </>
  );
}
