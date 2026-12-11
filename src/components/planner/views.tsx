"use client";

import { displayName, shortName } from "@/lib/member-name";
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, FileText, User, Wand2 } from "lucide-react";
import { PLAN_STATUSES, type Campaign, type Member, type PlanItem, type PlanStatus } from "@/lib/types";
import { PlatformIcon } from "../ui";
import { Doodle } from "../doodles";
import { campaignColor, fmtDay, toKey } from "./shared";

type Common = {
  items: PlanItem[];
  campaigns: Campaign[];
  members: Member[];
  onOpen: (item: PlanItem) => void;
  onMakePost: (item: PlanItem) => void;
};

const memberName = (members: Member[], id?: string) => {
  const m = members.find((x) => x.id === id);
  return m ? (shortName(m)) : undefined;
};

/* ---------- card used in board + list ---------- */

function MakePostButton({ item, onMakePost }: { item: PlanItem; onMakePost: (item: PlanItem) => void }) {
  return item.postId ? (
    <Link href={`/posts/${item.postId}`} onClick={(e) => e.stopPropagation()} className="pill shrink-0 whitespace-nowrap bg-accent-soft py-1 text-accent transition hover:-translate-y-0.5">
      <FileText className="h-3 w-3" /> Open post
    </Link>
  ) : (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onMakePost(item); }}
      className="pill shrink-0 whitespace-nowrap bg-lime py-1 text-lime-ink transition hover:-translate-y-0.5"
      title="Turn this plan item into a draft post"
    >
      <Wand2 className="h-3 w-3" /> Make post
    </button>
  );
}

function ItemCard({ item, campaigns, members, onOpen, onMakePost, draggable, onDragStart }: Omit<Common, "items"> & { item: PlanItem; draggable?: boolean; onDragStart?: (e: React.DragEvent) => void }) {
  const color = campaignColor(campaigns, item.campaignId);
  const campaign = campaigns.find((c) => c.id === item.campaignId);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(item); } }}
      draggable={draggable}
      onDragStart={onDragStart}
      className="group block w-full cursor-pointer rounded-2xl border border-line bg-surface p-3 text-left shadow-soft transition duration-200 hover:-translate-y-0.5 hover:rotate-[-0.5deg] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing"
      style={{ borderLeft: `6px solid ${color}` }}
    >
      {campaign && <div className="mb-1 truncate text-[11px] font-bold uppercase tracking-wide" style={{ color }}>{campaign.name}</div>}
      <div className="font-semibold leading-snug">{item.title}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {item.publishDate && <span className="pill bg-surface-2 py-0.5"><Doodle name="calendar" size={14} tone="none" /> {fmtDay(item.publishDate)}</span>}
        {item.dueDate && <span className="pill bg-warn-soft py-0.5 text-warn"><Doodle name="alarm" size={14} tone="none" /> {fmtDay(item.dueDate)}</span>}
        {item.platforms.map((p) => <PlatformIcon key={p} id={p} size={14} />)}
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex min-w-0 items-center gap-1 truncate">
          <User className="h-3 w-3 shrink-0" /> {memberName(members, item.assignee) ?? "Unassigned"}
          {item.source === "minutes" && <span title="Created from meeting minutes"><Doodle name="memo" size={15} tone="none" /></span>}
        </span>
        <MakePostButton item={item} onMakePost={onMakePost} />
      </div>
    </div>
  );
}

/* ---------- Board (kanban) ---------- */

export function BoardView({ items, campaigns, members, onOpen, onMakePost, onMove }: Common & { onMove: (id: string, s: PlanStatus) => void }) {
  const [over, setOver] = useState<PlanStatus | null>(null);
  return (
    <div>
      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
      {PLAN_STATUSES.map((s) => {
        const col = items.filter((i) => i.status === s.id);
        return (
          <section
            key={s.id}
            onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) onMove(id, s.id); }}
            className={`flex min-w-56 flex-1 basis-0 flex-col rounded-3xl p-3 transition ${over === s.id ? "bg-accent-soft ring-2 ring-accent" : "bg-surface-2"}`}
          >
            <h3 className="mb-3 flex items-center justify-between px-1 text-sm font-bold">
              <span className="flex items-center gap-1.5"><Doodle name={s.doodle} size={22} tone="lavender" /> {s.label}</span>
              <span className="rounded-full bg-surface px-2 text-xs text-muted">{col.length}</span>
            </h3>
            <div className="stagger flex min-h-24 flex-col gap-2.5">
              {col.map((i) => (
                <ItemCard key={i.id} item={i} campaigns={campaigns} members={members} onOpen={onOpen} onMakePost={onMakePost} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", i.id)} />
              ))}
              {col.length === 0 && <div className="grid h-24 place-items-center rounded-2xl border-2 border-dashed border-line text-xs text-muted">Drop items here</div>}
            </div>
          </section>
        );
      })}
      </div>
      <p className="mt-1 text-xs text-muted">Drag cards between columns, or open a card (Enter) and change its status or date there.</p>
    </div>
  );
}

