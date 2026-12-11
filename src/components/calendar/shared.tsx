import Link from "next/link";
import { Repeat } from "lucide-react";
import { PlatformIcon } from "@/components/ui";
import { Doodle, type DoodleName } from "@/components/doodles";
import { readableOn } from "@/components/planner/shared";
import { platformById } from "@/lib/platforms";
import { clock } from "@/lib/clock";
import type { Campaign, ChurchEvent, Post } from "@/lib/types";

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type Kind = "plan" | "draft" | "review" | "scheduled" | "published";

/** How each kind of entry looks, so the calendar reads at a glance. */
export const KINDS: Record<Kind, { label: string; icon: DoodleName; cls: string }> = {
  plan: { label: "Plan item", icon: "compass", cls: "border-2 border-dashed text-ink" },
  draft: { label: "Draft", icon: "pencil", cls: "border-2 border-dotted border-muted/50 bg-surface-2 text-muted" },
  review: { label: "Awaiting approval", icon: "hourglass", cls: "border-2 border-warn/40 bg-warn-soft text-warn" },
  scheduled: { label: "Scheduled", icon: "clock", cls: "border-2 border-accent bg-accent text-accent-ink" },
  published: { label: "Published", icon: "tick", cls: "border-2 border-ok/40 bg-ok-soft text-ok" },
};

export type Entry = {
  id: string;
  href: string;
  title: string;
  kind: Kind;
  time?: string;
  platforms: string[];
  campaign?: Campaign;
  groupColor?: string;
  groupName?: string;
  /** Published directly on the platform (not through Tables): opens a preview. */
  native?: boolean;
  /** Part of a repeating series (the post that starts it, or one it created). */
  repeats?: boolean;
  /** Can be dragged to another day to reschedule. */
  drag?: { kind: "plan" | "post"; id: string; at?: string; from: string; title: string };
};

export const postKind = (p: Post): Kind =>
  p.status === "published" ? "published" : p.status === "approved" ? "scheduled" : p.status === "pending_approval" ? "review" : "draft";

/** YYYY-MM-DD in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** YYYY-MM in local time. */
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Calendar link that keeps the current filters. */
export type CalLink = (p: Record<string, string | undefined>) => string;

/** What every view needs to draw a day. */
export type DayData = {
  byDay: Map<string, Entry[]>;
  eventsByDay: Map<string, ChurchEvent[]>;
  link: CalLink;
  todayKey: string;
  /** YYYY-MM of the month on show (event chips link back to it). */
  month: string;
  showGroups: boolean;
  canPlan: boolean;
  canPost: boolean;
};

export const hasAnything = (data: DayData, d: Date) => data.byDay.has(dayKey(d)) || data.eventsByDay.has(dayKey(d));

export function EventChip({ ev, month }: { ev: ChurchEvent; month: string }) {
  return (
    <Link
      href={`/calendar?m=${month}&event=${ev.id}`}
      scroll={false}
      title={`Event: ${ev.title}${ev.time ? ` at ${clock(ev.time)}` : ""}${ev.location ? ` · ${ev.location}` : ""}`}
      className="flex items-center gap-1 truncate rounded-xl px-2 py-1.5 text-xs font-bold transition hover:-translate-y-0.5"
      style={{ background: ev.color, color: readableOn(ev.color) }}
    >
      <Doodle name="party" size={13} tone="none" className="shrink-0" /> <span className="truncate">{ev.title}</span>
    </Link>
  );
}

export function EntryChip({ e, showGroups }: { e: Entry; showGroups: boolean }) {
  const k = KINDS[e.kind];
  const tint = e.kind === "plan" && e.campaign ? { borderColor: e.campaign.color, background: `${e.campaign.color}26` } : e.kind === "plan" ? { borderColor: "var(--muted)" } : {};
  return (
    <Link
      href={e.href}
      scroll={e.native ? false : undefined}
      draggable={e.drag ? true : undefined}
      data-drag={e.drag ? JSON.stringify(e.drag) : undefined}
      aria-keyshortcuts={e.drag ? "M" : undefined}
      title={`${e.native ? `Published on ${platformById(e.platforms[0])?.name}` : k.label}${e.campaign ? ` · ${e.campaign.name}` : ""}${e.repeats ? " · Repeats" : ""}: ${e.title}`}
      className={`relative block overflow-hidden rounded-xl px-2 py-1.5 text-xs transition hover:-translate-y-0.5 hover:shadow-soft ${e.drag ? "cursor-grab active:cursor-grabbing" : ""} ${k.cls}`}
      style={{ ...tint, ...(e.campaign && e.kind !== "plan" ? { boxShadow: `inset 4px 0 0 ${e.campaign.color}` } : {}) }}
    >
      <div className="truncate font-semibold">
        {showGroups && e.groupColor && <span title={e.groupName} className="mr-1 inline-block h-2 w-2 rounded-full align-middle ring-1 ring-surface" style={{ background: e.groupColor }} />}
        <Doodle name={k.icon} size={13} tone="none" className="-mt-0.5 mr-0.5" /> {e.time && <span className="opacity-80">{clock(e.time)}</span>} {e.title}
        {e.repeats && <Repeat aria-label="Repeats" className="-mt-0.5 ml-1 inline h-3 w-3 opacity-80" />}
      </div>
      {e.platforms.length > 0 && (
        <div className="mt-0.5 flex gap-1 opacity-90">{e.platforms.slice(0, 6).map((p) => <PlatformIcon key={p} id={p} size={10} mono={e.kind === "scheduled"} />)}</div>
      )}
    </Link>
  );
}

/** "+" on a day: start a plan item, a draft or a scheduled post for that date. */
export function DayAdd({ day, always, canPlan, canPost }: { day: string; always?: boolean; canPlan: boolean; canPost: boolean }) {
  if (!canPlan && !canPost) return null;
  return (
    <details className={`relative ${always ? "" : "md:opacity-0 md:group-hover/day:opacity-100 md:focus-within:opacity-100"}`}>
      <summary aria-label={`Add something on ${day}`} title="Add a plan item, draft or post"
        className="grid h-6 w-6 cursor-pointer list-none place-items-center rounded-full bg-lime text-sm font-bold text-lime-ink transition hover:rotate-90 pointer-coarse:h-10 pointer-coarse:w-10 [&::-webkit-details-marker]:hidden">+</summary>
      <div className="absolute right-0 z-30 mt-1 w-44 rounded-2xl border border-line bg-surface p-1.5 text-xs shadow-soft">
        {canPlan && <Link href={`/planner?new=1&date=${day}`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="compass" size={14} tone="none" /> Plan item</Link>}
        {canPost && <Link href={`/posts/new?date=${day}`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="pencil" size={14} tone="none" /> Draft post</Link>}
        {canPost && <Link href={`/posts/new?date=${day}&mode=schedule`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="clock" size={14} tone="none" /> Scheduled post</Link>}
      </div>
    </details>
  );
}

/** Events, then posts and plan items, for one day. */
export function DayItems({ data, day, liClass }: { data: DayData; day: string; liClass?: string }) {
  return (
    <>
      {(data.eventsByDay.get(day) ?? []).map((ev) => <li key={"ev" + ev.id}><EventChip ev={ev} month={data.month} /></li>)}
      {(data.byDay.get(day) ?? []).map((e) => <li key={e.kind + e.id} className={liClass}><EntryChip e={e} showGroups={data.showGroups} /></li>)}
    </>
  );
}
