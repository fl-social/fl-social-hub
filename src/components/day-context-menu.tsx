"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Doodle } from "./doodles";

/**
 * Right-click (or long-press on touch) any calendar day marked with data-day="YYYY-MM-DD"
 * to start a plan item, a draft or a scheduled post for that date.
 */
export function DayContextMenu({ canPlan, canPost }: { canPlan: boolean; canPost: boolean }) {
  const [menu, setMenu] = useState<{ day: string; x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canPlan && !canPost) return;
    const open = (e: MouseEvent) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-day]");
      // Keep the browser's own menu on links and posts inside the day.
      if (!cell || (e.target as HTMLElement).closest("a, button, summary")) return;
      e.preventDefault();
      const w = 190, h = 150;
      setMenu({ day: cell.dataset.day!, x: Math.min(e.clientX, window.innerWidth - w - 8), y: Math.min(e.clientY, window.innerHeight - h - 8) });
    };
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof MouseEvent && ref.current?.contains(e.target as Node)) return;
      setMenu(null);
    };
    document.addEventListener("contextmenu", open);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("contextmenu", open);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [canPlan, canPost]);

  if (!menu) return null;
  const label = new Date(menu.day + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return (
    <div ref={ref} role="menu" aria-label={`Add on ${label}`} style={{ left: menu.x, top: menu.y }}
      className="fixed z-50 w-[190px] rounded-2xl border border-line bg-surface p-1.5 text-xs shadow-soft animate-pop">
      <div className="px-2.5 pb-1 pt-1 text-[11px] font-semibold text-muted">Add on {label}</div>
      {canPlan && <Link role="menuitem" href={`/planner?new=1&date=${menu.day}`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="compass" size={14} tone="none" /> Plan item</Link>}
      {canPost && <Link role="menuitem" href={`/posts/new?date=${menu.day}`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="pencil" size={14} tone="none" /> Draft post</Link>}
      {canPost && <Link role="menuitem" href={`/posts/new?date=${menu.day}&mode=schedule`} className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-semibold hover:bg-surface-2"><Doodle name="clock" size={14} tone="none" /> Scheduled post</Link>}
    </div>
  );
}
