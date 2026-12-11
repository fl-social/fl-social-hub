"use client";

import { useState, useTransition } from "react";
import { saveNotificationPrefsAction } from "@/app/me-actions";
import type { NotificationType } from "@/lib/types";

type Row = { id: NotificationType; label: string; description: string; comingSoon?: boolean; app: boolean; email: boolean };

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${on ? "bg-accent" : "bg-line"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function NotificationPrefs({ rows, emailReady, email }: { rows: Row[]; emailReady: boolean; email: string }) {
  const [state, setState] = useState(Object.fromEntries(rows.map((r) => [r.id, { app: r.app, email: r.email }])));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (id: string, k: "app" | "email", v: boolean) => { setSaved(false); setError(null); setState((s) => ({ ...s, [id]: { ...s[id], [k]: v } })); };

  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-line bg-surface-2 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted sm:gap-x-8">
        <span>Notify me when…</span><span>In app</span><span>Email</span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-3.5 sm:gap-x-8">
            <span>
              <span className="flex flex-wrap items-center gap-2 font-semibold">
                {r.label}
                {r.comingSoon && <span className="pill bg-lavender py-0 text-[10px] text-lavender-ink">starts with auto-publishing</span>}
              </span>
              <span className="text-xs text-muted">{r.description}</span>
            </span>
            <Switch on={state[r.id].app} onChange={(v) => set(r.id, "app", v)} label={`${r.label} in the app`} />
            <Switch on={state[r.id].email} onChange={(v) => set(r.id, "email", v)} label={`${r.label} by email`} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
        <button
          onClick={() => start(async () => {
            setError(null);
            try { await saveNotificationPrefsAction(state); setSaved(true); }
            catch { setError("Couldn't save your preferences. Please try again."); }
          })}
          disabled={pending} className="btn-primary"
        >
          {pending ? "Saving…" : "Save preferences"}
        </button>
        {saved && <span role="status" className="text-sm text-ok">Saved.</span>}
        {error && <span role="alert" className="text-sm text-danger">{error}</span>}
        <span className="ml-auto text-xs text-muted">
          {emailReady ? <>Emails go to <strong>{email}</strong>.</> : "Email isn't switched on yet. An admin connects it in Settings; your choices are kept until then."}
        </span>
      </div>
    </div>
  );
}
