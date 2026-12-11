import Link from "next/link";
import type { CalLink } from "./shared";

export type CalView = "month" | "week" | "day" | "year";

/** Day / week / month / year switch plus Prev, Today and Next. */
export function CalendarControls({ view, link, prev, today, next }: { view: CalView; link: CalLink; prev: string; today: string; next: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="Calendar view" className="flex rounded-full border border-line bg-surface p-1">
        {(["day", "week", "month", "year"] as const).map((v) => (
          <Link key={v} href={link({ view: v, post: undefined })} aria-current={view === v ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${view === v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{v}</Link>
        ))}
      </nav>
      <Link className="btn-ghost" href={link({ d: prev, post: undefined })}>← Prev</Link>
      <Link className="btn-ghost" href={link({ d: today, post: undefined })}>Today</Link>
      <Link className="btn-ghost" href={link({ d: next, post: undefined })}>Next →</Link>
    </div>
  );
}

/** The page title for the view: a year, a long date, a week range or a month. */
export function calendarTitle(view: CalView, anchor: Date, weekDays: Date[]) {
  if (view === "year") return String(anchor.getFullYear());
  if (view === "day") return anchor.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (view === "week") return `${weekDays[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${weekDays[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  return new Date(anchor.getFullYear(), anchor.getMonth(), 1).toLocaleString("en-GB", { month: "long", year: "numeric" });
}

/** Legend row: the campaigns that have something on the calendar. */
export function CampaignStrip({ campaigns }: { campaigns: { id: string; name: string; color: string }[] }) {
  if (!campaigns.length) return null;
  return (
    <div className="-mt-1 mb-4 flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted">Campaigns this month:</span>
      {campaigns.map((c) => (
        <Link key={c.id} href="/planner" className="pill border border-line bg-surface hover:-translate-y-0.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {c.name}
        </Link>
      ))}
    </div>
  );
}
