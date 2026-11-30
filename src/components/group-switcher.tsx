"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronsUpDown, Layers, Settings2 } from "lucide-react";
import { setActiveGroupAction } from "@/app/group-actions";

type G = { id: string; name: string; color: string };

export function GroupSwitcher({ groups, active, canManage }: { groups: G[]; active: string; canManage: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const current = groups.find((g) => g.id === active);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  const pick = (id: string) => {
    setOpen(false);
    start(() => setActiveGroupAction(id));
  };

  const single = groups.length === 1;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => !single && setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={current?.name ?? "All groups"}
        className={`flex w-full items-center gap-2.5 rounded-2xl border-2 bg-surface px-3 py-2 text-left transition md:group-data-[collapsed=true]/sb:justify-center md:group-data-[collapsed=true]/sb:px-0 ${open ? "border-accent" : "border-line hover:border-accent/50"} ${pending ? "opacity-60" : ""}`}
      >
        {current ? (
          <span className="h-5 w-5 shrink-0 rounded-full ring-2 ring-surface" style={{ background: current.color }} />
        ) : (
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lavender text-lavender-ink"><Layers className="h-3 w-3" /></span>
        )}
        <span className="min-w-0 flex-1 md:group-data-[collapsed=true]/sb:hidden">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-muted">Profile group</span>
          <span className="block truncate text-sm font-semibold">{current?.name ?? "All groups"}</span>
        </span>
        {!single && <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted md:group-data-[collapsed=true]/sb:hidden" />}
      </button>

      {open && (
        <div role="listbox" className="absolute left-0 z-50 mt-2 w-full min-w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-xl animate-pop">
          <button role="option" aria-selected={active === "all"} onClick={() => pick("all")} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-surface-2">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-lavender text-lavender-ink"><Layers className="h-3 w-3" /></span>
            All groups
            {active === "all" && <Check className="ml-auto h-4 w-4 text-accent" />}
          </button>
          <div className="my-1 h-px bg-line" />
          {groups.map((g) => (
            <button key={g.id} role="option" aria-selected={active === g.id} onClick={() => pick(g.id)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-surface-2">
              <span className="h-5 w-5 shrink-0 rounded-full" style={{ background: g.color }} />
              <span className="truncate">{g.name}</span>
              {active === g.id && <Check className="ml-auto h-4 w-4 shrink-0 text-accent" />}
            </button>
          ))}
          {canManage && (
            <>
              <div className="my-1 h-px bg-line" />
              <Link href="/groups" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-ink">
                <Settings2 className="h-4 w-4" /> Manage groups
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
