"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { rescheduleAction } from "@/app/calendar-actions";
import { Modal } from "./modal";

type Drag = { kind: "plan" | "post"; id: string; at?: string; from: string; title: string };
const TYPE = "application/x-fl-calendar";

/** Same local time of day, on another date. */
function moveTo(at: string | undefined, day: string) {
  if (!at) return undefined;
  const old = new Date(at);
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, old.getHours(), old.getMinutes()).toISOString();
}

/**
 * Drag a plan item, draft or scheduled post (cards with data-drag) onto another day (data-day)
 * to reschedule it. Published posts aren't draggable.
 * Without a mouse: focus a card and press M (or the menu key), or long-press / right-click it,
 * to pick the new date in a "Move to…" dialog.
 */
export function CalendarDnD() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string }>();
  const [moving, setMoving] = useState<Drag | null>(null);
  const [day, setDay] = useState("");

  const move = useCallback((drag: Drag, day: string) => {
    if (!day || day === drag.from) return;
    start(async () => {
      const r = await rescheduleAction({ kind: drag.kind, id: drag.id, day, at: moveTo(drag.at, day) });
      const when = new Date(day + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: `Moved “${drag.title}” to ${when}.` });
      router.refresh();
      setTimeout(() => setNote(undefined), 4000);
    });
  }, [router]);

  // Keyboard, long-press and right-click route to the "Move to…" dialog.
  useEffect(() => {
    const openFor = (card: HTMLElement) => {
      const drag = JSON.parse(card.dataset.drag!) as Drag;
      setDay(drag.from);
      setMoving(drag);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "m" && e.key !== "M") return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const card = (e.target as HTMLElement).closest?.<HTMLElement>("[data-drag]");
      if (!card) return;
      e.preventDefault();
      openFor(card);
    };
    const onMenu = (e: MouseEvent) => {
      const card = (e.target as HTMLElement).closest?.<HTMLElement>("[data-drag]");
      if (!card) return;
      e.preventDefault();
      openFor(card);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("contextmenu", onMenu);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("contextmenu", onMenu); };
  }, []);

  useEffect(() => {
    let current: Drag | null = null;
    let over: HTMLElement | null = null;
    const mark = (el: HTMLElement | null) => {
      if (over === el) return;
      over?.classList.remove("ring-2", "ring-accent", "ring-inset", "bg-accent-soft");
      over = el;
      over?.classList.add("ring-2", "ring-accent", "ring-inset", "bg-accent-soft");
    };
    const onStart = (e: DragEvent) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>("[data-drag]");
      if (!card || !e.dataTransfer) return;
      current = JSON.parse(card.dataset.drag!) as Drag;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData(TYPE, card.dataset.drag!);
      card.classList.add("opacity-50");
    };
    const onOver = (e: DragEvent) => {
      if (!current) return;
      const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-day]");
      if (!cell) { mark(null); return; }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      mark(cell);
    };
    const onEnd = () => {
      document.querySelectorAll("[data-drag].opacity-50").forEach((el) => el.classList.remove("opacity-50"));
      mark(null);
      current = null;
    };
    const onDrop = (e: DragEvent) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-day]");
      const drag = current;
      onEnd();
      if (!cell || !drag) return;
      e.preventDefault();
      move(drag, cell.dataset.day!);
    };
    document.addEventListener("dragstart", onStart);
    document.addEventListener("dragover", onOver);
    document.addEventListener("drop", onDrop);
    document.addEventListener("dragend", onEnd);
    return () => {
      document.removeEventListener("dragstart", onStart);
      document.removeEventListener("dragover", onOver);
      document.removeEventListener("drop", onDrop);
      document.removeEventListener("dragend", onEnd);
    };
  }, [move]);

  return (
    <>
      {moving && (
        <Modal title="Move to…" label={`Move “${moving.title}” to another day`} size="sm" onClose={() => setMoving(null)}>
          <form onSubmit={(e) => { e.preventDefault(); move(moving, day); setMoving(null); }} className="space-y-4">
            <p className="text-sm text-muted">{moving.title}</p>
            <div>
              <label className="label" htmlFor="move-day">New date</label>
              <input id="move-day" type="date" required className="input" value={day} onChange={(e) => setDay(e.target.value)} />
              {moving.at && <p className="mt-1.5 text-xs text-muted">It keeps the same time of day.</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setMoving(null)}>Cancel</button>
              <button className="btn-primary" disabled={!day || day === moving.from}>Move</button>
            </div>
          </form>
        </Modal>
      )}
      {/* Always mounted so screen readers hear the result. */}
      <div role="status" aria-live="polite" className={note || pending ? `fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-semibold shadow-soft md:bottom-8 ${
        pending ? "bg-surface text-ink" : note?.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}` : "sr-only"}>
        {pending ? "Moving…" : note?.text}
      </div>
    </>
  );
}
