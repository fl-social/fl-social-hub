import { Heart } from "lucide-react";
import { requireMember } from "@/lib/session";
import { groupScope } from "@/lib/groups";
import Link from "next/link";
import { analyticsFor, channelAnalytics, pctChange, rangeParams } from "@/lib/analytics";
import { geminiConfigured } from "@/lib/gemini";
import { PLATFORMS, platformById } from "@/lib/platforms";
import { Burst, PageHeader, PlatformIcon, Sparkle } from "@/components/ui";
import { AnalyticsFilters } from "@/components/analytics-filters";
import { ZazaChat } from "@/components/zaza-chat";
import { ZazaAvatar } from "@/components/zaza-avatar";
import { assistantName } from "@/lib/assistant";

function Change({ value, was, label }: { value?: number | null; was?: number | string; label?: string }) {
  if (was === undefined) return null;
  const head = value === undefined ? "" : value === null ? "New · " : value === 0 ? "No change · " : `${value > 0 ? "▲" : "▼"} ${Math.abs(value)}% · `;
  return (
    <span className="block text-xs font-semibold opacity-90" title={label ? `Compared with ${label}` : undefined}>
      {head}<span className="font-normal opacity-80">was {was}</span>
    </span>
  );
}

function Delta({ now, was }: { now: number; was: number }) {
  const d = pctChange(now, was);
  if (d === 0) return <span className="text-muted">=</span>;
  return <span className={now > was ? "text-ok" : "text-danger"}>{d === null ? "new" : `${d > 0 ? "+" : ""}${d}%`}</span>;
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string; platform?: string; cmp?: string; cfrom?: string; cto?: string; group?: string }>;
}) {
  const me = await requireMember();
  const q = await searchParams;
  const [a, ch, scope, aiName] = await Promise.all([analyticsFor(me, q), channelAnalytics(me, q), groupScope(me), assistantName()]);
  const showGroups = scope.active === "all" && scope.groups.length > 1;
  const groupHref = (id?: string) => {
    const p = new URLSearchParams(rangeParams(a.range));
    if (id) p.set("group", id); else p.delete("group");
    return `/analytics?${p}`;
  };
  const fmtN = (n: number, signed = false) => `${signed && n > 0 ? "+" : ""}${n >= 10000 ? `${Math.round(n / 100) / 10}k` : n.toLocaleString("en-GB")}`;
  const { totals, range } = a;
  const platformName = range.platform ? platformById(range.platform)?.name : undefined;
  const c = a.compare;
  const fmtH = (h: number | null) => (h === null ? "—" : h < 1 ? "<1h" : `${Math.round(h)}h`);

  const tiles = [
    { label: "Posts in period", value: totals.posts, change: totals.postsChange, was: c?.totals.posts, cls: "bg-lavender text-lavender-ink" },
    { label: "Fully published", value: totals.published, change: totals.publishedChange, was: c?.totals.published, cls: "bg-lime text-lime-ink" },
    { label: "Channel posts delivered", value: totals.delivered, change: totals.deliveredChange, was: c?.totals.delivered, cls: "bg-accent text-accent-ink" },
    { label: "Avg. time to approve", value: fmtH(totals.avgApprovalHours), change: undefined as number | null | undefined, was: c ? fmtH(c.totals.avgApprovalHours) : undefined, cls: "bg-surface text-ink border border-line" },
  ];
  const cmpRows = c
    ? [
        { label: "Posts", now: totals.posts, was: c.totals.posts },
        { label: "Fully published", now: totals.published, was: c.totals.published },
        { label: "Channel posts delivered", now: totals.delivered, was: c.totals.delivered },
        { label: "Failed channel posts", now: totals.failed, was: c.totals.failed, lowerIsBetter: true },
        ...a.byPlatform.filter((p) => p.count || p.compareCount).map((p) => ({ label: p.name, now: p.count, was: p.compareCount ?? 0, platform: p.id })),
      ]
    : [];
  const cmpMax = Math.max(1, ...cmpRows.map((x) => Math.max(x.now, x.was)));
  const statusTotal = a.byStatus.reduce((s, x) => s + x.count, 0);
  const STATUS_COLORS: Record<string, string> = {
    draft: "var(--muted)",
    pending_approval: "var(--warn)",
    changes_requested: "var(--danger)",
    approved: "var(--accent)",
    published: "var(--ok)",
  };

  // Real channel numbers lead the page; FL Social Hub's own workflow follows further down.
  const chTile = (key: "followers" | "reach" | "views" | "engagement") => ch.totals.find((t) => t.key === key)!;
  const growth = ch.totals.find((t) => t.key === "followerGrowth");
  const headline = [
    { label: "Followers", t: chTile("followers"), cls: "bg-lavender text-lavender-ink", sub: growth?.now ? `${fmtN(growth.now, true)} this period` : undefined },
    { label: "Accounts reached", t: chTile("reach"), cls: "bg-lime text-lime-ink" },
    { label: "Post views", t: chTile("views"), cls: "bg-accent text-accent-ink" },
    { label: "Engagement", t: chTile("engagement"), cls: "bg-surface text-ink border border-line", sub: "likes, comments & shares" },
    { label: "Posts published", t: { now: ch.posted.now, was: ch.posted.was }, cls: "bg-surface text-ink border border-line" },
  ];
  const rb = ch.rhythm.buckets;
  const maxR = Math.max(1, ...rb.map((b) => b.total));
  const rEvery = Math.max(1, Math.ceil(rb.length / 10));
  const maxPosted = Math.max(1, ...ch.postedBy.map((p) => p.now));
  const appActive = totals.posts > 0 || (c?.totals.posts ?? 0) > 0;

  return (
    <>
      <PageHeader
        title="Analytics"
        doodle="chart"
        subtitle={`${range.label}${c ? ` vs ${c.label}` : ""}${platformName ? ` · ${platformName}` : ""}${a.groupName !== "All groups" ? ` · ${a.groupName}` : ""}`}
      />

      {showGroups && (
        <nav aria-label="Profile group" className="mb-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted">Profile group</span>
          <Link href={groupHref()} aria-current={!a.range.group ? "page" : undefined}
            className={`pill border py-1.5 transition ${!a.range.group ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface hover:-translate-y-0.5"}`}>All groups</Link>
          {scope.groups.map((g) => (
            <Link key={g.id} href={groupHref(g.id)} aria-current={a.range.group === g.id ? "page" : undefined}
              className={`pill border py-1.5 transition ${a.range.group === g.id ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface hover:-translate-y-0.5"}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} /> {g.name}
            </Link>
          ))}
        </nav>
      )}

      <AnalyticsFilters
        platforms={PLATFORMS.map((p) => ({ id: p.id, name: p.name }))}
        preset={range.preset}
        fromIso={range.fromIso}
        toIso={range.toIso}
        platform={range.platform}
        compareMode={range.compareMode}
        cFromIso={range.compare?.fromIso}
        cToIso={range.compare?.toIso}
        query={new URLSearchParams(rangeParams(range)).toString()}
      />

      {ch.connected === 0 ? (
        <section className="card mb-8 p-6 animate-rise">
          <h2 className="text-xl font-extrabold">No connected accounts in this view</h2>
          <p className="mt-1 text-sm text-muted">
            Followers, reach, views and engagement come straight from the accounts. Connect them in <a href="/groups" className="font-semibold text-accent hover:underline">Profile groups</a>
            {range.platform ? `, or pick a platform other than ${platformName}` : ""}.
          </p>
        </section>
      ) : (
        <>
          {ch.syncing > 0 && <p className="mb-4 rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn">First sync running for {ch.syncing} account{ch.syncing === 1 ? "" : "s"}; numbers appear in a few minutes.</p>}
          <section className="stagger mb-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
            {headline.map((h) => (
              <div key={h.label} className={`glass relative overflow-hidden rounded-3xl p-5 transition duration-300 hover:-translate-y-1 ${h.cls}`}>
                <Sparkle className="absolute right-4 top-4 h-4 w-4 animate-twinkle opacity-80" />
                <div className="font-display text-4xl font-extrabold tabular-nums">{h.t.now === undefined ? "—" : fmtN(h.t.now)}</div>
                <div className="mt-1 text-sm font-semibold opacity-90">{h.label}</div>
                {h.sub && <div className="text-xs opacity-80">{h.sub}</div>}
                {c && h.label !== "Followers" && h.t.now !== undefined && (h.t.was === undefined
                  ? <span className="block text-xs opacity-70">No earlier data yet</span>
                  : <Change value={pctChange(h.t.now, h.t.was)} was={fmtN(h.t.was)} label={c.label} />)}
              </div>
            ))}
          </section>

          <div className="mb-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <section className="card p-6 animate-rise">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-extrabold">Posting rhythm</h2>
                  <p className="text-sm text-muted">Posts published per {ch.rhythm.unit} on the connected accounts.</p>
                </div>
                <div className="flex gap-3 text-xs text-muted">
                  {ch.postedBy.map((p) => <span key={p.id} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: platformById(p.id)?.color }} /> {platformById(p.id)?.name}</span>)}
                </div>
              </div>
              <div className="flex h-52 items-end gap-[2px] border-b border-line pb-px">
                {rb.map((b) => (
                  <div key={b.start} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
                    <span className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs text-bg opacity-0 transition group-hover:opacity-100">
                      {ch.rhythm.unit === "week" ? "Week of " : ""}{b.label}: {b.total} post{b.total === 1 ? "" : "s"}{Object.entries(b.byPlatform).map(([id, n]) => ` · ${platformById(id)?.name} ${n}`).join("")}
                    </span>
                    <span className="flex flex-col-reverse justify-start overflow-hidden rounded-t-[4px] transition group-hover:brightness-110" style={{ height: `${(b.total / maxR) * 100}%`, minHeight: b.total ? 6 : 2 }}>
                      {b.total === 0 ? <span className="block h-full bg-line" /> : ch.postedBy.filter((p) => b.byPlatform[p.id]).map((p, i) => (
                        <span key={p.id} className={`block ${i ? "border-b-2 border-surface" : ""}`} style={{ flexGrow: b.byPlatform[p.id], background: platformById(p.id)?.color }} />
                      ))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-[2px] text-[11px] text-muted">
                {rb.map((b, i) => <span key={b.start} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{i % rEvery === 0 ? b.label : ""}</span>)}
              </div>
            </section>

            <section className="card p-6 animate-rise">
              <h2 className="text-xl font-extrabold">Posts by channel</h2>
              <p className="mb-5 text-sm text-muted">Posts published on each platform in this period.</p>
              <ul className="space-y-3">
                {ch.postedBy.map((p) => (
                  <li key={p.id} className="grid grid-cols-[110px_1fr_auto] items-center gap-3">
                    <span className="flex items-center gap-2 text-sm font-medium"><PlatformIcon id={p.id} size={16} /> {platformById(p.id)?.name}</span>
                    <span className="h-7 rounded-lg bg-surface-2">
                      <span className="block h-full rounded-lg bg-accent transition-[width] duration-700" style={{ width: `${(p.now / maxPosted) * 100}%`, minWidth: p.now ? 8 : 0 }} />
                    </span>
                    <span className="text-right text-sm font-semibold tabular-nums">{p.now}{p.was !== undefined && <span className="ml-1 text-xs font-normal"><Delta now={p.now} was={p.was} /></span>}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-muted">Other platforms appear here once their accounts are connected.</p>
            </section>
          </div>

          <section className="card relative mb-8 overflow-hidden p-6 animate-rise">
            <Burst className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 text-lavender animate-spin-slow" />
            <h2 className="relative text-xl font-extrabold">By account</h2>
            <p className="relative text-sm text-muted">Straight from each connected account. Updated every few hours.</p>
            <div className="relative mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 pr-3 font-semibold">Account</th>
                    <th className="py-2 pr-3 text-right font-semibold">Followers</th>
                    <th className="py-2 pr-3 text-right font-semibold">Reached</th>
                    <th className="py-2 pr-3 text-right font-semibold">Views</th>
                    <th className="py-2 pr-3 text-right font-semibold">Engagement</th>
                    <th className="py-2 text-right font-semibold">Posts</th>
                  </tr>
                </thead>
                <tbody>
                  {ch.accounts.map((x) => (
                    <tr key={x.id} className="border-t border-line">
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-2 font-medium"><PlatformIcon id={x.platform} size={15} />{x.url ? <a href={x.url} target="_blank" rel="noreferrer" className="hover:text-accent">{x.name}</a> : x.name}</span>
                        {x.statsError ? <span className="text-xs text-danger">{x.statsError}</span> : !x.statsAt && <span className="text-xs text-warn">Syncing…</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{x.now.followers === undefined ? "—" : fmtN(x.now.followers)}{x.now.followerGrowth ? <span className="ml-1 text-xs text-ok">{fmtN(x.now.followerGrowth, true)}</span> : null}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{x.now.reach === undefined ? "—" : fmtN(x.now.reach)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{x.now.views === undefined ? "—" : fmtN(x.now.views)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{x.now.engagement === undefined ? "—" : fmtN(x.now.engagement)}{x.was?.engagement !== undefined && x.now.engagement !== undefined && <span className="ml-1 text-xs"><Delta now={x.now.engagement} was={x.was.engagement} /></span>}</td>
                      <td className="py-2.5 text-right tabular-nums">{x.now.posts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {ch.topPosts.length > 0 && (
              <div className="relative mt-5">
                <h3 className="mb-2 text-sm font-bold">Top posts in this period</h3>
                <ol className="space-y-2">
                  {ch.topPosts.map((p, i) => (
                    <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3 text-sm">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">{i + 1}</span>
                      <PlatformIcon id={p.platform} size={15} />
                      <span className="min-w-0 flex-1 truncate">{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" className="hover:text-accent">{p.caption || "(no caption)"}</a> : p.caption || "(no caption)"}</span>
                      <span className="shrink-0 text-xs text-muted">{p.account} · {new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                      <span className="shrink-0 font-semibold tabular-nums" title="Likes + comments + shares"><Heart className="mr-1 inline h-3.5 w-3.5 text-accent" />{fmtN(p.score)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        </>
      )}

      <div className="mb-8 grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="card p-6 animate-rise">
          <h2 className="text-xl font-extrabold">Made in FL Social Hub</h2>
          <p className="text-sm text-muted">Posts the team planned, approved and published through this app.</p>
          {!appActive ? (
            <p className="mt-4 rounded-2xl bg-surface-2 p-4 text-sm text-muted">No posts made in FL Social Hub in this period yet. Once the team posts from here, approval times, statuses and contributors show up here.</p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {tiles.map((t) => (
                  <div key={t.label} className="rounded-2xl bg-surface-2 p-4">
                    <div className="font-display text-2xl font-extrabold tabular-nums">{t.value}</div>
                    <div className="text-xs text-muted">{t.label}</div>
                    {"was" in t && <Change value={t.change} was={t.was} label={c?.label} />}
                  </div>
                ))}
              </div>
              {statusTotal > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-bold">Where posts are</h3>
                  <div className="flex h-5 gap-[2px] overflow-hidden rounded-full">
                    {a.byStatus.filter((s) => s.count).map((s) => <span key={s.id} title={`${s.label}: ${s.count}`} style={{ flexGrow: s.count, background: STATUS_COLORS[s.id] }} />)}
                  </div>
                  <ul className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    {a.byStatus.map((s) => (
                      <li key={s.id} className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLORS[s.id] }} />
                        <span className="flex-1 text-muted">{s.label}</span>
                        <span className="font-semibold tabular-nums">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {c && cmpRows.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-bold">Side by side <span className="font-normal text-muted">({range.label} vs {c.label})</span></h3>
                  <ul className="grid gap-x-10 gap-y-3 md:grid-cols-2">
                    {cmpRows.map((row) => (
                      <li key={row.label} className="grid grid-cols-[130px_1fr_52px] items-center gap-3">
                        <span className="flex items-center gap-2 text-sm font-medium">{"platform" in row && row.platform && <PlatformIcon id={row.platform} size={15} />}{row.label}</span>
                        <span className="space-y-[2px]">
                          <span className="block h-3 rounded-r-[4px] bg-accent" style={{ width: `${(row.now / cmpMax) * 100}%`, minWidth: row.now ? 6 : 2, opacity: row.now ? 1 : 0.25 }} />
                          <span className="block h-3 rounded-r-[4px] bg-lime" style={{ width: `${(row.was / cmpMax) * 100}%`, minWidth: row.was ? 6 : 2, opacity: row.was ? 1 : 0.35 }} />
                        </span>
                        <span className="text-right text-xs font-bold tabular-nums">{row.now} <span className="font-normal text-muted">/ {row.was}</span></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {a.contributors.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-bold">Top contributors</h3>
                  <ol className="space-y-2">
                    {a.contributors.slice(0, 5).map((p, i) => (
                      <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                        <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-lime text-lime-ink" : "bg-lavender text-lavender-ink"}`}>{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}{p.team && <span className="text-muted"> · {p.team}</span>}</span>
                        <span className="text-sm font-semibold tabular-nums">{p.count} post{p.count === 1 ? "" : "s"}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </>
          )}
        </section>

        <section className="card flex flex-col overflow-hidden animate-rise">
          <div className="flex items-center gap-3 border-b border-line bg-lavender/60 px-5 py-4">
            <ZazaAvatar size={44} />
            <div>
              <h2 className="text-lg font-extrabold leading-tight">Ask {aiName} about these numbers</h2>
              <p className="text-xs text-muted">It sees exactly what&apos;s on this page: {range.label}{c ? ` vs ${c.label}` : ""}{platformName ? `, ${platformName}` : ""}{a.groupName !== "All groups" ? `, ${a.groupName}` : ""}.</p>
            </div>
          </div>
          <ZazaChat
            compact
            enabled={geminiConfigured()}
            heightClass="h-[19rem]"
            storageKey="zaza-analytics"
            context={{ kind: "analytics", ...rangeParams(range) }}
            intro="Ask me what's working, what changed, or what to try next."
            suggestions={[
              "Summarise this period in 3 points",
              "Which post did best, and why?",
              "Which account needs more attention?",
              "What should we change next month?",
            ]}
          />
        </section>
      </div>
    </>
  );
}
