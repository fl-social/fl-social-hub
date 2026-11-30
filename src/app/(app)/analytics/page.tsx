import { Eye, Heart, Users, TrendingUp } from "lucide-react";
import { groupScope } from "@/lib/groups";
import { requireMember } from "@/lib/session";
import { listMembers, listPosts } from "@/lib/data";
import { PLATFORMS } from "@/lib/platforms";
import { Burst, PageHeader, PlatformIcon, Sparkle } from "@/components/ui";

const DAY = 86_400_000;

function weekStart(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export default async function AnalyticsPage() {
  const me = await requireMember();
  const scope = await groupScope(me);
  const [allPosts, members] = await Promise.all([listPosts(), listMembers()]);
  const posts = allPosts.filter(scope.inScope);
  const names = new Map(members.map((m) => [m.id, m.name && !m.name.includes("@") ? m.name : m.email]));

  const published = posts.filter((p) => p.status === "published").length;
  const delivered = posts.flatMap((p) => p.targets).filter((t) => t.state === "posted").length;
  const approvalHours = posts
    .filter((p) => p.approvedAt)
    .map((p) => (Date.parse(p.approvedAt!) - Date.parse(p.createdAt)) / 3_600_000);
  const avgApproval = approvalHours.length ? approvalHours.reduce((a, b) => a + b, 0) / approvalHours.length : null;

  const byPlatform = PLATFORMS.map((p) => ({
    ...p,
    count: posts.filter((x) => x.targets.some((t) => t.platform === p.id)).length,
  }));
  const maxPlatform = Math.max(1, ...byPlatform.map((p) => p.count));

  const thisWeek = weekStart(new Date());
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = new Date(thisWeek.getTime() - (7 - i) * 7 * DAY);
    const end = start.getTime() + 7 * DAY;
    const count = posts.filter((p) => {
      const t = Date.parse(p.scheduledAt ?? p.createdAt);
      return t >= start.getTime() && t < end;
    }).length;
    return { start, count };
  });
  const maxWeek = Math.max(1, ...weeks.map((w) => w.count));

  const contributors = [...posts.reduce((m, p) => m.set(p.createdBy, (m.get(p.createdBy) ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const tiles = [
    { label: "Posts planned", value: posts.length, cls: "bg-lavender text-lavender-ink" },
    { label: "Fully published", value: published, cls: "bg-lime text-lime-ink" },
    { label: "Channel posts delivered", value: delivered, cls: "bg-accent text-accent-ink" },
    { label: "Avg. time to approve", value: avgApproval === null ? "—" : avgApproval < 1 ? "<1h" : `${Math.round(avgApproval)}h`, cls: "bg-surface text-ink border border-line" },
  ];

  return (
    <>
      <PageHeader title="Analytics" doodle="chart" subtitle="How the team is doing, and (once channels are connected) how First Love's content is performing." />

      <section className="stagger mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className={`relative overflow-hidden rounded-3xl p-5 transition duration-300 hover:-translate-y-1 ${t.cls}`}>
            <Sparkle className="absolute right-4 top-4 h-4 w-4 animate-twinkle opacity-80" />
            <div className="font-display text-4xl font-extrabold tabular-nums">{t.value}</div>
            <div className="mt-1 text-sm font-semibold opacity-90">{t.label}</div>
          </div>
        ))}
      </section>

      <div className="mb-10 grid gap-6 lg:grid-cols-2">
        <section className="card p-6 animate-rise">
          <h2 className="text-xl font-extrabold">Posts by channel</h2>
          <p className="mb-5 text-sm text-muted">How many posts target each platform.</p>
          <ul className="space-y-3">
            {byPlatform.map((p) => (
              <li key={p.id} className="group relative grid grid-cols-[110px_1fr_28px] items-center gap-3">
                <span className="flex items-center gap-2 text-sm font-medium"><PlatformIcon id={p.id} size={16} /> {p.name}</span>
                <span className="h-7 rounded-lg bg-surface-2">
                  <span
                    className="block h-full rounded-lg bg-accent transition-[width] duration-700"
                    style={{ width: `${(p.count / maxPlatform) * 100}%`, minWidth: p.count ? 8 : 0 }}
                  />
                </span>
                <span className="text-right text-sm font-semibold tabular-nums">{p.count}</span>
                <span className="pointer-events-none absolute -top-8 left-[120px] rounded-lg bg-ink px-2 py-1 text-xs text-bg opacity-0 transition group-hover:opacity-100">
                  {p.name}: {p.count} post{p.count === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-6 animate-rise">
          <h2 className="text-xl font-extrabold">Posting rhythm</h2>
          <p className="mb-5 text-sm text-muted">Posts per week, last 8 weeks.</p>
          <div className="flex h-48 items-end gap-2 border-b border-line pb-px">
            {weeks.map((w) => (
              <div key={w.start.toISOString()} className="group relative flex h-full flex-1 flex-col justify-end">
                <span className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs text-bg opacity-0 transition group-hover:opacity-100">
                  Week of {w.start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: {w.count}
                </span>
                <span
                  className="block rounded-t-md bg-accent transition duration-300 group-hover:brightness-110"
                  style={{ height: `${(w.count / maxWeek) * 100}%`, minHeight: w.count ? 6 : 2, opacity: w.count ? 1 : 0.25 }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2 text-[11px] text-muted">
            {weeks.map((w) => (
              <span key={w.start.toISOString()} className="flex-1 text-center">{w.start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section className="card p-6 animate-rise">
          <h2 className="mb-4 text-xl font-extrabold">Top contributors</h2>
          {contributors.length === 0 ? (
            <p className="text-sm text-muted">No posts yet.</p>
          ) : (
            <ol className="space-y-2">
              {contributors.map(([id, n], i) => (
                <li key={id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                  <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-lime text-lime-ink" : "bg-lavender text-lavender-ink"}`}>{i + 1}</span>
                  <span className="flex-1 truncate text-sm font-medium">{names.get(id) ?? id}</span>
                  <span className="text-sm font-semibold tabular-nums">{n} post{n === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="relative overflow-hidden rounded-3xl bg-lavender p-6 text-lavender-ink animate-rise">
          <Burst className="absolute -right-8 -bottom-8 h-36 w-36 text-lime animate-spin-slow" />
          <h2 className="text-xl font-extrabold">Channel performance</h2>
          <p className="mb-4 text-sm opacity-90">Views, reach, likes and follower growth from each platform appear here once its account is connected.</p>
          <div className="relative mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[{ i: Eye, l: "Views" }, { i: Users, l: "Followers" }, { i: Heart, l: "Engagement" }, { i: TrendingUp, l: "Growth" }].map(({ i: Icon, l }) => (
              <div key={l} className="rounded-2xl bg-surface/70 p-3 text-center text-ink">
                <Icon className="mx-auto mb-1 h-5 w-5 text-accent" />
                <div className="font-display text-xl font-extrabold">—</div>
                <div className="text-xs text-muted">{l}</div>
              </div>
            ))}
          </div>
          <div className="relative flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <span key={p.id} className="pill bg-surface text-ink"><PlatformIcon id={p.id} size={13} /> {p.name} · not connected</span>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
