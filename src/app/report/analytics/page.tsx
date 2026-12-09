import type { Metadata } from "next";
import { requireMember } from "@/lib/session";
import { analyticsFor, pctChange, rangeParams } from "@/lib/analytics";
import { geminiConfigured } from "@/lib/gemini";
import { platformById } from "@/lib/platforms";
import { displayName } from "@/lib/member-name";
import { Burst, PlatformIcon, Sparkle } from "@/components/ui";
import { Doodle } from "@/components/doodles";
import { ZazaAvatar } from "@/components/zaza-avatar";
import { Editable, ReportToolbar, ZazaInsights } from "@/components/report-parts";
import { assistantName } from "@/lib/assistant";

export const metadata: Metadata = { title: "Analytics report · FL Social Hub" };

const STATUS_COLORS: Record<string, string> = {
  draft: "#9b95b3",
  pending_approval: "#e0a030",
  changes_requested: "#c2334b",
  approved: "#6c63ff",
  published: "#1f7a4d",
};

function SlideFooter({ n, label }: { n: number; label: string }) {
  return (
    <div className="absolute inset-x-14 bottom-7 flex items-center justify-between text-[11px] text-muted">
      <span className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-mark-bold.png" alt="" className="h-4 w-4" /> FL Social Hub · {label}
      </span>
      <span className="tabular-nums">{n}</span>
    </div>
  );
}

function SlideTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-8">
      <div className="text-xs font-bold uppercase tracking-[0.2em] text-accent">{kicker}</div>
      <h2 className="font-display text-4xl font-extrabold tracking-tight">{title}</h2>
    </div>
  );
}

