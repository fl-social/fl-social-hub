"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Inbox, LayoutDashboard, Menu, Plus } from "lucide-react";
import { Modal } from "./modal";
import { NavGlyph, useNavActive, type NavIcon } from "./nav-link";

export type BottomNavItem = { href: string; label: string; icon: NavIcon; badge?: number };

function Tab({ href, label, children, badge }: { href: string; label: string; children: React.ReactNode; badge?: number }) {
  const active = useNavActive(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={badge ? `${label}, ${badge} waiting` : undefined}
      className={`group relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-semibold transition ${active ? "text-accent" : "text-muted hover:text-ink"}`}
    >
      <span className={`grid h-7 w-12 place-items-center rounded-full transition ${active ? "bg-accent-soft" : ""}`}>{children}</span>
      {label}
      {!!badge && <span className="absolute top-1 right-[calc(50%-1.4rem)] grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">{badge}</span>}
    </Link>
  );
}

/**
 * Phones: a tab bar along the bottom (Home, Calendar, New post, Inbox, More). "More" opens a sheet
 * with every other page, the profile group switcher, and the profile / sign-out links.
 */
export function BottomNav({ more, canPost, switcher, profile, signOut }: {
  /** Every nav item that isn't one of the four tabs. */
  more: BottomNavItem[];
  canPost: boolean;
  switcher: React.ReactNode;
  profile: React.ReactNode;
  signOut: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  const moreBadge = more.reduce((n, i) => n + (i.badge ?? 0), 0);
  const moreActive = more.some((i) => (i.href === "/" ? path === "/" : path === i.href || path.startsWith(i.href + "/")));

  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5 px-1">
          <li><Tab href="/" label="Home"><LayoutDashboard aria-hidden className="h-5 w-5" strokeWidth={2.2} /></Tab></li>
          <li><Tab href="/calendar" label="Calendar"><CalendarDays aria-hidden className="h-5 w-5" strokeWidth={2.2} /></Tab></li>
          <li className="flex items-center justify-center">
            {canPost ? (
              <Link href="/posts/new" aria-label="New post" className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-ink">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-lime text-lime-ink shadow-soft transition active:scale-90"><Plus aria-hidden className="h-5 w-5" strokeWidth={3} /></span>
                <span className="sr-only">New post</span>
              </Link>
            ) : (
              <Tab href="/planner" label="Planner"><NavGlyph icon="planner" className="h-5 w-5" /></Tab>
            )}
          </li>
          <li><Tab href="/inbox" label="Inbox"><Inbox aria-hidden className="h-5 w-5" strokeWidth={2.2} /></Tab></li>
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label={moreBadge ? `More, ${moreBadge} waiting` : "More"}
              className={`relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-semibold transition ${moreActive ? "text-accent" : "text-muted hover:text-ink"}`}
            >
              <span className={`grid h-7 w-12 place-items-center rounded-full ${moreActive ? "bg-accent-soft" : ""}`}><Menu aria-hidden className="h-5 w-5" strokeWidth={2.2} /></span>
              More
              {!!moreBadge && <span className="absolute top-1 right-[calc(50%-1.4rem)] grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">{moreBadge}</span>}
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={open} title="More" onClose={() => setOpen(false)}>
        <div className="space-y-4">
          {switcher}
          <ul className="grid grid-cols-2 gap-2">
            {more.map((i) => <li key={i.href}><MoreLink item={i} /></li>)}
          </ul>
          <div className="space-y-2 border-t border-line pt-4">
            {profile}
            {signOut}
          </div>
        </div>
      </Modal>
    </>
  );
}

function MoreLink({ item }: { item: BottomNavItem }) {
  const active = useNavActive(item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`group flex min-h-12 items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm font-semibold transition ${active ? "bg-accent-strong text-accent-ink" : "bg-surface-2 text-ink hover:bg-lavender hover:text-lavender-ink"}`}
    >
      <NavGlyph icon={item.icon} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {!!item.badge && <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold ${active ? "bg-lime text-lime-ink" : "bg-accent text-accent-ink"}`}>{item.badge}</span>}
    </Link>
  );
}
