"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CalendarPlus, ExternalLink, MapPin, Trash2, X } from "lucide-react";
import type { ChurchEvent } from "@/lib/types";
import { createCampaignFromEventAction, deleteEventAction, saveEventAction } from "@/app/event-actions";
import { Doodle } from "./doodles";
import { PRESET_COLORS, fmtDay, toKey } from "./planner/shared";
import { clock } from "@/lib/clock";

type G = { id: string; name: string; color: string };

const daysUntil = (d: string) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(toKey(new Date()) + "T00:00:00").getTime()) / 86_400_000);
export const countdown = (d: string) => {
  const n = daysUntil(d);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 0 ? `${-n} days ago` : `In ${n} days`;
};

/** Upcoming events list + add/edit dialog. Opens an event when the URL has ?event=<id>. */
export function EventsPanel({ events, canPlan, groups, defaultGroupId }: { events: ChurchEvent[]; canPlan: boolean; groups: G[]; defaultGroupId: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const [editing, setEditing] = useState<ChurchEvent | "new" | null>(null);

  useEffect(() => {
    const id = params.get("event");
    if (id) { const ev = events.find((e) => e.id === id); if (ev) setEditing(ev); }
  }, [params, events]);

  const close = () => {
    setEditing(null);
    if (params.get("event")) {
      const p = new URLSearchParams(params.toString());
      p.delete("event");
      router.replace(`${path}${p.size ? `?${p}` : ""}`, { scroll: false });
    }
  };

  const today = toKey(new Date());
  const upcoming = events.filter((e) => (e.endDate ?? e.date) >= today).slice(0, 6);

  return (
    <section className="mb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-extrabold"><Doodle name="party" size={30} /> Upcoming events</h2>
        {canPlan && <button onClick={() => setEditing("new")} className="btn-lime"><CalendarPlus className="h-4 w-4" /> Add event</button>}
      </div>
      {upcoming.length === 0 ? (
        <p className="rounded-3xl border-2 border-dashed border-line p-4 text-sm text-muted">No upcoming events yet. Add services, conventions and outreaches so everyone can plan around them.</p>
      ) : (
        <div className="stagger flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
          {upcoming.map((e) => (
            <button key={e.id} onClick={() => setEditing(e)} className="group relative min-w-56 shrink-0 overflow-hidden rounded-3xl p-4 text-left transition hover:-translate-y-1" style={{ background: `${e.color}26`, border: `2px solid ${e.color}` }}>
              <div className="text-xs font-bold uppercase tracking-wide" style={{ color: e.color }}>{countdown(e.date)}</div>
              <div className="mt-1 font-display text-lg leading-tight font-bold">{e.title}</div>
              <div className="mt-1 text-xs text-muted">{fmtDay(e.date)}{e.endDate ? ` – ${fmtDay(e.endDate)}` : ""}{e.time ? ` · ${clock(e.time)}` : ""}</div>
              {e.campaignId && <span className="pill mt-2 bg-surface py-0.5 text-xs">Has a campaign</span>}
            </button>
          ))}
        </div>
      )}
      {editing && (
        <EventDialog event={editing === "new" ? undefined : editing} canPlan={canPlan} groups={groups} defaultGroupId={defaultGroupId} onClose={close} onSaved={() => { close(); router.refresh(); }} />
      )}
    </section>
  );
}

function EventDialog({ event, canPlan, groups, defaultGroupId, onClose, onSaved }: { event?: ChurchEvent; canPlan: boolean; groups: G[]; defaultGroupId: string; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(event?.date ?? "");
  const [endDate, setEndDate] = useState(event?.endDate ?? "");
  const [time, setTime] = useState(event?.time ?? "");
  const [location, setLocation] = useState(event?.location ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [color, setColor] = useState(event?.color ?? PRESET_COLORS[3]);
  const [groupId, setGroupId] = useState(event?.groupId ?? defaultGroupId);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const readOnly = !canPlan;

  const save = () => start(async () => {
    const r = await saveEventAction({ id: event?.id, title, date, endDate, time, location, notes, color, groupId });
    if (r.error) setError(r.error); else onSaved();
  });
  const remove = () => start(async () => {
    if (!event) return;
    const r = await deleteEventAction(event.id);
    if (r.error) setError(r.error); else onSaved();
  });

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-ink/40 backdrop-blur-sm sm:place-items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={event ? event.title : "New event"} onClick={(e) => e.stopPropagation()} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-[2rem] bg-surface p-6 shadow-2xl animate-pop sm:max-w-lg sm:rounded-[2rem]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Doodle name="party" size={34} tone="lavender" /> {event ? (readOnly ? event.title : "Edit event") : "New event"}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-surface-2 transition hover:rotate-90"><X className="h-4 w-4" /></button>
        </div>

        {event && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm" style={{ background: `${event.color}22` }}>
            <strong>{countdown(event.date)}</strong>
            <span className="text-muted">· {fmtDay(event.date)}{event.endDate ? ` – ${fmtDay(event.endDate)}` : ""}</span>
            {event.location && <span className="flex items-center gap-1 text-muted"><MapPin className="h-3.5 w-3.5" /> {event.location}</span>}
            <span className="ml-auto">
              {event.campaignId ? (
                <Link href={`/planner?campaign=${event.campaignId}`} className="btn-primary py-1.5"><ExternalLink className="h-4 w-4" /> Open campaign</Link>
              ) : canPlan ? (
                <form action={createCampaignFromEventAction.bind(null, event.id)}>
                  <button className="btn-primary py-1.5"><Doodle name="compass" size={18} tone="none" /> Create campaign</button>
                </form>
              ) : null}
            </span>
          </div>
        )}

        {readOnly ? (
          event?.notes && <p className="whitespace-pre-wrap text-sm">{event.notes}</p>
        ) : (
          <div className="space-y-4">
            {error && <p className="rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
            <div>
              <label className="label" htmlFor="ev-title">Event</label>
              <input id="ev-title" autoFocus className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Christmas Convention" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="ev-date">Date</label><input id="ev-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div><label className="label" htmlFor="ev-end">Ends (optional)</label><input id="ev-end" type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
              <div><label className="label" htmlFor="ev-time">Time</label><input id="ev-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="ev-loc">Location</label><input id="ev-loc" className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. First Love Center" /></div>
              {groups.length > 1 && (
                <div>
                  <label className="label" htmlFor="ev-group">Profile group</label>
                  <select id="ev-group" className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                    {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div>
              <span className="label">Colour</span>
              <div className="flex flex-wrap items-center gap-2">
                {PRESET_COLORS.map((c) => (
                  <button type="button" key={c} aria-label={`Use colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={`h-8 w-8 rounded-full border-2 transition hover:scale-110 ${color === c ? "scale-110 border-ink" : "border-transparent"}`} style={{ background: c }} />
                ))}
                <label className="relative grid h-8 w-8 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-dashed border-line text-xs font-bold text-muted" title="Custom colour">
                  +<input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom colour" />
                </label>
              </div>
            </div>
            <div><label className="label" htmlFor="ev-notes">Notes</label><textarea id="ev-notes" rows={2} className="input resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Speakers, theme, anything the media team should know" /></div>
            <div className="flex items-center gap-2 pt-1">
              <button onClick={save} disabled={pending} className="btn-primary">{pending ? "Saving…" : event ? "Save event" : "Add event"}</button>
              {event && <button onClick={remove} disabled={pending} className="btn ml-auto text-danger hover:bg-danger-soft"><Trash2 className="h-4 w-4" /> Remove</button>}
            </div>
            {!event && <p className="text-xs text-muted">After saving, open the event to turn it into a campaign with a two-week promo window.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
