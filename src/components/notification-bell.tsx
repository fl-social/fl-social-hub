"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Settings2 } from "lucide-react";
import { markReadAction } from "@/app/me-actions";
import type { AppNotification, NotificationType } from "@/lib/types";
import { Doodle, type DoodleName } from "./doodles";

const ICON: Record<NotificationType, DoodleName> = {
  approval_needed: "hourglass",
  post_reviewed: "check",
  assigned: "compass",
  due_soon: "alarm",
  event_soon: "party",
  publish_failed: "rocket",
  channel_disconnected: "key",
};

function ago(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function NotificationBell({ items }: { items: AppNotification[] }) {
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const unread = items.filter((n) => !n.read).length;

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className={`relative grid h-9 w-9 place-items-center rounded-full transition hover:bg-surface-2 ${unread ? "text-accent" : "text-muted"}`}
      >
        <Bell className={`h-[18px] w-[18px] ${unread ? "animate-wiggle" : ""}`} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink animate-pop">{unread > 9 ? "9+" : unread}</span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl animate-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="font-display text-lg font-bold">Notifications</span>
            <span className="flex items-center gap-1">
              {unread > 0 && (
                <button onClick={() => start(async () => { await markReadAction(); router.refresh(); })} className="pill py-1 text-xs text-accent hover:bg-accent-soft">
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
              <Link href="/me" onClick={() => setOpen(false)} aria-label="Notification settings" title="Notification settings" className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface-2"><Settings2 className="h-4 w-4" /></Link>
            </span>
          </div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center p-8 text-center text-sm text-muted">
              <Doodle name="sprout" size={48} tone="lavender" className="mb-2" />
              You&apos;re all caught up.
            </div>
          ) : (
            <ul className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.link ?? "/"}
                    onClick={() => { setOpen(false); if (!n.read) start(() => markReadAction([n.id])); }}
                    className={`flex gap-3 px-4 py-3 transition hover:bg-surface-2 ${n.read ? "" : "bg-accent-soft/50"}`}
                  >
                    <Doodle name={ICON[n.type]} size={30} tone={n.read ? "none" : "lime"} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug">{n.title}</span>
                      {n.body && <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>}
                      <span className="mt-0.5 block text-[11px] text-muted">{ago(n.createdAt)}</span>
                    </span>
                    {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
