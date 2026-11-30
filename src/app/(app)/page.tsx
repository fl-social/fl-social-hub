import { displayName } from "@/lib/member-name";
import Link from "next/link";
import { groupScope } from "@/lib/groups";
import { ArrowUpRight, CalendarClock, Inbox, BarChart3, PenLine } from "lucide-react";
import { requireMember } from "@/lib/session";
import { ZazaAvatar } from "@/components/zaza-avatar";
import { Doodle } from "@/components/doodles";
import { readableOn } from "@/components/planner/shared";
import { can } from "@/lib/permissions";
import { listEvents, listMembers, listPosts, recentActivity } from "@/lib/data";
import { PLATFORMS } from "@/lib/platforms";
import { Burst, Empty, Flower, PlatformChip, PlatformIcon, Sparkle, StatusPill, fmtDate } from "@/components/ui";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireMember();
  const { denied } = await searchParams;
  const scope = await groupScope(me);
  const [allPosts, activity, members, allEvents] = await Promise.all([listPosts(), recentActivity(8), listMembers(), listEvents()]);
  const todayKey = new Date().toISOString().slice(0, 10);
  const nextEvent = allEvents.filter((e) => scope.inScope(e) && (e.endDate ?? e.date) >= todayKey)[0];
  const daysTo = nextEvent ? Math.round((Date.parse(nextEvent.date + "T00:00:00Z") - Date.parse(todayKey + "T00:00:00Z")) / 86_400_000) : 0;
  const posts = allPosts.filter(scope.inScope);
  const names = new Map(members.map((m) => [m.id, displayName(m)]));
  const now = new Date().toISOString();
  const first = me.nickname || me.firstName || (me.name && !me.name.includes("@") ? me.name.split(" ")[0] : null);

  const upcoming = posts.filter((p) => p.status !== "published" && p.scheduledAt && p.scheduledAt >= now).slice(0, 5);
  const mine = posts.filter((p) => p.createdBy === me.id && (p.status === "draft" || p.status === "changes_requested"));
  const stats = [
    { label: "Scheduled ahead", value: upcoming.length, href: "/calendar" },
    { label: "Awaiting approval", value: posts.filter((p) => p.status === "pending_approval").length, href: "/approvals" },
    { label: "Published", value: posts.filter((p) => p.status === "published").length, href: "/analytics" },
  ];
  const actions = [
    { href: "/posts/new", title: "Create a post", text: "Write once, tailor per platform, send for approval.", icon: PenLine, cls: "bg-lavender text-lavender-ink", deco: <Burst className="absolute -bottom-4 -left-3 h-20 w-20 text-lime animate-spin-slow" />, show: can.createPost(me) },
    { href: "/inbox", title: "Inbox", text: "Comments and messages from every channel in one place.", icon: Inbox, cls: "bg-lime text-lime-ink", deco: <Flower className="absolute -right-4 -bottom-5 h-20 w-20 text-accent/80 animate-spin-slow" />, show: true },
    { href: "/analytics", title: "Analytics", text: "See what's working and what to post more of.", icon: BarChart3, cls: "bg-accent text-accent-ink", deco: <Flower className="absolute -bottom-6 -left-4 h-24 w-24 text-lavender animate-float" />, show: true },
  ].filter((a) => a.show);

  return (
    <>
      {denied && <p className="mb-4 rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn">You don&apos;t have access to that page.</p>}

      {/* Hero */}
      <section className="mb-8 grid items-stretch gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="animate-rise py-2">
          <h1 className="text-4xl leading-[1.05] font-extrabold sm:text-5xl">
            Welcome{first ? "," : ""} <span className="inline-flex items-center gap-1 align-middle text-accent">
              {[0, 1, 2, 3].map((i) => <span key={i} className="inline-block h-0 w-0 border-y-[9px] border-l-[13px] border-y-transparent border-l-current animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />)}
            </span>
            <br />{first ?? "to FL Social Hub"}
          </h1>
          <p className="mt-4 max-w-lg text-muted sm:text-lg">
            Plan, approve and share First Love&apos;s message across every channel, together. Here&apos;s what&apos;s happening today.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {can.createPost(me) && <Link href="/posts/new" className="btn-primary">Start a post</Link>}
            <Link href="/calendar" className="btn-ghost"><CalendarClock className="h-4 w-4" /> Open calendar</Link>
          </div>
        </div>

        <div className="relative min-h-56 overflow-hidden rounded-[2rem] bg-lavender p-6 text-lavender-ink animate-pop">
          <Flower className="absolute -right-10 -top-10 h-44 w-44 text-surface/60 animate-spin-slow" />
          <Sparkle className="absolute left-6 top-6 h-6 w-6 text-accent animate-twinkle" />
          <div className="relative mx-auto mt-4 grid w-fit grid-cols-3 gap-3">
            {PLATFORMS.map((p, i) => (
              <span
                key={p.id}
                className="grid h-14 w-14 place-items-center rounded-2xl bg-surface text-ink shadow-soft animate-float"
                style={{ animationDelay: `${i * 0.4}s` }}
                title={p.name}
              >
                <PlatformIcon id={p.id} size={26} />
              </span>
            ))}
          </div>
          <p className="relative mt-5 text-center text-sm font-medium">{PLATFORMS.length} channels, one team, one hub.</p>
        </div>
      </section>

      {/* Stats banner */}
      <section className="squiggle relative mb-10 overflow-hidden rounded-[2rem] bg-lime px-6 py-7 text-lime-ink animate-rise">
        <h2 className="mb-5 text-center text-2xl font-extrabold">Your week at a glance</h2>
        <div className="grid grid-cols-3 gap-2 text-center">
          {stats.map((s) => (
            <Link key={s.label} href={s.href} className="group rounded-2xl py-2 transition hover:bg-white/25">
              <Sparkle className="mx-auto mb-1 h-6 w-6 text-accent group-hover:animate-wiggle" />
              <div className="font-display text-3xl font-extrabold tabular-nums sm:text-4xl">{s.value}</div>
              <div className="text-xs font-semibold sm:text-sm">{s.label}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* Up next event + Zaza, side by side */}
      <section className="mb-10 grid items-stretch gap-5 lg:grid-cols-[1fr_20rem]">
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
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold uppercase tracking-wide" style={{ color: nextEvent.color }}>Up next · {daysTo <= 0 ? "Happening now" : daysTo === 1 ? "Tomorrow" : `In ${daysTo} days`}</span>
              <span className="block truncate font-display text-2xl font-extrabold">{nextEvent.title}</span>
              <span className="block truncate text-sm text-muted">
                {new Date(nextEvent.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                {nextEvent.time ? ` · ${nextEvent.time}` : ""}{nextEvent.location ? ` · ${nextEvent.location}` : ""}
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

        {/* Zaza, peeking in from the corner */}
        <div className="relative animate-pop">
          <div className="relative h-full rounded-[2rem] rounded-br-lg bg-lavender p-4 pr-24 text-lavender-ink">
            <Sparkle className="absolute left-3 top-3 h-4 w-4 text-accent animate-twinkle" />
            <h2 className="pl-4 font-display text-xl leading-tight font-extrabold">Ask Zaza</h2>
            <p className="pl-4 text-xs opacity-85">Captions, ideas, plans and catch-ups.</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {[
                ["This week?", "/zaza?q=What%27s%20happening%20this%20week%3F"],
                ["Needs attention?", "/zaza?q=What%20needs%20my%20attention%20today%3F%20Include%20anything%20waiting%20for%20approval%2C%20overdue%20or%20due%20soon."],
                ["Write a caption", "/zaza?q=Write%20a%20caption%20inviting%20people%20to%20this%20Sunday%27s%20service"],
              ].map(([label, href]) => (
                <Link key={href} href={href} className="pill bg-surface py-1 text-[11px] text-ink transition hover:-translate-y-0.5 hover:bg-accent hover:text-accent-ink">{label}</Link>
              ))}
            </div>
            <Link href="/zaza" className="btn-primary mt-3 py-2 text-xs">Open chat →</Link>
          </div>
          <Link href="/zaza" aria-label="Chat with Zaza" title="Chat with Zaza" className="absolute -right-2 -bottom-3 transition hover:-translate-y-1 hover:rotate-6">
            <ZazaAvatar size={104} className="drop-shadow-lg animate-float" />
          </Link>
        </div>
      </section>

      {/* Quick actions */}
      <section className="mb-10">
        <h2 className="mb-4 text-2xl font-extrabold">Jump in</h2>
        <div className="stagger grid gap-4 sm:grid-cols-3">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={`group relative min-h-44 overflow-hidden rounded-3xl p-5 transition duration-300 hover:-translate-y-1.5 hover:rotate-[-1deg] ${a.cls}`}>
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

      <div className="grid gap-6 lg:grid-cols-3">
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
                  <span className="text-muted">{a.action}</span> {a.target && <span>{a.target}</span>}
                  <div className="mt-0.5 text-xs text-muted">{fmtDate(a.at)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
