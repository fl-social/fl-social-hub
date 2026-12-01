import Link from "next/link";
import { ArrowUpRight, Eye, Heart, Inbox, Send, UserPlus } from "lucide-react";
import { pctChange, type ChannelAnalytics } from "@/lib/analytics";
import { platformById } from "@/lib/platforms";
import { PlatformIcon, Sparkle } from "./ui";

const fmt = (n: number) => (n >= 10_000 ? `${Math.round(n / 100) / 10}k` : n.toLocaleString("en-GB"));

function Trend({ now, was }: { now?: number; was?: number }) {
  if (now === undefined || was === undefined) return null;
  const d = pctChange(now, was);
  if (d === 0) return <span className="text-[11px] opacity-70">same as last week</span>;
  return <span className={`text-[11px] font-semibold ${now > was ? "text-ok" : "text-danger"}`}>{d === null ? "new" : `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}%`} <span className="font-normal opacity-70">vs last week</span></span>;
}

/** Home: what happened on the connected accounts in the last 7 days, for the profile group(s) in view. */
export function WeekSummary({ ch, groupName, inbox, scheduled, awaiting }: {
  ch: ChannelAnalytics;
  groupName: string;
  inbox: { now: number; was: number; unread: number };
  scheduled: number;
  awaiting: number;
}) {
  const total = (k: "views" | "engagement" | "followerGrowth") => ch.totals.find((t) => t.key === k);
  const tiles = [
    { label: "Posts published", icon: Send, now: ch.posted.now, was: ch.posted.was, href: "/calendar" },
    { label: "Views", icon: Eye, now: total("views")?.now, was: total("views")?.was, href: "/analytics?range=7d" },
    { label: "Likes, comments & shares", icon: Heart, now: total("engagement")?.now, was: total("engagement")?.was, href: "/analytics?range=7d" },
    { label: "New followers", icon: UserPlus, now: total("followerGrowth")?.now, was: undefined, href: "/analytics?range=7d" },
    { label: "New messages", icon: Inbox, now: inbox.now, was: inbox.was, href: "/inbox", note: inbox.unread ? `${inbox.unread} unread` : undefined },
  ];
  // Per platform: sum the accounts on that platform.
  const platforms = [...new Set(ch.accounts.map((a) => a.platform))].map((id) => {
    const accs = ch.accounts.filter((a) => a.platform === id);
    const sum = (f: (a: (typeof accs)[number]) => number | undefined) => (accs.some((a) => f(a) !== undefined) ? accs.reduce((s, a) => s + (f(a) ?? 0), 0) : undefined);
    return {
      id, posts: sum((a) => a.now.posts) ?? 0, views: sum((a) => a.now.views), engagement: sum((a) => a.now.engagement),
      wasEngagement: accs.every((a) => a.was?.engagement !== undefined) ? sum((a) => a.was?.engagement) : undefined,
    };
  }).sort((a, b) => (b.engagement ?? 0) - (a.engagement ?? 0));
  const best = ch.topPosts[0];

  return (
    <section className="relative mb-10 overflow-hidden rounded-[2rem] bg-lime px-5 py-6 text-lime-ink animate-rise sm:px-7">
      <Sparkle className="absolute right-6 top-6 h-6 w-6 animate-twinkle text-accent" />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-2xl font-extrabold">This week across your channels</h2>
          <p className="text-sm opacity-80">Last 7 days{groupName !== "All groups" ? ` · ${groupName}` : " · all profile groups"}, compared with the 7 days before.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <Link href="/calendar" className="pill bg-surface/70 py-1 text-ink hover:bg-surface">{scheduled} scheduled ahead</Link>
          {awaiting > 0 && <Link href="/approvals" className="pill bg-surface/70 py-1 text-ink hover:bg-surface">{awaiting} awaiting approval</Link>}
        </div>
      </div>

      {ch.connected === 0 ? (
        <p className="rounded-2xl bg-surface/70 p-4 text-sm text-ink">
          No accounts are connected for {groupName === "All groups" ? "these groups" : groupName} yet. Connect them in <Link href="/groups" className="font-semibold text-accent underline">Profile groups</Link> to see the week&apos;s numbers here.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((t) => (
              <Link key={t.label} href={t.href} className="group rounded-2xl bg-surface/70 p-4 text-ink transition hover:-translate-y-0.5 hover:bg-surface">
                <t.icon className="mb-1 h-5 w-5 text-accent group-hover:animate-wiggle" />
                <div className="font-display text-3xl font-extrabold tabular-nums">{t.now === undefined ? "—" : `${t.label === "New followers" && t.now > 0 ? "+" : ""}${fmt(t.now)}`}</div>
                <div className="text-xs font-semibold">{t.label}</div>
                <div className="mt-0.5">{t.note ? <span className="text-[11px] font-semibold text-accent">{t.note}</span> : <Trend now={t.now} was={t.was} />}</div>
              </Link>
            ))}
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
            <ul className="space-y-1.5 rounded-2xl bg-surface/70 p-3 text-ink">
              {platforms.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm">
                  <PlatformIcon id={p.id} size={18} />
                  <span className="w-24 font-semibold">{platformById(p.id)?.name}</span>
                  <span className="flex-1 text-xs text-muted">{p.posts} post{p.posts === 1 ? "" : "s"}{p.views !== undefined ? ` · ${fmt(p.views)} views` : ""}</span>
                  <span className="text-right text-sm font-bold tabular-nums">{p.engagement === undefined ? "—" : fmt(p.engagement)} <Heart className="inline h-3.5 w-3.5 text-accent" /></span>
                  <span className="w-20 text-right"><Trend now={p.engagement} was={p.wasEngagement} /></span>
                </li>
              ))}
            </ul>

            {best ? (
              <a href={best.permalink ?? "/analytics"} target={best.permalink ? "_blank" : undefined} rel="noreferrer"
                className="group flex gap-3 rounded-2xl bg-surface/70 p-3 text-ink transition hover:bg-surface">
                {best.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={best.image} alt="" referrerPolicy="no-referrer" className="h-24 w-20 shrink-0 rounded-xl bg-surface-2 object-cover" />
                ) : <span className="grid h-24 w-20 shrink-0 place-items-center rounded-xl bg-surface-2"><PlatformIcon id={best.platform} size={24} /></span>}
                <span className="min-w-0 flex-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Best post this week</span>
                  <span className="mt-0.5 line-clamp-2 block text-sm font-semibold">{best.caption || "(no caption)"}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-muted"><PlatformIcon id={best.platform} size={12} /> {best.account} · {new Date(best.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className="mt-1 block text-sm font-bold"><Heart className="mr-1 inline h-3.5 w-3.5 text-accent" />{fmt(best.score)}{best.views ? <span className="font-normal text-muted"> · {fmt(best.views)} views</span> : null}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-0 transition group-hover:opacity-100" />
              </a>
            ) : (
              <div className="rounded-2xl bg-surface/70 p-4 text-sm text-muted">Nothing posted on the connected accounts in the last 7 days.</div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
