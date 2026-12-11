"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3, BadgeCheck, CalendarDays, Clapperboard, NotebookPen, Compass, Images, Inbox, LayoutDashboard, LayoutTemplate, PenLine, Send, Settings, Users,
} from "lucide-react";
import { ZazaAvatar } from "./zaza-avatar";

const ICONS = {
  dashboard: LayoutDashboard,
  calendar: CalendarDays,
  planner: Compass,
  compose: PenLine,
  inbox: Inbox,
  approvals: BadgeCheck,
  publish: Send,
  analytics: BarChart3,
  media: Images,
  studio: Clapperboard,
  templates: LayoutTemplate,
  meetings: NotebookPen,
  team: Users,
  settings: Settings,
} as const;

export type NavIcon = keyof typeof ICONS | "zaza";

/** Is this nav item the current page? */
export function useNavActive(href: string) {
  const path = usePathname();
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

/** The icon for a nav item (Zaza gets her avatar). */
export function NavGlyph({ icon, className = "h-[18px] w-[18px]" }: { icon: NavIcon; className?: string }) {
  if (icon === "zaza") return <span className="-my-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface group-hover:animate-wiggle"><ZazaAvatar size={24} animated={false} /></span>;
  const Icon = ICONS[icon];
  return <Icon aria-hidden className={`${className} shrink-0 group-hover:animate-wiggle`} strokeWidth={2.2} />;
}

export function NavLink({ href, icon, badge, children }: { href: string; icon: NavIcon; badge?: number; children: React.ReactNode }) {
  const active = useNavActive(href);
  const label = typeof children === "string" ? children : undefined;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      // The text is hidden when the sidebar is collapsed, so name the link outright.
      aria-label={label ? `${label}${badge ? `, ${badge} waiting` : ""}` : undefined}
      title={label}
      className={`group relative flex shrink-0 items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium transition duration-200 short:py-1.5 md:group-data-[collapsed=true]/sb:justify-center md:group-data-[collapsed=true]/sb:px-0 ${
        active ? "bg-accent-strong text-accent-ink shadow-soft" : "text-ink hover:bg-lavender hover:text-lavender-ink"
      }`}
    >
      <NavGlyph icon={icon} />
      <span className="flex-1 md:group-data-[collapsed=true]/sb:hidden">{children}</span>
      {!!badge && (
        <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold animate-pop md:group-data-[collapsed=true]/sb:absolute md:group-data-[collapsed=true]/sb:-top-0.5 md:group-data-[collapsed=true]/sb:right-2 ${active ? "bg-lime text-lime-ink" : "bg-accent text-accent-ink"}`}>
          {badge}
        </span>
      )}
    </Link>
  );
}
