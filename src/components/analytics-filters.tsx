"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, Download, FileSpreadsheet, FileText, Presentation } from "lucide-react";
import { PlatformIcon } from "./ui";
import { useAssistantName } from "./assistant-name";

const PRESETS = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "365d", label: "12 months" },
];

/** Date range + platform controls for analytics. State lives in the URL so the view can be shared and exported. */
export function AnalyticsFilters({
  platforms,
  preset,
  fromIso,
  toIso,
  platform,
  compareMode,
  cFromIso,
  cToIso,
  query,
}: {
  platforms: { id: string; name: string }[];
  preset: string;
  fromIso: string;
  toIso: string;
  platform: string;
  compareMode: string;
  cFromIso?: string;
  cToIso?: string;
  /** URL params for exports and the report: exactly what's on screen. */
  query: string;
}) {
  const aiName = useAssistantName();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const [custom, setCustom] = useState(preset === "custom");
  const [from, setFrom] = useState(fromIso);
  const [to, setTo] = useState(toIso);
  const [exportOpen, setExportOpen] = useState(false);
  const [cmp, setCmp] = useState(compareMode);
  const [cFrom, setCFrom] = useState(cFromIso ?? "");
  const [cTo, setCTo] = useState(cToIso ?? "");
  useEffect(() => { setCmp(compareMode); setCFrom(cFromIso ?? ""); setCTo(cToIso ?? ""); }, [compareMode, cFromIso, cToIso]);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => { setFrom(fromIso); setTo(toIso); }, [fromIso, toIso]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node)) setExportOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const update = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v ? p.set(k, v) : p.delete(k));
    router.replace(`${path}?${p}`, { scroll: false });
  };
  const q = query;
  const chooseCompare = (v: string) => {
    setCmp(v);
    if (v !== "custom") update({ cmp: v === "prev" ? null : v, cfrom: null, cto: null });
    else if (cFrom && cTo) update({ cmp: "custom", cfrom: cFrom, cto: cTo });
  };

  return (
    <div className="mb-8 flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface p-1">
        {PRESETS.map((p) => {
          const on = !custom && preset === p.id;
          return (
            <button key={p.id} type="button" aria-pressed={on} onClick={() => { setCustom(false); update({ range: p.id === "30d" ? null : p.id, from: null, to: null }); }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${on ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>
              {p.label}
            </button>
          );
        })}
        <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${custom ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>
          <CalendarRange className="h-3.5 w-3.5" /> Custom
        </button>
      </div>

      {custom && (
        <form className="flex flex-wrap items-center gap-2 animate-pop" onSubmit={(e) => { e.preventDefault(); if (from && to && from <= to) update({ from, to, range: null }); }}>
          <label className="sr-only" htmlFor="an-from">From</label>
          <input id="an-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="input w-auto py-1.5 text-xs" />
          <span className="text-xs text-muted">to</span>
          <label className="sr-only" htmlFor="an-to">To</label>
          <input id="an-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="input w-auto py-1.5 text-xs" />
          <button className="btn-primary py-1.5 text-xs" disabled={!from || !to || from > to}>Apply</button>
        </form>
      )}

      <div className="relative">
        <label className="sr-only" htmlFor="an-platform">Platform</label>
        <select id="an-platform" value={platform} onChange={(e) => update({ platform: e.target.value || null })} className="input w-auto py-1.5 pr-8 pl-8 text-xs">
          <option value="">All platforms</option>
          {platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
          {platform ? <PlatformIcon id={platform} size={13} /> : <span className="block h-2.5 w-2.5 rounded-full bg-accent" />}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-full border border-dashed border-line py-1 pr-1 pl-3">
        <label htmlFor="an-cmp" className="text-xs font-semibold text-muted">Compare with</label>
        <select id="an-cmp" value={cmp} onChange={(e) => chooseCompare(e.target.value)} className="input w-auto rounded-full py-1 text-xs">
          <option value="prev">Previous period</option>
          <option value="year">Same dates last year</option>
          <option value="custom">Another date range…</option>
          <option value="off">Nothing</option>
        </select>
        {cmp === "custom" && (
          <form className="flex flex-wrap items-center gap-1.5 animate-pop" onSubmit={(e) => { e.preventDefault(); if (cFrom && cTo && cFrom <= cTo) update({ cmp: "custom", cfrom: cFrom, cto: cTo }); }}>
            <label className="sr-only" htmlFor="an-cfrom">Compare from</label>
            <input id="an-cfrom" type="date" value={cFrom} max={cTo || undefined} onChange={(e) => setCFrom(e.target.value)} className="input w-auto py-1 text-xs" />
            <span className="text-xs text-muted">to</span>
            <label className="sr-only" htmlFor="an-cto">Compare to</label>
            <input id="an-cto" type="date" value={cTo} min={cFrom || undefined} onChange={(e) => setCTo(e.target.value)} className="input w-auto py-1 text-xs" />
            <button className="btn-primary py-1 text-xs" disabled={!cFrom || !cTo || cFrom > cTo}>Compare</button>
          </form>
        )}
      </div>

      <div ref={menu} className="relative ml-auto">
        <button type="button" onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen} className="btn-lime py-1.5 text-xs">
          <Download className="h-4 w-4" /> Export
        </button>
        {exportOpen && (
          <div className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-3xl border border-line bg-surface p-1.5 shadow-2xl animate-pop">
            <a href={`/report/analytics?${q}`} target="_blank" rel="noreferrer" onClick={() => setExportOpen(false)} className="flex items-start gap-3 rounded-2xl p-3 hover:bg-surface-2">
              <Presentation className="mt-0.5 h-5 w-5 text-accent" />
              <span><span className="block text-sm font-semibold">PDF report</span><span className="block text-xs text-muted">Presentation-style, with charts, {aiName}&apos;s insights and your notes</span></span>
            </a>
            <a href={`/api/analytics/export?format=xlsx&${q}`} onClick={() => setExportOpen(false)} className="flex items-start gap-3 rounded-2xl p-3 hover:bg-surface-2">
              <FileSpreadsheet className="mt-0.5 h-5 w-5 text-ok" />
              <span><span className="block text-sm font-semibold">Excel</span><span className="block text-xs text-muted">Summary, platforms, trend and every post, one sheet each</span></span>
            </a>
            <a href={`/api/analytics/export?format=csv&${q}`} onClick={() => setExportOpen(false)} className="flex items-start gap-3 rounded-2xl p-3 hover:bg-surface-2">
              <FileText className="mt-0.5 h-5 w-5 text-muted" />
              <span><span className="block text-sm font-semibold">CSV</span><span className="block text-xs text-muted">Every post in the period, for any spreadsheet</span></span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
