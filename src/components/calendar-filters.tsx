"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { RotateCcw, SlidersHorizontal, User } from "lucide-react";
import { Modal } from "./modal";
import { Doodle } from "./doodles";
import { CAL_KINDS } from "@/lib/calendar-kinds";
import { PlatformIcon } from "./ui";

/** Filter bar for the main calendar; state lives in the URL so views can be bookmarked or shared. */
export function CalendarFilters({ platforms, campaigns }: { platforms: { id: string; name: string }[]; campaigns: { id: string; name: string; color: string }[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const shown = params.get("show")?.split(",").filter(Boolean) ?? CAL_KINDS.map((k) => k.id);
  const platform = params.get("platform") ?? "";
  const campaign = params.get("campaign") ?? "";
  const mine = params.get("mine") === "1";
  const filtered = shown.length !== CAL_KINDS.length || platform || campaign || mine;
  const active = (shown.length !== CAL_KINDS.length ? 1 : 0) + (platform ? 1 : 0) + (campaign ? 1 : 0) + (mine ? 1 : 0);
  const [sheet, setSheet] = useState(false);

  const update = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v ? p.set(k, v) : p.delete(k));
    p.delete("event");
    router.replace(`${path}?${p}`, { scroll: false });
  };
  const toggleKind = (id: string) => {
    const next = shown.includes(id) ? shown.filter((k) => k !== id) : [...shown, id];
    update({ show: next.length === CAL_KINDS.length ? null : next.join(",") || "none" });
  };

  /** idp keeps the ids unique: the controls render twice (inline on desktop, in a sheet on phones). */
  const controls = (idp: string) => (
    <>
      {CAL_KINDS.map((k) => {
        const on = shown.includes(k.id);
        return (
          <button key={k.id} type="button" aria-pressed={on} onClick={() => toggleKind(k.id)}
            className={`pill border-2 py-1 transition hover:-translate-y-0.5 ${on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted line-through decoration-1"}`}>
            <Doodle name={k.doodle} size={15} tone="none" /> {k.label}
          </button>
        );
      })}
      <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
      <label className="sr-only" htmlFor={`${idp}platform`}>Platform</label>
      <div className="relative">
        <select id={`${idp}platform`} value={platform} onChange={(e) => update({ platform: e.target.value || null })} className="input w-auto py-1.5 pr-8 pl-8 text-xs">
          <option value="">All platforms</option>
          {platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">{platform ? <PlatformIcon id={platform} size={13} /> : <Doodle name="chat" size={14} tone="none" />}</span>
      </div>
      {campaigns.length > 0 && (
        <>
          <label className="sr-only" htmlFor={`${idp}campaign`}>Campaign</label>
          <select id={`${idp}campaign`} value={campaign} onChange={(e) => update({ campaign: e.target.value || null })} className="input w-auto py-1.5 text-xs">
            <option value="">All campaigns</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </>
      )}
      <button type="button" aria-pressed={mine} onClick={() => update({ mine: mine ? null : "1" })}
        className={`pill border-2 py-1 transition hover:-translate-y-0.5 ${mine ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted"}`}>
        <User className="h-3.5 w-3.5" /> Only mine
      </button>
      {filtered && (
        <button type="button" onClick={() => update({ show: null, platform: null, campaign: null, mine: null })} className="pill py-1 text-xs text-muted hover:text-accent">
          <RotateCcw className="h-3.5 w-3.5" /> Reset
        </button>
      )}
    </>
  );

  return (
    <>
      <div className="mb-4 hidden flex-wrap items-center gap-2 md:flex">{controls("cal-")}</div>
      {/* Phones: one button, the filters in a sheet. */}
      <div className="mb-4 flex items-center gap-2 md:hidden">
        <button type="button" onClick={() => setSheet(true)} aria-haspopup="dialog" className={`pill min-h-10 border-2 px-4 ${active ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-ink"}`}>
          <SlidersHorizontal className="h-4 w-4" /> Filters{active ? ` · ${active}` : ""}
        </button>
        {filtered && (
          <button type="button" onClick={() => update({ show: null, platform: null, campaign: null, mine: null })} className="pill min-h-10 text-xs text-muted">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        )}
      </div>
      <Modal open={sheet} title="Filters" onClose={() => setSheet(false)}>
        <div className="flex flex-wrap items-center gap-2">{controls("cal-m-")}</div>
        <button type="button" className="btn-primary mt-5 w-full" onClick={() => setSheet(false)}>Done</button>
      </Modal>
    </>
  );
}
