import { Eye, Heart, Users, TrendingUp } from "lucide-react";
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
  const [a, ch, scope] = await Promise.all([analyticsFor(me, q), channelAnalytics(me, q), groupScope(me)]);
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
  const maxPlatform = Math.max(1, ...a.byPlatform.map((p) => p.count));
  const buckets = a.series.buckets;
  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 10));
  const statusTotal = a.byStatus.reduce((s, x) => s + x.count, 0);
  const STATUS_COLORS: Record<string, string> = {
    draft: "var(--muted)",
    pending_approval: "var(--warn)",
    changes_requested: "var(--danger)",
    approved: "var(--accent)",
    published: "var(--ok)",
  };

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

      <section className="stagger mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className={`relative overflow-hidden rounded-3xl p-5 transition duration-300 hover:-translate-y-1 ${t.cls}`}>
            <Sparkle className="absolute right-4 top-4 h-4 w-4 animate-twinkle opacity-80" />
            <div className="font-display text-4xl font-extrabold tabular-nums">{t.value}</div>
            <div className="mt-1 text-sm font-semibold opacity-90">{t.label}</div>
            {"was" in t && <Change value={t.change} was={t.was} label={c?.label} />}
          </div>
        ))}
      </section>

      {c && (
        <section className="card mb-8 p-6 animate-rise">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold">Side by side</h2>
              <p className="text-sm text-muted">This period against {c.mode === "prev" ? "the one just before it" : c.mode === "year" ? "the same dates last year" : "the range you picked"}.</p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent" /> {range.label}</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-lime ring-1 ring-lime-ink/20" /> {c.label}</span>
            </div>
          </div>
          <ul className="grid gap-x-10 gap-y-4 md:grid-cols-2">
            {cmpRows.map((row) => (
              <li key={row.label} className="grid grid-cols-[130px_1fr_52px] items-center gap-3">
                <span className="flex items-center gap-2 text-sm font-medium">{"platform" in row && row.platform && <PlatformIcon id={row.platform} size={15} />}{row.label}</span>
                <span className="space-y-[2px]">
                  <span className="group relative block h-3.5 rounded-r-[4px] bg-accent" style={{ width: `${(row.now / cmpMax) * 100}%`, minWidth: row.now ? 6 : 2, opacity: row.now ? 1 : 0.25 }} title={`${range.label}: ${row.now}`} />
                  <span className="block h-3.5 rounded-r-[4px] bg-lime" style={{ width: `${(row.was / cmpMax) * 100}%`, minWidth: row.was ? 6 : 2, opacity: row.was ? 1 : 0.35 }} title={`${c.label}: ${row.was}`} />
                </span>
                <span className="text-right text-xs leading-tight">
                  <span className="block font-bold tabular-nums">{row.now} <span className="font-normal text-muted">/ {row.was}</span></span>
                  {"lowerIsBetter" in row ? <span className={row.now <= row.was ? "text-ok" : "text-danger"}>{row.now === row.was ? "=" : row.now < row.was ? "fewer" : "more"}</span> : <Delta now={row.now} was={row.was} />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-6 animate-rise">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-extrabold">Posting rhythm</h2>
              <p className="text-sm text-muted">Posts per {a.series.unit}. The darker part is what got published.</p>
            </div>
            <div className="flex gap-3 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent" /> Published</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent/35" /> Other posts</span>
            </div>
          </div>
          <div className="flex h-52 items-end gap-[2px] border-b border-line pb-px">
            {buckets.map((b) => (
              <div key={b.start.toISOString()} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
                <span className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs text-bg opacity-0 transition group-hover:opacity-100">
                  {a.series.unit === "week" ? "Week of " : ""}{b.label}: {b.count} post{b.count === 1 ? "" : "s"}, {b.published} published
                </span>
                <span className="flex flex-col justify-end overflow-hidden rounded-t-[4px] transition group-hover:brightness-110"
                  style={{ height: `${(b.count / maxBucket) * 100}%`, minHeight: b.count ? 6 : 2 }}>
                  {b.count === 0 ? <span className="block h-full bg-line" /> : (
                    <>
                      <span className="block bg-accent/35" style={{ flexGrow: b.count - b.published }} />
                      {b.published > 0 && <span className="block border-t-2 border-surface bg-accent" style={{ flexGrow: b.published }} />}
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-[2px] text-[11px] text-muted">
            {buckets.map((b, i) => <span key={b.start.toISOString()} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{i % labelEvery === 0 ? b.label : ""}</span>)}
          </div>
        </section>

        <section className="card p-6 animate-rise">
          <h2 className="text-xl font-extrabold">Posts by channel</h2>
          <p className="mb-5 text-sm text-muted">How many posts in this period target each platform.</p>
          <ul className="space-y-3">
            {a.byPlatform.map((p) => (
              <li key={p.id} className="group relative grid grid-cols-[110px_1fr_28px] items-center gap-3">
                <span className="flex items-center gap-2 text-sm font-medium"><PlatformIcon id={p.id} size={16} /> {p.name}</span>
                <span className="h-7 rounded-lg bg-surface-2">
                  <span className="block h-full rounded-lg bg-accent transition-[width] duration-700" style={{ width: `${(p.count / maxPlatform) * 100}%`, minWidth: p.count ? 8 : 0 }} />
                </span>
                <span className="text-right text-sm font-semibold tabular-nums">{p.count}</span>
                <span className="pointer-events-none absolute -top-8 left-[120px] z-10 rounded-lg bg-ink px-2 py-1 text-xs text-bg opacity-0 transition group-hover:opacity-100">
                  {p.name}: {p.count} post{p.count === 1 ? "" : "s"}, {p.delivered} delivered
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mb-8 grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <section className="card p-6 animate-rise">
            <h2 className="text-xl font-extrabold">Where posts are</h2>
            <p className="mb-4 text-sm text-muted">Status of this period&apos;s posts.</p>
            {statusTotal === 0 ? <p className="text-sm text-muted">No posts in this period.</p> : (
              <>
                <div className="flex h-5 gap-[2px] overflow-hidden rounded-full">
                  {a.byStatus.filter((s) => s.count).map((s) => (
                    <span key={s.id} title={`${s.label}: ${s.count}`} style={{ flexGrow: s.count, background: STATUS_COLORS[s.id] }} />
                  ))}
                </div>
                <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
                  {a.byStatus.map((s) => (
                    <li key={s.id} className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLORS[s.id] }} />
                      <span className="flex-1 text-muted">{s.label}</span>
                      <span className="font-semibold tabular-nums">{s.count}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="card p-6 animate-rise">
            <h2 className="mb-4 text-xl font-extrabold">Top contributors</h2>
            {a.contributors.length === 0 ? <p className="text-sm text-muted">No posts in this period.</p> : (
              <ol className="space-y-2">
                {a.contributors.slice(0, 5).map((c, i) => (
                  <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                    <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-lime text-lime-ink" : "bg-lavender text-lavender-ink"}`}>{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}{c.team && <span className="text-muted"> · {c.team}</span>}</span>
                    <span className="text-sm font-semibold tabular-nums">{c.count} post{c.count === 1 ? "" : "s"}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <section className="card flex flex-col overflow-hidden animate-rise">
          <div className="flex items-center gap-3 border-b border-line bg-lavender/60 px-5 py-4">
            <ZazaAvatar size={44} />
            <div>
              <h2 className="text-lg font-extrabold leading-tight">Ask Zaza about these numbers</h2>
              <p className="text-xs text-muted">She sees exactly what&apos;s on this page: {range.label}{c ? ` vs ${c.label}` : ""}{platformName ? `, ${platformName}` : ""}{a.groupName !== "All groups" ? `, ${a.groupName}` : ""}.</p>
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
              "What changed compared with the other period, and why?",
              "Which channel needs more attention?",
              "What should we change next month?",
            ]}
          />
        </section>
      </div>

      <section className="card relative overflow-hidden p-6 animate-rise">
        <Burst className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 text-lavender animate-spin-slow" />
        <div className="relative flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold">Channel performance</h2>
            <p className="text-sm text-muted">
              Straight from the connected accounts{c ? `, ${range.label} vs ${c.label}` : `, ${range.label}`}. Updated every few hours.
            </p>
          </div>
          {ch.syncing > 0 && <span className="pill bg-warn-soft text-warn">First sync running for {ch.syncing} account{ch.syncing === 1 ? "" : "s"}; numbers appear in a few minutes</span>}
        </div>

        {ch.connected === 0 ? (
          <p className="relative mt-4 rounded-2xl bg-surface-2 p-4 text-sm text-muted">
            No connected accounts {range.platform ? `on ${platformName} ` : ""}in this view yet. Connect them in <a href="/groups" className="font-semibold text-accent hover:underline">Profile groups</a>.
          </p>
        ) : (
          <>
            <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {ch.totals.map((t) => {
                const meta = { followers: { l: "Followers", i: Users }, followerGrowth: { l: "New followers", i: TrendingUp }, reach: { l: "Accounts reached", i: Eye }, views: { l: "Post views", i: Eye }, engagement: { l: "Engagement", i: Heart } }[t.key];
                const Icon = meta.i;
                return (
                  <div key={t.key} className="rounded-2xl bg-surface-2 p-4">
                    <Icon className="mb-1 h-5 w-5 text-accent" />
                    <div className="font-display text-2xl font-extrabold tabular-nums">{t.now === undefined ? "—" : fmtN(t.now, t.key === "followerGrowth")}</div>
                    <div className="text-xs text-muted">{meta.l}</div>
                    {c && t.key !== "followers" && t.now !== undefined && t.was === undefined && <div className="mt-1 text-[11px] text-muted">No earlier data yet</div>}
                    {t.was !== undefined && t.now !== undefined && t.key !== "followers" && (
                      <div className="mt-1 text-[11px] font-semibold"><Delta now={t.now} was={t.was} /> <span className="font-normal text-muted">was {fmtN(t.was, t.key === "followerGrowth")}</span></div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="relative mt-5 overflow-x-auto">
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
          </>
        )}
      </section>
    </>
  );
}
