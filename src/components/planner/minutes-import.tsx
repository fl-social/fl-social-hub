"use client";

import { displayName } from "@/lib/member-name";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Sparkles, Wand2 } from "lucide-react";
import { PLAN_PLATFORMS as PLATFORMS } from "@/lib/platforms";
import type { Campaign, Member } from "@/lib/types";
import { addPlanItemsAction } from "@/app/planner-actions";
import { Flower, PlatformIcon, Sparkle } from "../ui";
import { Doodle } from "../doodles";
import { toKey } from "./shared";

type Suggestion = {
  keep: boolean;
  title: string;
  notes?: string;
  platforms: string[];
  publishDate?: string;
  dueDate?: string;
  assignee?: string;
  assigneeHint?: string;
};

function matchMember(members: Member[], hint?: string) {
  if (!hint) return undefined;
  const h = hint.toLowerCase();
  return members.find((m) => m.email.toLowerCase() === h || (m.name && m.name.toLowerCase().includes(h)) || (m.name && h.includes(m.name.toLowerCase().split(" ")[0])))?.id;
}

export function MinutesImport({ campaigns, members, aiEnabled }: { campaigns: Campaign[]; members: Member[]; aiEnabled: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [campaignId, setCampaignId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string>();
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [saving, startSave] = useTransition();

  async function read() {
    setError(undefined);
    setReading(true);
    try {
      const fd = new FormData();
      if (file) fd.append("file", file);
      fd.append("text", text);
      fd.append("campaignId", campaignId);
      fd.append("today", toKey(new Date()));
      const res = await fetch("/api/planner/minutes", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      setSuggestions((data.items as Suggestion[]).map((s) => ({ ...s, keep: true, assignee: matchMember(members, s.assigneeHint) })));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }

  const update = (i: number, patch: Partial<Suggestion>) => setSuggestions((list) => list!.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const chosen = suggestions?.filter((s) => s.keep) ?? [];

  const save = () =>
    startSave(async () => {
      const res = await addPlanItemsAction(
        chosen.map((s) => ({
          title: s.title, notes: [s.notes, s.assigneeHint && !s.assignee ? `Owner mentioned: ${s.assigneeHint}` : ""].filter(Boolean).join("\n"),
          platforms: s.platforms, publishDate: s.publishDate ?? "", dueDate: s.dueDate ?? "", assignee: s.assignee ?? "", campaignId, status: "planned",
        })),
        "minutes",
      );
      if (res.error) setError(res.error);
      else router.push("/planner");
    });

  if (!aiEnabled) {
    return (
      <div className="card relative overflow-hidden p-8 text-center">
        <Flower className="absolute -right-8 -top-8 h-32 w-32 text-lavender animate-spin-slow" />
        <div className="relative mx-auto max-w-lg">
          <Doodle name="key" size={56} className="mx-auto mb-3 animate-float" />
          <h2 className="text-2xl font-extrabold">One quick setup step</h2>
          <p className="mt-2 text-sm text-muted">
            Reading minutes uses Google&apos;s Gemini AI, which has a free tier (no card). An admin creates a free key at
            aistudio.google.com and adds it to the app as <code className="rounded bg-surface-2 px-1">GEMINI_API_KEY</code>.
            Until then, you can still plan everything by hand on the Planner page.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!suggestions && (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <div>
              <label className="label" htmlFor="mi-campaign">Add to campaign</label>
              <select id="mi-campaign" className="input" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                <option value="">No campaign</option>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}
              className={`relative flex min-h-48 flex-col items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed p-6 text-center transition ${drag ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}
            >
              <Sparkle className="absolute right-5 top-5 h-5 w-5 text-lime animate-twinkle" />
              <FileUp className="mb-2 h-8 w-8 text-accent animate-float" />
              {file ? (
                <>
                  <div className="font-semibold">{file.name}</div>
                  <button className="mt-1 text-xs text-accent hover:underline" onClick={() => setFile(null)}>Remove</button>
                </>
              ) : (
                <>
                  <div className="font-semibold">Drop the minutes here</div>
                  <div className="mb-3 text-xs text-muted">Word (.docx), PDF or text file</div>
                  <button className="btn-ghost" onClick={() => fileRef.current?.click()}>Choose file</button>
                </>
              )}
              <input ref={fileRef} type="file" accept=".docx,.pdf,.txt,.md,text/plain,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
          </div>
          <div className="flex flex-col">
            <label className="label" htmlFor="mi-text">…or paste them</label>
            <textarea
              id="mi-text"
              className="input min-h-56 flex-1 resize-y"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"e.g.\n- Christmas Convention 18–20 Dec\n- Promo video out next Sunday on YouTube & IG (Kofi)\n- Daily countdown reels from 10 Dec\n- Testimony clips after each night"}
            />
          </div>
        </div>
      )}

      {error && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {!suggestions ? (
        <button onClick={read} disabled={reading || (!file && !text.trim())} className="btn-primary px-6 py-3 text-base">
          {reading ? <><Wand2 className="h-5 w-5 animate-wiggle" /> Reading the minutes…</> : <><Sparkles className="h-5 w-5" /> Create plan from minutes</>}
        </button>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {suggestions.length === 0 ? "No content items were found in those minutes." : `Found ${suggestions.length} item${suggestions.length === 1 ? "" : "s"}. Untick anything you don't want and fix any details, then add them.`}
            </p>
            <button onClick={() => setSuggestions(null)} className="btn-ghost">Start over</button>
          </div>
          <ul className="stagger space-y-3">
            {suggestions.map((s, i) => (
              <li key={i} className={`card p-4 transition ${s.keep ? "" : "opacity-50"}`}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={s.keep} onChange={(e) => update(i, { keep: e.target.checked })} className="mt-3 h-5 w-5 accent-[var(--accent)]" aria-label={`Keep ${s.title}`} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <input className="input font-semibold" value={s.title} onChange={(e) => update(i, { title: e.target.value })} aria-label="Title" />
                    <div className="grid gap-2 sm:grid-cols-3">
                      <label className="text-xs text-muted">Publish<input type="date" className="input mt-1" value={s.publishDate ?? ""} onChange={(e) => update(i, { publishDate: e.target.value })} /></label>
                      <label className="text-xs text-muted">Due<input type="date" className="input mt-1" value={s.dueDate ?? ""} onChange={(e) => update(i, { dueDate: e.target.value })} /></label>
                      <label className="text-xs text-muted">Assignee
                        <select className="input mt-1" value={s.assignee ?? ""} onChange={(e) => update(i, { assignee: e.target.value })}>
                          <option value="">{s.assigneeHint ? `Unmatched: ${s.assigneeHint}` : "Unassigned"}</option>
                          {members.map((m) => <option key={m.id} value={m.id}>{displayName(m)}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {PLATFORMS.map((p) => {
                        const on = s.platforms.includes(p.id);
                        return (
                          <button key={p.id} type="button" aria-pressed={on}
                            onClick={() => update(i, { platforms: on ? s.platforms.filter((x) => x !== p.id) : [...s.platforms, p.id] })}
                            className={`pill border py-1 transition ${on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted"}`}>
                            <PlatformIcon id={p.id} size={12} /> {p.name}
                          </button>
                        );
                      })}
                    </div>
                    {s.notes && <p className="rounded-xl bg-surface-2 p-2.5 text-xs text-muted">{s.notes}</p>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {suggestions.length > 0 && (
            <button onClick={save} disabled={saving || chosen.length === 0} className="btn-lime px-6 py-3 text-base">
              {saving ? "Adding…" : `Add ${chosen.length} item${chosen.length === 1 ? "" : "s"} to the plan`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
