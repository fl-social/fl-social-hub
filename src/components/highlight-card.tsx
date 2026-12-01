"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { Highlight } from "@/lib/highlights";
import { PlatformIcon, Sparkle } from "./ui";

/** "Highlight of the week": a different highlight leads each day; arrows flip through the rest. */
export function HighlightCard({ items, start }: { items: Highlight[]; start: number }) {
  const [i, setI] = useState(start);
  if (!items.length) return null;
  const h = items[((i % items.length) + items.length) % items.length];
  const go = (d: number) => setI((x) => x + d);
  const dark = h.kind === "milestone" || h.kind === "top-video" || h.kind === "conversation";
  const ink = dark ? "text-white" : "text-[#1e1b2e]";
  const Cta = h.href ? (h.external ? "a" : Link) : null;

  return (
    <section aria-roledescription="carousel" aria-label="Highlight of the week" className="relative mb-6">
      <div key={h.kind + i} className={`relative overflow-hidden rounded-[2rem] bg-gradient-to-br ${h.tone} ${ink} shadow-soft animate-pop`}>
        {/* playful decoration */}
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/20 blur-2xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-16 left-1/3 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <Sparkle className="absolute right-6 top-6 h-6 w-6 animate-twinkle opacity-80" />

        <div className={`relative grid gap-5 p-6 sm:p-8 ${h.image ? "md:grid-cols-[1.3fr_1fr]" : ""}`}>
          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider opacity-90">
              <span className="rounded-full bg-white/30 px-3 py-1 backdrop-blur">Highlight of the week</span>
              <span className="rounded-full bg-black/10 px-3 py-1">{h.emoji} {h.label}</span>
            </div>
            <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight sm:text-4xl">{h.headline}</h2>

            {h.quote ? (
              <blockquote className="mt-4 rounded-3xl bg-white/25 p-5 backdrop-blur">
                <p className="font-display text-xl leading-snug sm:text-2xl">“{h.quote.text}”</p>
                <footer className="mt-3 flex items-center gap-2 text-sm font-semibold opacity-90">
                  {h.platform && <span className="grid h-6 w-6 place-items-center rounded-full bg-white/70"><PlatformIcon id={h.platform} size={13} /></span>}
                  {h.quote.author}{h.text ? <span className="font-normal opacity-80"> · {h.text}</span> : null}
                </footer>
              </blockquote>
            ) : (
              h.text && <p className="mt-3 max-w-xl text-base leading-relaxed opacity-90 sm:text-lg">{h.text}</p>
            )}

            {(h.account || h.date) && !h.quote && (
              <div className="mt-3 flex items-center gap-2 text-sm font-semibold opacity-85">
                {h.platform && <span className="grid h-6 w-6 place-items-center rounded-full bg-white/70"><PlatformIcon id={h.platform} size={13} /></span>}
                {h.account}{h.date && <span className="font-normal"> · {new Date(h.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>}
              </div>
            )}

            {h.stats.length > 0 && (
              <dl className="mt-5 flex flex-wrap gap-2">
                {h.stats.map((s) => (
                  <div key={s.label} className="rounded-2xl bg-white/25 px-4 py-2 backdrop-blur">
                    <dd className="font-display text-2xl font-extrabold tabular-nums leading-none">{s.value}</dd>
                    <dt className="mt-1 max-w-[9rem] truncate text-[11px] font-semibold uppercase tracking-wide opacity-80">{s.label}</dt>
                  </div>
                ))}
              </dl>
            )}

            <div className="mt-auto flex flex-wrap items-center gap-3 pt-6">
              {Cta && h.href && (
                <Cta href={h.href} {...(h.external ? { target: "_blank", rel: "noreferrer" } : {})}
                  className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-bold transition hover:-translate-y-0.5 ${dark ? "bg-white text-[#1e1b2e]" : "bg-[#1e1b2e] text-white"}`}>
                  {h.cta ?? "Open"} <ArrowUpRight className="h-4 w-4" />
                </Cta>
              )}
              {items.length > 1 && (
                <div className="ml-auto flex items-center gap-2">
                  <button type="button" onClick={() => go(-1)} aria-label="Previous highlight" className="grid h-9 w-9 place-items-center rounded-full bg-white/30 transition hover:bg-white/50"><ChevronLeft className="h-4 w-4" /></button>
                  <div className="flex gap-1.5" aria-hidden>
                    {items.map((x, n) => (
                      <span key={x.kind + n} className={`h-2 rounded-full transition-all ${n === ((i % items.length) + items.length) % items.length ? "w-5 bg-current" : "w-2 bg-current opacity-35"}`} />
                    ))}
                  </div>
                  <button type="button" onClick={() => go(1)} aria-label="Next highlight" className="grid h-9 w-9 place-items-center rounded-full bg-white/30 transition hover:bg-white/50"><ChevronRight className="h-4 w-4" /></button>
                </div>
              )}
            </div>
          </div>

          {h.image && (
            <div className="relative mx-auto w-full max-w-sm">
              <div className="absolute inset-0 translate-x-3 translate-y-3 rotate-3 rounded-[1.75rem] bg-white/30" aria-hidden />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={h.image} alt="" referrerPolicy="no-referrer" className="relative aspect-[4/5] w-full -rotate-2 rounded-[1.75rem] border-4 border-white/80 object-cover shadow-2xl transition duration-500 hover:rotate-0" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