/* ---------- Calendar ---------- */

export function CalendarView({ items, campaigns, onOpen, onAddOn }: Omit<Common, "members" | "onMakePost"> & { onAddOn: (date: string) => void }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
    const d = i - offset + 1;
    return d >= 1 && d <= days ? new Date(y, m, d) : null;
  });
  const today = toKey(new Date());
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <button onClick={() => setCursor(new Date(y, m - 1, 1))} className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
        <h3 className="font-display text-lg font-bold">{cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h3>
        <button onClick={() => setCursor(new Date(y, m + 1, 1))} className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-center text-xs font-semibold text-muted">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((d, i) => {
          const key = d ? toKey(d) : "";
          const dayItems = d ? items.filter((it) => it.publishDate === key) : [];
          return (
            <div key={i} className={`group min-h-24 border-r border-b border-line p-1 sm:min-h-28 sm:p-1.5 ${d ? "" : "bg-surface-2/50"}`}>
              {d && (
                <>
                  <div className="mb-1 flex items-center justify-between">
                    <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${key === today ? "bg-lime font-bold text-lime-ink" : "text-muted"}`}>{d.getDate()}</span>
                    <button onClick={() => onAddOn(key)} aria-label={`Add item on ${key}`} className="grid h-6 w-6 place-items-center rounded-full text-sm text-muted opacity-0 transition hover:bg-accent hover:text-accent-ink group-hover:opacity-100 focus:opacity-100 pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:opacity-100">+</button>
                  </div>
                  <div className="space-y-1">
                    {dayItems.map((it) => {
                      const c = campaignColor(campaigns, it.campaignId);
                      return (
                        <button key={it.id} onClick={() => onOpen(it)} className="block w-full truncate rounded-lg px-1.5 py-1 text-left text-[11px] font-semibold text-ink transition hover:-translate-y-0.5" style={{ background: `${c}33`, borderLeft: `3px solid ${c}` }}>
                          {it.title}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Timeline (Gantt) ---------- */

const DAY = 86_400_000;

export function TimelineView({ items, campaigns, members, onOpen }: Omit<Common, "onMakePost">) {
  const [start, setStart] = useState(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  });
  const span = 42;
  const days = Array.from({ length: span }, (_, i) => new Date(start.getTime() + i * DAY));
  const pos = (iso: string) => Math.round((new Date(iso + "T00:00:00").getTime() - start.getTime()) / DAY);
  const rows = items.filter((i) => i.publishDate || i.dueDate);
  const unscheduled = items.length - rows.length;
  const today = toKey(new Date());
  const col = "minmax(26px, 1fr)";

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <button onClick={() => setStart(new Date(start.getTime() - 14 * DAY))} className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Earlier"><ChevronLeft className="h-4 w-4" /></button>
        <h3 className="font-display text-base font-bold sm:text-lg">
          {days[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – {days[span - 1].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
        </h3>
        <button onClick={() => setStart(new Date(start.getTime() + 14 * DAY))} className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Later"><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[900px]">
          <div className="grid border-b border-line bg-surface-2 text-[10px] text-muted" style={{ gridTemplateColumns: `200px repeat(${span}, ${col})` }}>
            <div className="px-3 py-2 text-xs font-semibold">Item</div>
            {days.map((d) => (
              <div key={d.toISOString()} className={`py-2 text-center ${toKey(d) === today ? "font-bold text-accent" : ""} ${d.getDay() === 1 ? "border-l border-line" : ""}`}>
                {d.getDay() === 1 || d.getDate() === 1 ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : d.getDate()}
              </div>
            ))}
          </div>
          {campaigns.filter((c) => c.startDate && c.endDate).map((c) => {
            const a = Math.max(0, pos(c.startDate!)), b = Math.min(span - 1, pos(c.endDate!));
            if (b < 0 || a > span - 1) return null;
            return (
              <div key={c.id} className="grid items-center border-b border-line" style={{ gridTemplateColumns: `200px repeat(${span}, ${col})` }}>
                <div className="truncate px-3 py-2 text-xs font-bold" style={{ color: c.color }}>◆ {c.name}</div>
                <div className="my-1.5 h-3 rounded-full opacity-60" style={{ gridColumn: `${a + 2} / ${b + 3}`, background: c.color }} title={`${c.name}: ${fmtDay(c.startDate)} – ${fmtDay(c.endDate)}`} />
              </div>
            );
          })}
          {rows.map((it) => {
            const from = it.dueDate && it.publishDate ? (it.dueDate < it.publishDate ? it.dueDate : it.publishDate) : (it.dueDate ?? it.publishDate)!;
            const to = it.publishDate && it.dueDate ? (it.publishDate > it.dueDate ? it.publishDate : it.dueDate) : (it.publishDate ?? it.dueDate)!;
            const a = Math.max(0, pos(from)), b = Math.min(span - 1, pos(to));
            const visible = !(b < 0 || a > span - 1);
            const c = campaignColor(campaigns, it.campaignId);
            const who = members.find((m) => m.id === it.assignee);
            return (
              <div key={it.id} className="grid items-center border-b border-line hover:bg-surface-2/60" style={{ gridTemplateColumns: `200px repeat(${span}, ${col})` }}>
                <button onClick={() => onOpen(it)} className="truncate px-3 py-2.5 text-left text-sm font-medium hover:text-accent">{it.title}</button>
                {visible ? (
                  <button
                    onClick={() => onOpen(it)}
                    title={`${it.title}${it.dueDate ? ` · ready by ${fmtDay(it.dueDate)}` : ""}${it.publishDate ? ` · publish ${fmtDay(it.publishDate)}` : ""}${who ? ` · ${displayName(who)}` : ""}`}
                    className="relative my-1.5 flex h-7 items-center justify-end rounded-full px-1.5 shadow-soft transition hover:-translate-y-0.5"
                    style={{ gridColumn: `${a + 2} / ${b + 3}`, background: `${c}55`, border: `2px solid ${c}` }}
                  >
                    {it.publishDate && pos(it.publishDate) >= 0 && pos(it.publishDate) < span && <Doodle name="rocket" size={16} tone="none" />}
                  </button>
                ) : (
                  <span className="px-2 text-xs text-muted" style={{ gridColumn: `2 / ${span + 2}` }}>Outside this range</span>
                )}
              </div>
            );
          })}
          {rows.length === 0 && <div className="p-8 text-center text-sm text-muted">Give items a due date or publish date to see them on the timeline.</div>}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 border-t border-line px-4 py-2.5 text-xs text-muted">
        <span className="flex items-center gap-1">Bars run from <strong>due date</strong> to <strong>publish date</strong> <Doodle name="rocket" size={14} tone="none" /></span>
        {unscheduled > 0 && <span>{unscheduled} undated item{unscheduled === 1 ? "" : "s"} hidden</span>}
      </div>
    </div>
  );
}

/* ---------- List ---------- */

export function ListView({ items, campaigns, members, onOpen, onMakePost }: Common) {
  if (items.length === 0) return null;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-3">Item</th>
            <th className="px-3 py-3">Campaign</th>
            <th className="px-3 py-3">Publish</th>
            <th className="px-3 py-3">Due</th>
            <th className="px-3 py-3">Assignee</th>
            <th className="px-3 py-3">Platforms</th>
            <th className="px-3 py-3">Status</th>
            <th className="px-3 py-3"><span className="sr-only">Post</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((i) => {
            const c = campaigns.find((x) => x.id === i.campaignId);
            return (
              <tr key={i.id} onClick={() => onOpen(i)} className="cursor-pointer transition hover:bg-surface-2">
                <td className="px-4 py-3 font-semibold">
                  <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(i); }} className="text-left hover:text-accent hover:underline">{i.title}</button>
                </td>
                <td className="px-3 py-3">{c ? <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />{c.name}</span> : <span className="text-muted">—</span>}</td>
                <td className="px-3 py-3 whitespace-nowrap">{fmtDay(i.publishDate)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{fmtDay(i.dueDate)}</td>
                <td className="px-3 py-3">{memberName(members, i.assignee) ?? <span className="text-muted">—</span>}</td>
                <td className="px-3 py-3"><span className="flex gap-1">{i.platforms.map((p) => <PlatformIcon key={p} id={p} size={15} />)}</span></td>
                <td className="px-3 py-3 whitespace-nowrap"><span className="flex items-center gap-1.5"><Doodle name={PLAN_STATUSES.find((s) => s.id === i.status)!.doodle} size={18} tone="none" /> {PLAN_STATUSES.find((s) => s.id === i.status)?.label}</span></td>
                <td className="px-3 py-3"><MakePostButton item={i} onMakePost={onMakePost} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
