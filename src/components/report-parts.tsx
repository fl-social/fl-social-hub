"use client";

import { Fragment, useEffect, useState } from "react";
import { ArrowLeft, Printer, RefreshCw, Sparkles } from "lucide-react";

const load = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

export function ReportToolbar({ backHref }: { backHref: string }) {
  return (
    <div className="no-print sticky top-0 z-30 mb-6 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-[297mm] flex-wrap items-center gap-3 px-4 py-3">
        <a href={backHref} className="btn-ghost py-1.5 text-xs"><ArrowLeft className="h-4 w-4" /> Back to analytics</a>
        <p className="flex-1 text-xs text-muted">
          Click any text marked <span className="rounded bg-lime px-1 font-semibold text-lime-ink">editable</span> to change it. Then Save as PDF and pick &ldquo;Save as PDF&rdquo; as the printer.
        </p>
        <button onClick={() => window.print()} className="btn-primary py-1.5 text-xs"><Printer className="h-4 w-4" /> Save as PDF</button>
      </div>
    </div>
  );
}

/** Plain text that can be edited in place before printing; remembered in this browser. */
export function Editable({ id, initial, className = "", multiline }: { id: string; initial: string; className?: string; multiline?: boolean }) {
  const [text, setText] = useState(initial);
  useEffect(() => { const v = load(`report:${id}`); if (v) setText(v); }, [id]);
  return (
    <div
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={multiline}
      onBlur={(e) => { const v = (e.currentTarget as HTMLDivElement).innerText; save(`report:${id}`, v); }}
      className={`whitespace-pre-wrap rounded-lg outline-2 outline-offset-4 outline-dashed outline-transparent transition hover:outline-lime focus:outline-accent ${className}`}
    >
      {text}
    </div>
  );
}

function Bold({ s }: { s: string }) {
  return <>{s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** The assistant writes 4–6 insights from the same data as the report; editable afterwards. */
export function ZazaInsights({ context, enabled, storageKey, name = "Assistant" }: { context: Record<string, string>; enabled: boolean; storageKey: string; name?: string }) {
  const [points, setPoints] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function generate() {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch("/api/zaza", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: { ...context, insights: "1" },
          messages: [{ role: "user", content: "Write 5 short, specific insights for a leadership report about this period. One per line, each starting with \"- \". Put the key number in **bold**. End with one practical recommendation line starting with \"- Next: \". No intro or outro." }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `${name} couldn't write insights just now.`);
      const lines = String(data.reply).split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean).slice(0, 7);
      setPoints(lines);
      save(storageKey, JSON.stringify(lines));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const saved = load(storageKey);
    if (saved) { try { setPoints(JSON.parse(saved)); return; } catch { /* ignore */ } }
    if (enabled) generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, enabled]);

  if (!enabled) return <p className="text-sm text-muted">{name}&apos;s insights appear here once the AI key is added. You can write your own notes on the next page.</p>;

  return (
    <div>
      {busy && points.length === 0 && (
        <div className="space-y-3" aria-label={`${name} is writing insights`}>
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-5 animate-pulse rounded-full bg-surface-2" style={{ width: `${90 - i * 12}%` }} />)}
        </div>
      )}
      {error && <p className="no-print rounded-2xl bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}
      <ol className="space-y-3">
        {points.map((p, i) => {
          const next = p.toLowerCase().startsWith("next:");
          return (
            <li key={i} className={`flex gap-3 rounded-2xl p-3 text-[15px] leading-snug ${next ? "bg-lime text-lime-ink" : "bg-surface-2"}`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${next ? "bg-surface text-ink" : "bg-accent text-accent-ink"}`}>{next ? "→" : i + 1}</span>
              <span contentEditable suppressContentEditableWarning className="outline-none"><Bold s={next ? p.replace(/^next:\s*/i, "Next: ") : p} /></span>
            </li>
          );
        })}
      </ol>
      {points.length > 0 && (
        <button onClick={generate} disabled={busy} className="no-print mt-3 pill py-1 text-xs text-accent hover:bg-accent-soft disabled:opacity-50">
          {busy ? <Sparkles className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Ask {name} again
        </button>
      )}
    </div>
  );
}
