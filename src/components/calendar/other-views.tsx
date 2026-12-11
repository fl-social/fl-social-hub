import Link from "next/link";
import { Doodle } from "@/components/doodles";
import { DAYS, DayAdd, DayItems, dayKey, hasAnything, type DayData } from "./shared";

export function WeekView({ data, days }: { data: DayData; days: Date[] }) {
  const { link, todayKey, canPlan, canPost } = data;
  return (
    <div className="card overflow-hidden animate-rise">
      <div className="grid md:grid-cols-7">
        {days.map((d) => (
          <div key={dayKey(d)} data-day={dayKey(d)} className="group/day min-h-40 border-b border-line p-2 md:min-h-[28rem] md:border-r md:border-b-0">
            <div className="mb-2 flex items-center justify-between gap-1">
              <Link href={link({ view: "day", d: dayKey(d), post: undefined })} className="text-xs font-semibold hover:text-accent">
                <span className="text-muted">{d.toLocaleDateString("en-GB", { weekday: "short" })}</span>{" "}
                <span className={dayKey(d) === todayKey ? "inline-grid h-6 w-6 place-items-center rounded-full bg-lime font-bold text-lime-ink" : ""}>{d.getDate()}</span>
              </Link>
              <DayAdd day={dayKey(d)} canPlan={canPlan} canPost={canPost} />
            </div>
            <ul className="space-y-1">
              <DayItems data={data} day={dayKey(d)} />
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DayView({ data, day }: { data: DayData; day: Date }) {
  const k = dayKey(day);
  return (
    <section data-day={k} className="card min-h-64 p-5 animate-rise">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">Add for this day:</span>
        {data.canPlan && <Link href={`/planner?new=1&date=${k}`} className="pill border border-dashed border-muted/50 bg-surface py-1.5 hover:-translate-y-0.5"><Doodle name="compass" size={14} tone="none" /> Plan item</Link>}
        {data.canPost && <Link href={`/posts/new?date=${k}`} className="pill border border-line bg-surface-2 py-1.5 hover:-translate-y-0.5"><Doodle name="pencil" size={14} tone="none" /> Draft</Link>}
        {data.canPost && <Link href={`/posts/new?date=${k}&mode=schedule`} className="pill bg-accent py-1.5 text-accent-ink hover:-translate-y-0.5"><Doodle name="clock" size={14} tone="none" /> Scheduled post</Link>}
      </div>
      {!hasAnything(data, day) ? (
        <p className="rounded-2xl bg-surface-2 p-6 text-center text-sm text-muted">Nothing on this day yet.</p>
      ) : (
        <ul className="space-y-2">
          <DayItems data={data} day={k} liClass="text-sm" />
        </ul>
      )}
    </section>
  );
}

/** Twelve small month grids, each day shaded by how much is on it. */
export function YearView({ data, year }: { data: DayData; year: number }) {
  const { link, todayKey } = data;
  return (
    <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, mi) => {
        const mFirst = new Date(year, mi, 1);
        const off = (mFirst.getDay() + 6) % 7;
        const dim = new Date(year, mi + 1, 0).getDate();
        const counts = Array.from({ length: dim }, (_, di) => { const k = dayKey(new Date(year, mi, di + 1)); return (data.byDay.get(k)?.length ?? 0) + (data.eventsByDay.get(k)?.length ?? 0); });
        const max = Math.max(1, ...counts);
        const total = counts.reduce((a, b) => a + b, 0);
        return (
          <section key={mi} className="card p-4">
            <Link href={link({ view: "month", d: dayKey(mFirst), post: undefined })} className="mb-2 flex items-baseline justify-between font-bold hover:text-accent">
              {mFirst.toLocaleDateString("en-GB", { month: "long" })} <span className="text-xs font-normal text-muted">{total} item{total === 1 ? "" : "s"}</span>
            </Link>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted">
              {DAYS.map((d) => <span key={d}>{d[0]}</span>)}
              {Array.from({ length: off }, (_, i) => <span key={"b" + i} />)}
              {counts.map((n, di) => {
                const k = dayKey(new Date(year, mi, di + 1));
                return (
                  <Link key={k} href={link({ view: "day", d: k, post: undefined })} title={`${n} item${n === 1 ? "" : "s"}`}
                    className={`grid aspect-square place-items-center rounded-md text-[10px] transition hover:ring-2 hover:ring-accent ${k === todayKey ? "font-bold ring-2 ring-lime" : ""}`}
                    style={n ? { background: `color-mix(in oklab, var(--accent) ${20 + (n / max) * 70}%, transparent)`, color: n / max > 0.5 ? "var(--accent-ink)" : undefined } : undefined}>
                    {di + 1}
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
