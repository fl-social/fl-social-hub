"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { applyZazaProposalAction } from "@/app/zaza-actions";
import { PLAN_PLATFORMS, PLATFORMS } from "@/lib/platforms";
import { Doodle, type DoodleName } from "./doodles";
import { PlatformIcon } from "./ui";

export type Proposal = {
  type: "plan" | "draft" | "schedule";
  title: string;
  caption?: string;
  notes?: string;
  platforms?: string[];
  date?: string;
  time?: string;
  dueDate?: string;
  assignee?: string;
  campaign?: string;
  /** Set once the person has acted on it. */
  state?: "created" | "skipped";
  href?: string;
  label?: string;
};

const META: Record<Proposal["type"], { label: string; doodle: DoodleName; cta: string; cls: string }> = {
  plan: { label: "Plan item", doodle: "compass", cta: "Add to planner", cls: "bg-lavender text-lavender-ink" },
  draft: { label: "Draft post", doodle: "pencil", cta: "Save draft", cls: "bg-surface-2 text-ink" },
  schedule: { label: "Scheduled post", doodle: "clock", cta: "Schedule it", cls: "bg-accent text-accent-ink" },
};

/** Pull Zaza's ```zaza-actions``` block out of a reply. */
export function splitProposals(reply: string): { text: string; proposals: Proposal[] } {
  const m = reply.match(/```zaza-actions\s*([\s\S]*?)```/);
  if (!m) return { text: reply, proposals: [] };
  try {
    const raw = JSON.parse(m[1]);
    const list = (Array.isArray(raw) ? raw : [raw])
      .filter((p) => p && ["plan", "draft", "schedule"].includes(p.type) && typeof p.title === "string")
      .slice(0, 10)
      .map((p) => ({ ...p, platforms: Array.isArray(p.platforms) ? p.platforms.filter((x: unknown) => typeof x === "string") : [] })) as Proposal[];
    return { text: reply.replace(m[0], "").trim(), proposals: list };
  } catch {
    return { text: reply.replace(m[0], "").trim(), proposals: [] };
  }
}

function Card({ p, onChange }: { p: Proposal; onChange: (p: Proposal) => void }) {
  const [draft, setDraft] = useState(p);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const meta = META[p.type];
  const options = p.type === "plan" ? PLAN_PLATFORMS : PLATFORMS;
  const set = (patch: Partial<Proposal>) => setDraft((d) => ({ ...d, ...patch }));

  if (p.state === "skipped") return null;
  if (p.state === "created")
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-ok/30 bg-ok-soft px-3 py-2 text-sm text-ok animate-pop">
        <Check className="h-4 w-4 shrink-0" /> <span className="min-w-0 flex-1 truncate"><strong>{p.title}</strong> created</span>
        {p.href && <Link href={p.href} className="shrink-0 text-xs font-semibold underline">{p.label ?? "Open"}</Link>}
      </div>
    );

  const create = () =>
    start(async () => {
      setError(undefined);
      const scheduledAt = draft.type === "schedule" && draft.date ? new Date(`${draft.date}T${draft.time || "10:00"}`).toISOString() : undefined;
      const r = await applyZazaProposalAction({ ...draft, platforms: draft.platforms ?? [], scheduledAt });
      if (r.error) setError(r.error);
      else onChange({ ...draft, state: "created", href: r.href, label: r.label });
    });

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft animate-pop">
      <div className={`flex items-center gap-2 px-3 py-1.5 text-xs font-bold ${meta.cls}`}>
        <Doodle name={meta.doodle} size={16} tone="none" /> {meta.label}
        <button type="button" onClick={() => onChange({ ...p, state: "skipped" })} aria-label="Skip this suggestion" className="ml-auto grid h-6 w-6 place-items-center rounded-full opacity-70 hover:bg-black/10 hover:opacity-100">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="space-y-2 p-3 text-sm">
        <input value={draft.title} onChange={(e) => set({ title: e.target.value })} aria-label="Title" className="input py-1.5 font-semibold" />
        {p.type !== "plan" && (
          <textarea value={draft.caption ?? ""} onChange={(e) => set({ caption: e.target.value })} aria-label="Caption" rows={3} placeholder="Caption" className="input resize-y py-1.5 text-sm" />
        )}
        {p.type === "plan" && draft.notes && <p className="text-xs text-muted">{draft.notes}</p>}
        <div className="flex flex-wrap gap-1">
          {options.map((o) => {
            const on = draft.platforms?.includes(o.id);
            return (
              <button key={o.id} type="button" aria-pressed={on} title={o.name}
                onClick={() => set({ platforms: on ? draft.platforms!.filter((x) => x !== o.id) : [...(draft.platforms ?? []), o.id] })}
                className={`grid h-7 w-7 place-items-center rounded-full border-2 transition ${on ? "border-accent bg-accent-soft" : "border-transparent opacity-35 grayscale hover:opacity-70"}`}>
                <PlatformIcon id={o.id} size={13} />
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1">
            <span className="text-muted">{p.type === "plan" ? "Publish" : p.type === "schedule" ? "Goes out" : "Date"}</span>
            <input type="date" value={draft.date ?? ""} onChange={(e) => set({ date: e.target.value })} className="input w-auto px-2 py-1 text-xs" />
          </label>
          {p.type === "schedule" && <input type="time" aria-label="Time" value={draft.time ?? "10:00"} onChange={(e) => set({ time: e.target.value })} className="input w-auto px-2 py-1 text-xs" />}
          {p.type === "plan" && draft.dueDate && <span className="pill bg-surface-2 py-0.5">Ready by {draft.dueDate}</span>}
          {draft.assignee && <span className="pill bg-surface-2 py-0.5">For {draft.assignee}</span>}
          {draft.campaign && <span className="pill bg-surface-2 py-0.5">{draft.campaign}</span>}
        </div>
        {p.type === "schedule" && <p className="text-[11px] text-muted">You&apos;ll still add media, and it follows the usual approval step.</p>}
        {error && <p className="rounded-xl bg-danger-soft px-2.5 py-1.5 text-xs text-danger">{error}</p>}
        <button type="button" onClick={create} disabled={pending || !draft.title.trim()} className="btn-primary w-full py-1.5 text-xs">
          {pending ? "Creating…" : meta.cta}
        </button>
      </div>
    </div>
  );
}

export function ProposalList({ proposals, onChange }: { proposals: Proposal[]; onChange: (next: Proposal[]) => void }) {
  if (!proposals.some((p) => p.state !== "skipped")) return null;
  return (
    <div className="mt-2 space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Check, edit, then create. Nothing is made until you tap.</div>
      {proposals.map((p, i) => (
        <Card key={i} p={p} onChange={(np) => onChange(proposals.map((x, j) => (j === i ? np : x)))} />
      ))}
    </div>
  );
}
