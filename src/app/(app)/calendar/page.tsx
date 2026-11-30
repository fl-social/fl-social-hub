import Link from "next/link";
import { requireMember } from "@/lib/session";
import { listPosts } from "@/lib/data";
import { platformById } from "@/lib/platforms";
import { PageHeader, StatusPill } from "@/components/ui";
import type { Post } from "@/lib/types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireMember();
  const { m } = await searchParams;
  const now = new Date();
  const [y, mo] = m && /^\d{4}-\d{2}$/.test(m) ? m.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1];
  const first = new Date(y, mo - 1, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(y, mo, 0).getDate();
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

  const posts = await listPosts();
  const byDay = new Map<string, Post[]>();
  for (const p of posts) {
    if (!p.scheduledAt) continue;
    const k = key(new Date(p.scheduledAt));
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  const unscheduled = posts.filter((p) => !p.scheduledAt && p.status !== "published");
  const cells = Array.from({ length: Math.ceil((startOffset + daysInMonth) / 7) * 7 }, (_, i) => {
    const day = i - startOffset + 1;
    return day >= 1 && day <= daysInMonth ? new Date(y, mo - 1, day) : null;
  });
  const todayKey = key(now);

  return (
    <>
      <PageHeader
        title={first.toLocaleString("en-GB", { month: "long", year: "numeric" })}
        emoji="🗓️"
        subtitle="Times are shown in your local time."
        action={
          <div className="flex gap-2">
            <Link className="btn-ghost" href={`/calendar?m=${ym(new Date(y, mo - 2, 1))}`}>← Prev</Link>
            <Link className="btn-ghost" href="/calendar">Today</Link>
            <Link className="btn-ghost" href={`/calendar?m=${ym(new Date(y, mo, 1))}`}>Next →</Link>
          </div>
        }
      />

      {/* Month grid on wider screens */}
      <div className="card hidden overflow-hidden md:block animate-rise">
        <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-xs font-medium text-muted">
          {DAYS.map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => (
            <div key={i} className={`min-h-28 border-b border-r border-line p-1.5 ${d ? "" : "bg-surface-2/50"}`}>
              {d && (
                <>
                  <div className={`mb-1 text-xs ${key(d) === todayKey ? "inline-grid h-5 w-5 place-items-center rounded-full bg-lime font-bold text-lime-ink" : "text-muted"}`}>
                    {d.getDate()}
                  </div>
                  <ul className="space-y-1">
                    {(byDay.get(key(d)) ?? []).map((p) => (
                      <li key={p.id}>
                        <Link href={`/posts/${p.id}`} className="block rounded-xl bg-lavender px-2 py-1.5 text-xs text-lavender-ink transition hover:-translate-y-0.5 hover:bg-accent hover:text-accent-ink">
                          <div className="truncate font-medium">
                            {new Date(p.scheduledAt!).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} {p.title}
                          </div>
                          <div className="mt-0.5 flex gap-0.5">
                            {p.targets.map((t) => (
                              <span key={t.platform} title={platformById(t.platform)?.name}
                                className={`h-1.5 w-3 rounded-sm ${t.state === "posted" ? "opacity-40" : ""}`}
                                style={{ background: platformById(t.platform)?.color }} />
                            ))}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Agenda list on phones */}
      <ul className="space-y-2 md:hidden">
        {cells.filter((d): d is Date => !!d && byDay.has(key(d))).map((d) => (
          <li key={key(d)} className="card p-3">
            <div className="mb-2 text-xs font-medium text-muted">{d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })}</div>
            {byDay.get(key(d))!.map((p) => (
              <Link key={p.id} href={`/posts/${p.id}`} className="flex items-center justify-between gap-2 py-1 text-sm">
                <span className="truncate">{new Date(p.scheduledAt!).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {p.title}</span>
                <StatusPill status={p.status} />
              </Link>
            ))}
          </li>
        ))}
        {!cells.some((d) => d && byDay.has(key(d))) && <li className="card p-6 text-center text-sm text-muted">Nothing scheduled this month.</li>}
      </ul>

      {unscheduled.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold">Not scheduled yet</h2>
          <ul className="card divide-y divide-line">
            {unscheduled.map((p) => (
              <li key={p.id}>
                <Link href={`/posts/${p.id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-surface-2">
                  <span className="truncate text-sm">{p.title}</span>
                  <StatusPill status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
