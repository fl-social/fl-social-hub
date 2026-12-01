"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { rescheduleAction } from "@/app/calendar-actions";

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
 */
export function CalendarDnD() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string }>();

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
      const day = cell.dataset.day!;
      if (day === drag.from) return;
      start(async () => {
        const r = await rescheduleAction({ kind: drag.kind, id: drag.id, day, at: moveTo(drag.at, day) });
        const when = new Date(day + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
        setNote(r.error ? { ok: false, text: r.error } : { ok: true, text: `Moved “${drag.title}” to ${when}.` });
        router.refresh();
        setTimeout(() => setNote(undefined), 4000);
      });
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
  }, [router]);

  if (!note && !pending) return null;
  return (
    <div role="status" className={`fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-semibold shadow-soft md:bottom-8 ${
      pending ? "bg-surface text-ink" : note?.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"}`}>
      {pending ? "Moving…" : note?.text}
    </div>
  );
}
