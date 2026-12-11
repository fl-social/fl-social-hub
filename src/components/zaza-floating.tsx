"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Maximize2, X } from "lucide-react";
import { ZazaAvatar } from "./zaza-avatar";
import { ZazaChat } from "./zaza-chat";
import { useAssistantName } from "./assistant-name";

/** Floating assistant button on every page (except its own tab); opens a chat panel. */
export function ZazaFloating({ enabled }: { enabled: boolean }) {
  const aiName = useAssistantName();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);
  if (path.startsWith("/zaza")) return null;

  return (
    <>
      {open && (
        <div role="dialog" aria-label={`Chat with ${aiName}`} className="fixed inset-x-3 bottom-[calc(10rem+env(safe-area-inset-bottom))] z-50 flex h-[min(36rem,calc(100dvh-14rem-env(safe-area-inset-bottom)))] flex-col overflow-hidden rounded-[2rem] border border-line bg-surface shadow-2xl animate-pop sm:inset-x-auto sm:right-6 sm:w-[25rem] md:bottom-24 md:h-[min(36rem,calc(100dvh-8rem))]">
          <div className="flex items-center gap-3 border-b border-line bg-lavender px-4 py-3 text-lavender-ink">
            <ZazaAvatar size={36} />
            <div className="flex-1">
              <div className="font-display font-bold">{aiName}</div>
              <div className="text-xs opacity-80">Your Tables assistant</div>
            </div>
            <Link href="/zaza" aria-label="Open full screen" title="Open full screen" className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface/60"><Maximize2 className="h-4 w-4" /></Link>
            <button onClick={() => setOpen(false)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full transition hover:rotate-90 hover:bg-surface/60"><X className="h-4 w-4" /></button>
          </div>
          <div className="min-h-0 flex-1"><ZazaChat compact enabled={enabled} /></div>
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? `Close ${aiName}` : `Ask ${aiName}`}
        aria-expanded={open}
        title={`Ask ${aiName}`}
        className="group fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 grid h-14 w-14 md:right-5 md:h-16 md:w-16 place-items-center rounded-full border-2 border-line bg-surface shadow-soft transition hover:-translate-y-1 hover:rotate-[-6deg] active:scale-90 md:bottom-6"
      >
        <ZazaAvatar size={42} />
        {!open && <span className="pointer-events-none absolute -top-9 right-0 hidden whitespace-nowrap rounded-full bg-ink px-3 py-1 text-xs font-semibold text-bg opacity-0 transition group-hover:opacity-100 md:block">Ask {aiName}</span>}
      </button>
    </>
  );
}
