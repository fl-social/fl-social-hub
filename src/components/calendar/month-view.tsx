import Link from "next/link";
import { DAYS, DayAdd, DayItems, EntryChip, EventChip, dayKey, hasAnything, type DayData } from "./shared";

/** Month grid on wider screens, agenda list on phones. */
export function MonthView({ data, cells }: { data: DayData; cells: (Date | null)[] }) {
  const { link, todayKey, canPlan, canPost } = data;
  return (
    <>
      <div className="card hidden overflow-hidden md:block animate-rise">
        <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-xs font-semibold text-muted">
          {DAYS.map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => (
            <div key={i} data-day={d ? dayKey(d) : undefined} className={`group/day min-h-28 border-r border-b border-line p-1.5 ${d ? "" : "bg-surface-2/50"}`}>
              {d && (
                <>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <Link href={link({ view: "day", d: dayKey(d), post: undefined })} className={`text-xs hover:text-accent ${dayKey(d) === todayKey ? "inline-grid h-6 w-6 place-items-center rounded-full bg-lime font-bold text-lime-ink" : "text-muted"}`}>
                      {d.getDate()}
                    </Link>
                    <DayAdd day={dayKey(d)} canPlan={canPlan} canPost={canPost} />
                  </div>
                  <ul className="space-y-1">
                    <DayItems data={data} day={dayKey(d)} />
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      <ul className="stagger space-y-3 md:hidden">
        {cells.filter((d): d is Date => !!d && hasAnything(data, d)).map((d) => (
          <li key={dayKey(d)} data-day={dayKey(d)} className="card p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
              <Link href={link({ view: "day", d: dayKey(d), post: undefined })}>{d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })}</Link>
              <DayAdd day={dayKey(d)} always canPlan={canPlan} canPost={canPost} />
            </div>
            <div className="space-y-1.5">
              {(data.eventsByDay.get(dayKey(d)) ?? []).map((ev) => <EventChip key={"ev" + ev.id} ev={ev} month={data.month} />)}
              {(data.byDay.get(dayKey(d)) ?? []).map((e) => <EntryChip key={e.kind + e.id} e={e} showGroups={data.showGroups} />)}
            </div>
          </li>
        ))}
        {!cells.some((d) => d && hasAnything(data, d)) && <li className="card p-6 text-center text-sm text-muted">Nothing planned or scheduled this month.</li>}
      </ul>
    </>
  );
}
