"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Sparkles } from "lucide-react";

/** Switches between the Studio's two tools. */
export function StudioTabs() {
  const path = usePathname();
  const tabs = [
    { href: "/studio/clips", label: "AI clip cutter", icon: Sparkles },
    { href: "/studio/editor", label: "Video editor", icon: Clapperboard },
  ];
  return (
    <div className="mb-6 inline-flex rounded-full bg-surface-2 p-1">
      {tabs.map((t) => {
        const on = path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${on ? "bg-accent text-accent-ink" : "hover:bg-lavender hover:text-lavender-ink"}`}>
            <t.icon className="h-4 w-4" /> {t.label}
          </Link>
        );
      })}
    </div>
  );
}