export default async function AnalyticsReport({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string; platform?: string; cmp?: string; cfrom?: string; cto?: string; group?: string }>;
}) {
  const me = await requireMember();
  const q = await searchParams;
  const [a, aiName] = await Promise.all([analyticsFor(me, q), assistantName()]);
  const { range, totals } = a;
  const platformName = range.platform ? platformById(range.platform)?.name : "All platforms";
  const c = a.compare;
  const key = `${range.fromIso}_${range.toIso}_${range.platform || "all"}_${c?.fromIso ?? "none"}_${a.groupName}`;
  const back = `/analytics?${new URLSearchParams(rangeParams(range))}`;
  const pct = (v: number | null, was?: number) => (!c || was === undefined ? "" : v === null ? `New (was 0)` : v === 0 ? `Same as ${c.label}` : `${v > 0 ? "▲" : "▼"} ${Math.abs(v)}% vs ${c.label} (${was})`);

  // Trend chart geometry (SVG, 1000 x 300 units).
  const buckets = a.series.buckets;
  const W = 1000, H = 400, padL = 36, padB = 28;
  const maxB = Math.max(1, ...buckets.map((b) => b.count));
  const step = (W - padL) / Math.max(1, buckets.length);
  const barW = Math.max(3, Math.min(48, step - 4));
  const y = (v: number) => H - padB - (v / maxB) * (H - padB - 10);
  const ticks = [0, Math.ceil(maxB / 2), maxB].filter((v, i, arr) => arr.indexOf(v) === i);
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 12));
  const busiest = buckets.reduce((m, b) => (b.count > m.count ? b : m), buckets[0] ?? { count: 0, label: "", published: 0, start: new Date() });

  // Status donut.
  const statusTotal = a.byStatus.reduce((s, x) => s + x.count, 0);
  let acc = 0;
  const R = 70, C = 2 * Math.PI * R;
  const arcs = a.byStatus.filter((s) => s.count).map((s) => {
    const len = (s.count / statusTotal) * C;
    const arc = { ...s, dash: `${Math.max(0, len - 3)} ${C}`, offset: -acc };
    acc += len;
    return arc;
  });
  const maxPlatform = Math.max(1, ...a.byPlatform.map((p) => p.count));
  const topPlatform = [...a.byPlatform].sort((x, z) => z.count - x.count)[0];

  const ROWS = 13;
  const tablePages = Array.from({ length: Math.ceil(a.rows.length / ROWS) }, (_, i) => a.rows.slice(i * ROWS, (i + 1) * ROWS));
  let n = 0;

  return (
    <div className="report-light min-h-dvh pb-10">
      <ReportToolbar backHref={back} />
      <div className="overflow-x-auto px-4">
        {/* 1. Cover */}
        <section className="slide bg-lavender p-14 text-lavender-ink">
          <Burst className="absolute -right-24 -top-24 h-[28rem] w-[28rem] text-lime opacity-90" />
          <Sparkle className="absolute right-72 bottom-40 h-10 w-10 text-accent" />
          <Doodle name="chart" size={120} tone="none" className="absolute right-24 bottom-24 rotate-6" />
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark-bold.png" alt="" className="h-12 w-12 rounded-2xl bg-lime p-1.5" />
            <span className="font-display text-xl font-extrabold">FL Social Hub</span>
          </div>
          <div className="mt-28 max-w-[60%]">
            <div className="text-sm font-bold uppercase tracking-[0.25em] text-accent">Social media report</div>
            <Editable id={`${key}:title`} initial="How our content did" className="font-display text-7xl leading-[0.95] font-extrabold tracking-tight" />
            <div className="mt-6 inline-flex flex-wrap gap-2 text-sm font-semibold">
              <span className="pill bg-surface text-ink">{range.label}</span>
              {c && <span className="pill bg-surface/60 text-ink">vs {c.label}</span>}
              <span className="pill bg-surface text-ink">{range.platform && <PlatformIcon id={range.platform} size={13} />} {platformName}</span>
              <span className="pill bg-surface text-ink">{a.groupName}</span>
            </div>
          </div>
          <div className="absolute bottom-14 left-14 text-sm opacity-80">
            Prepared by {displayName(me)} · {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          </div>
        </section>

        {/* 2. Headline numbers */}
        <section className="slide bg-surface p-14">
          <SlideTitle kicker="At a glance" title="The headline numbers" />
          <div className="grid grid-cols-4 gap-5">
            {[
              { v: totals.posts, l: "Posts in period", s: pct(totals.postsChange, c?.totals.posts), c: "bg-lavender text-lavender-ink" },
              { v: totals.published, l: "Fully published", s: pct(totals.publishedChange, c?.totals.published), c: "bg-lime text-lime-ink" },
              { v: totals.delivered, l: "Channel posts delivered", s: totals.failed ? `${totals.failed} failed` : "None failed", c: "bg-accent text-accent-ink" },
              { v: totals.avgApprovalHours === null ? "—" : totals.avgApprovalHours < 1 ? "<1h" : `${Math.round(totals.avgApprovalHours)}h`, l: "Average time to approve", s: "From draft to approved", c: "bg-surface-2 text-ink" },
            ].map((t) => (
              <div key={t.l} className={`relative overflow-hidden rounded-[28px] p-7 ${t.c}`}>
                <Sparkle className="absolute right-5 top-5 h-5 w-5 opacity-70" />
                <div className="font-display text-6xl font-extrabold tabular-nums">{t.v}</div>
                <div className="mt-2 text-base font-bold">{t.l}</div>
                <div className="mt-1 text-xs font-semibold opacity-80">{t.s}</div>
              </div>
            ))}
          </div>
          <div className="mt-10 flex items-start gap-4 rounded-[28px] border-2 border-dashed border-line p-6">
            <Doodle name="bulb" size={44} tone="lime" />
            <div className="flex-1">
              <div className="mb-1 text-xs font-bold uppercase tracking-widest text-muted">Our take <span className="no-print ml-1 rounded bg-lime px-1 normal-case tracking-normal text-lime-ink">editable</span></div>
              <Editable
                id={`${key}:take`}
                multiline
                className="text-lg leading-snug"
                initial={totals.posts === 0
                  ? "No posts were planned in this period."
                  : `We worked on ${totals.posts} post${totals.posts === 1 ? "" : "s"} and fully published ${totals.published}. ${topPlatform?.count ? `${topPlatform.name} was our busiest channel.` : ""}`}
              />
            </div>
          </div>
          <SlideFooter n={++n + 1} label={range.label} />
        </section>

        {/* 2b. Comparison */}
        {c && (() => {
          const rows = [
            { label: "Posts", now: totals.posts, was: c.totals.posts },
            { label: "Fully published", now: totals.published, was: c.totals.published },
            { label: "Channel posts delivered", now: totals.delivered, was: c.totals.delivered },
            ...a.byPlatform.filter((p) => p.count || p.compareCount).map((p) => ({ label: p.name, now: p.count, was: p.compareCount ?? 0, platform: p.id })),
          ].slice(0, 10);
          const max = Math.max(1, ...rows.map((r) => Math.max(r.now, r.was)));
          return (
            <section className="slide bg-surface p-14">
              <SlideTitle kicker="Then and now" title="How this period compares" />
              <div className="mb-6 flex gap-6 text-sm font-semibold">
                <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded bg-accent" /> {range.label}</span>
                <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded bg-lime" /> {c.label}</span>
              </div>
              <ul className="space-y-3.5">
                {rows.map((r) => {
                  const d = pctChange(r.now, r.was);
                  return (
                    <li key={r.label} className="grid grid-cols-[190px_1fr_120px] items-center gap-4">
                      <span className="flex items-center gap-2 font-semibold">{"platform" in r && r.platform && <PlatformIcon id={r.platform} size={16} />}{r.label}</span>
                      <span className="space-y-[2px]">
                        <span className="block h-4 rounded-r-[4px]" style={{ width: `${(r.now / max) * 100}%`, minWidth: 3, background: "#6c63ff", opacity: r.now ? 1 : 0.25 }} />
                        <span className="block h-4 rounded-r-[4px]" style={{ width: `${(r.was / max) * 100}%`, minWidth: 3, background: "#ddf24c", opacity: r.was ? 1 : 0.4 }} />
                      </span>
                      <span className="text-right">
                        <span className="block text-lg font-extrabold tabular-nums">{r.now} <span className="text-sm font-semibold text-muted">vs {r.was}</span></span>
                        <span className={`text-xs font-bold ${d === 0 ? "text-muted" : r.now > r.was ? "text-ok" : "text-danger"}`}>{d === null ? "new" : d === 0 ? "no change" : `${d > 0 ? "+" : ""}${d}%`}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <SlideFooter n={++n + 1} label={range.label} />
            </section>
          );
        })()}

        {/* 3. Rhythm */}
        <section className="slide bg-surface p-14">
          <SlideTitle kicker="Consistency" title={`Posting rhythm, per ${a.series.unit}`} />
          <svg viewBox={`0 0 ${W} ${H}`} className="h-[400px] w-full" role="img" aria-label={`Posts per ${a.series.unit}`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray={t ? "4 6" : undefined} />
                <text x={padL - 10} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{t}</text>
              </g>
            ))}
            {buckets.map((b, i) => {
              const x = padL + i * step + (step - barW) / 2;
              return (
                <g key={i}>
                  {b.count > 0 && <rect x={x} y={y(b.count)} width={barW} height={y(0) - y(b.count)} rx={4} fill="#6c63ff" opacity={0.35} />}
                  {b.published > 0 && <rect x={x} y={y(b.published)} width={barW} height={y(0) - y(b.published)} rx={4} fill="#6c63ff" />}
                  {i % labelEvery === 0 && <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--muted)">{b.label}</text>}
                </g>
              );
            })}
          </svg>
          <div className="mt-4 flex items-center gap-6 text-sm">
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-accent" /> Published</span>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-accent/35" /> All posts</span>
            {busiest?.count > 0 && (
              <span className="ml-auto rounded-full bg-lime px-4 py-1.5 font-semibold text-lime-ink">
                Busiest {a.series.unit}: {a.series.unit === "week" ? "w/c " : ""}{busiest.label} · {busiest.count} posts
              </span>
            )}
          </div>
          <SlideFooter n={++n + 1} label={range.label} />
        </section>

        {/* 4. Channels + status */}
        <section className="slide bg-surface p-14">
          <SlideTitle kicker="Where it went" title="Channels and progress" />
          <div className="grid grid-cols-[1.3fr_1fr] gap-10">
            <div>
              <h3 className="mb-4 text-lg font-extrabold">Posts per channel</h3>
              <ul className="space-y-4">
                {a.byPlatform.map((p) => (
                  <li key={p.id} className="grid grid-cols-[130px_1fr_40px] items-center gap-3">
                    <span className="flex items-center gap-2 font-semibold"><PlatformIcon id={p.id} size={18} /> {p.name}</span>
                    <span className="h-8 rounded-xl bg-surface-2">
                      <span className="block h-full rounded-xl" style={{ width: `${(p.count / maxPlatform) * 100}%`, minWidth: p.count ? 10 : 0, background: "#6c63ff" }} />
                    </span>
                    <span className="text-right text-lg font-bold tabular-nums">{p.count}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[28px] bg-surface-2 p-6">
              <h3 className="mb-4 text-lg font-extrabold">Status of posts</h3>
              <div className="flex items-center gap-6">
                <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0 -rotate-90" role="img" aria-label="Post status breakdown">
                  <circle cx="90" cy="90" r={R} fill="none" stroke="var(--line)" strokeWidth="26" />
                  {arcs.map((s) => <circle key={s.id} cx="90" cy="90" r={R} fill="none" stroke={STATUS_COLORS[s.id]} strokeWidth="26" strokeDasharray={s.dash} strokeDashoffset={s.offset} />)}
                  <text x="90" y="90" transform="rotate(90 90 90)" textAnchor="middle" dominantBaseline="central" fontSize="34" fontWeight="800" fill="var(--ink)">{statusTotal}</text>
                </svg>
                <ul className="space-y-2 text-sm">
                  {a.byStatus.map((s) => (
                    <li key={s.id} className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ background: STATUS_COLORS[s.id] }} />
                      <span className="w-36 text-muted">{s.label}</span>
                      <span className="font-bold tabular-nums">{s.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <p className="mt-8 text-xs text-muted">Views, reach, likes and follower numbers will join this report once the platform accounts are connected.</p>
          <SlideFooter n={++n + 1} label={range.label} />
        </section>

        {/* 5. Assistant insights */}
        <section className="slide bg-surface p-14">
          <div className="flex items-start gap-5">
            <ZazaAvatar size={84} animated={false} />
            <SlideTitle kicker={`Insights by ${aiName}`} title="What the numbers are telling us" />
          </div>
          <ZazaInsights
            name={aiName}
            enabled={geminiConfigured()}
            storageKey={`report:${key}:insights`}
            context={{ kind: "analytics", ...rangeParams(range) }}
          />
          <SlideFooter n={++n + 1} label={range.label} />
        </section>

        {/* 6. Team + notes */}
        <section className="slide bg-surface p-14">
          <SlideTitle kicker="The people" title="Team and notes" />
          <div className="grid grid-cols-2 gap-10">
            <div>
              <h3 className="mb-4 text-lg font-extrabold">Top contributors</h3>
              {a.contributors.length === 0 ? <p className="text-muted">No posts in this period.</p> : (
                <ol className="space-y-2.5">
                  {a.contributors.slice(0, 6).map((c, i) => (
                    <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                      <span className={`grid h-9 w-9 place-items-center rounded-full font-bold ${i === 0 ? "bg-lime text-lime-ink" : "bg-lavender text-lavender-ink"}`}>{i + 1}</span>
                      <span className="flex-1 font-semibold">{c.name}{c.team && <span className="font-normal text-muted"> · {c.team}</span>}</span>
                      <span className="font-bold tabular-nums">{c.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="rounded-[28px] bg-lime/60 p-6 text-lime-ink">
              <div className="mb-3 flex items-center gap-2">
                <Doodle name="memo" size={32} tone="none" />
                <h3 className="text-lg font-extrabold">Notes</h3>
                <span className="no-print ml-auto rounded bg-surface px-1.5 text-xs font-semibold">editable</span>
              </div>
              <Editable
                id={`${key}:notes`}
                multiline
                className="min-h-[14rem] text-[15px] leading-relaxed"
                initial={"• What went well:\n\n• What we'll try next:\n\n• Shout-outs:"}
              />
            </div>
          </div>
          <SlideFooter n={++n + 1} label={range.label} />
        </section>

        {/* 7+. Appendix */}
        {tablePages.map((rows, pi) => (
          <section key={pi} className="slide bg-surface p-14">
            <SlideTitle kicker={`Appendix${tablePages.length > 1 ? ` · ${pi + 1} of ${tablePages.length}` : ""}`} title="Every post in this period" />
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-ink text-xs uppercase tracking-wider text-muted">
                  <th className="py-2 pr-4">Date</th><th className="py-2 pr-4">Title</th><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Platforms</th><th className="py-2">By</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-line">
                    <td className="py-2 pr-4 whitespace-nowrap tabular-nums">{new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td className="max-w-[22rem] truncate py-2 pr-4 font-semibold">{r.title}</td>
                    <td className="py-2 pr-4">{r.status}</td>
                    <td className="max-w-[16rem] truncate py-2 pr-4 text-muted">{r.platforms}</td>
                    <td className="py-2 whitespace-nowrap">{r.author}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <SlideFooter n={++n + 1} label={range.label} />
          </section>
        ))}
      </div>
    </div>
  );
}
