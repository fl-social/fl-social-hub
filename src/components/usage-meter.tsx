type Usage = { reads?: number; writes?: number; deletes?: number };
type Kind = "reads" | "writes" | "deletes";
const KINDS: Kind[] = ["reads", "writes", "deletes"];

/** Google Firestore free plan (per day). */
const DAILY = { reads: 50_000, writes: 20_000, deletes: 20_000 };
/** Turso free plan (per month). Deletes count as writes there. */
const MONTHLY = { reads: 500_000_000, writes: 10_000_000, deletes: 10_000_000 };

const fmt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("en-GB", { maximumFractionDigits: 1 })}M`
  : n >= 10_000 ? `${(n / 1_000).toLocaleString("en-GB", { maximumFractionDigits: 1 })}k`
  : Math.round(n).toLocaleString("en-GB");
const tone = (pct: number) => (pct >= 85 ? "bg-danger" : pct >= 60 ? "bg-warn" : "bg-accent");
const statusFor = (pct: number, what: string) =>
  pct >= 100 ? { t: `Over ${what}`, c: "bg-danger-soft text-danger" }
  : pct >= 85 ? { t: `Close to ${what}`, c: "bg-danger-soft text-danger" }
  : pct >= 60 ? { t: "Busy", c: "bg-warn-soft text-warn" }
  : { t: "Plenty left", c: "bg-ok-soft text-ok" };

function Bar({ label, used, limit, note }: { label: string; used: number; limit: number; note?: string }) {
  const pct = (used / limit) * 100;
  return (
    <li>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium capitalize">{label}</span>
        <span className="tabular-nums text-muted"><span className="font-semibold text-ink">{fmt(used)}</span> of {fmt(limit)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label={`${label}: ${fmt(used)} of ${fmt(limit)}`}>
        <div className={`h-full rounded-full transition-[width] duration-700 ${tone(pct)}`} style={{ width: `${Math.min(100, Math.max(used ? 1 : 0, pct))}%` }} />
      </div>
      {note && <p className="mt-0.5 text-[11px] text-muted">{note}</p>}
    </li>
  );
}

/** One tracker (today, last 7 days or this month) against its share of the allowance. */
function Tracker({ title, sub, what, usage, limits, compare }: { title: string; sub: string; what: string; usage: Usage; limits: Record<Kind, number>; compare?: { label: string; usage: Usage } }) {
  const worst = Math.max(...KINDS.map((k) => ((usage[k] ?? 0) / limits[k]) * 100));
  const s = statusFor(worst, what);
  return (
    <div className="rounded-2xl bg-surface-2/60 p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-muted">{sub}</p>
        </div>
        <span className={`pill shrink-0 py-0.5 text-xs ${s.c}`}>{s.t}</span>
      </div>
      <ul className="space-y-3">
        {KINDS.map((k) => (
          <Bar key={k} label={k} used={usage[k] ?? 0} limit={limits[k]} note={compare ? `${compare.label} ${fmt(compare.usage[k] ?? 0)}` : undefined} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Settings (owner only): how much of the free database allowance FL Social Hub has used.
 * On Turso the monthly allowance is split into a daily and a 7-day share, so a heavy day stands out
 * long before the month runs out. On Firestore it's the plain daily allowance.
 */
export function UsageMeter({ today, yesterday, turso }: { today: Usage; yesterday: Usage; turso?: { week: Usage; month: Usage } }) {
  const now = new Date();
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const monthName = now.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const share = (days: number) => Object.fromEntries(KINDS.map((k) => [k, Math.floor((MONTHLY[k] / daysInMonth) * days)])) as Record<Kind, number>;

  return (
    <section id="usage" className="card mb-6 scroll-mt-6 p-5">
      <h2 className="font-semibold">Database use</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        {turso
          ? `FL Social Hub runs on Turso's free plan, which gives a monthly allowance that resets on the 1st. To make it easy to read, the allowance is split evenly across the ${daysInMonth} days of ${monthName}: the daily and weekly figures are that share, an estimate of a fair pace rather than a hard limit.`
          : "FL Social Hub runs on Google's free database allowance. If a limit is reached the app pauses until it resets at about 08:00 Ghana time."}
      </p>

      {turso ? (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <Tracker title="Today" what="today's share" sub="Daily share of the monthly allowance" usage={today} limits={share(1)} compare={{ label: "Yesterday", usage: yesterday }} />
          <Tracker title="Last 7 days" what="the 7-day share" sub="7 days' share of the monthly allowance" usage={turso.week} limits={share(7)} />
          <Tracker title={`This month (${monthName})`} what="the monthly limit" sub="The real free-plan allowance" usage={turso.month} limits={MONTHLY} />
        </div>
      ) : (
        <div className="mt-4">
          <Tracker title="Today" what="the daily limit" sub="Google's free daily allowance" usage={today} limits={DAILY} compare={{ label: "Yesterday", usage: yesterday }} />
        </div>
      )}

      <p className="mt-3 text-xs text-muted">
        Counted by FL Social Hub itself and saved about once a minute, so it can trail slightly behind the database provider&apos;s own figure.
        {turso ? " Daily records started on 2 December 2026, so the 7-day total fills in over the first week." : ""}
      </p>
    </section>
  );
}
