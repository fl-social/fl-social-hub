type Usage = { reads?: number; writes?: number; deletes?: number };

const LIMITS = { reads: 50_000, writes: 20_000, deletes: 20_000 };

/** Settings: how much of Firestore's free daily allowance FL Social Hub has used. */
export function UsageMeter({ today, yesterday }: { today: Usage; yesterday: Usage }) {
  const rows = (["reads", "writes", "deletes"] as const).map((k) => {
    const used = today[k] ?? 0;
    const pct = Math.min(100, (used / LIMITS[k]) * 100);
    return { k, used, pct, limit: LIMITS[k], yesterday: yesterday[k] ?? 0 };
  });
  const worst = Math.max(...rows.map((r) => r.pct));
  const status = worst >= 85 ? { t: "Close to today's limit", c: "bg-danger-soft text-danger" } : worst >= 60 ? { t: "Busy day", c: "bg-warn-soft text-warn" } : { t: "Plenty left", c: "bg-ok-soft text-ok" };
  return (
    <section id="usage" className="card mb-6 scroll-mt-6 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">Database use today</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            FL Social Hub runs on Google&apos;s free database allowance. If a limit is reached the app pauses until it resets at about 08:00 Ghana time.
          </p>
        </div>
        <span className={`pill ${status.c}`}>{status.t}</span>
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.k}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="font-medium capitalize">{r.k}</span>
              <span className="tabular-nums text-muted"><span className="font-semibold text-ink">{r.used.toLocaleString("en-GB")}</span> of {r.limit.toLocaleString("en-GB")} · yesterday {r.yesterday.toLocaleString("en-GB")}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={r.limit} aria-valuenow={r.used} aria-label={`${r.k} used today`}>
              <div className={`h-full rounded-full transition-[width] duration-700 ${r.pct >= 85 ? "bg-danger" : r.pct >= 60 ? "bg-warn" : "bg-accent"}`} style={{ width: `${Math.max(r.used ? 1 : 0, r.pct)}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Counted by FL Social Hub itself and saved about once a minute, so it can trail slightly behind Google&apos;s own figure.</p>
    </section>
  );
}
