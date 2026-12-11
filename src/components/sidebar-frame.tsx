"use client";

import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { SIDEBAR_COOKIE } from "@/lib/sidebar";

/** Desktop sidebar that can collapse to an icon rail. The choice is remembered in a cookie. */
export function SidebarFrame({ initialCollapsed, children }: { initialCollapsed: boolean; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <aside
      data-collapsed={collapsed}
      className={`group/sb sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur transition-[width] duration-300 md:flex md:h-dvh md:shrink-0 md:flex-col md:border-r md:border-b-0 ${collapsed ? "md:w-[84px]" : "md:w-64"}`}
    >
      {children}
      <button
        onClick={toggle}
        aria-label={collapsed ? "Expand menu" : "Collapse menu"}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand menu" : "Collapse menu"}
        className="absolute top-7 -right-3.5 z-40 hidden h-7 w-7 place-items-center rounded-full border border-line bg-surface text-muted shadow-soft transition hover:scale-110 hover:text-accent md:grid pointer-coarse:top-6 pointer-coarse:-right-5 pointer-coarse:h-10 pointer-coarse:w-10"
      >
        {collapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
      </button>
    </aside>
  );
}
