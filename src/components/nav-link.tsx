"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, badge, children }: { href: string; badge?: number; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      className={`flex shrink-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition ${
        active ? "bg-accent-soft font-medium text-accent" : "text-ink hover:bg-surface-2"
      }`}
    >
      {children}
      {!!badge && <span className="rounded-full bg-accent px-1.5 text-xs text-accent-ink">{badge}</span>}
    </Link>
  );
}
