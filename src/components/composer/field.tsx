"use client";

import type { Options, SettingField } from "@/lib/platform-settings";

/** One platform setting (toggle, choice, text or long text). */
export function Field({ f, value, onChange, id }: { f: SettingField; value: Options[string]; onChange: (v: string | boolean) => void; id: string }) {
  if (f.type === "toggle") {
    return (
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2 text-sm">
        {f.label}
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? "bg-accent" : "bg-line"}`}>
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition ${value ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </label>
    );
  }
  const label = <label className="label" htmlFor={id}>{f.label}{f.required?.({}) && <span className="text-danger"> *</span>}</label>;
  if (f.type === "select") {
    return (
      <div>
        {label}
        <div className="grid gap-2 sm:grid-cols-3">
          {f.choices!.map((c) => (
            <button
              type="button" key={c.value} onClick={() => onChange(c.value)} aria-pressed={value === c.value} title={c.hint}
              className={`rounded-2xl border-2 px-3 py-2 text-left text-sm transition hover:-translate-y-0.5 ${value === c.value ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line bg-surface"}`}
            >
              {c.label}
              {c.hint && <span className="block text-[11px] font-normal text-muted">{c.hint}</span>}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <div>
      {label}
      {f.type === "textarea" ? (
        <textarea id={id} rows={3} className="input resize-y" value={text} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} type={f.type === "url" ? "url" : "text"} className="input" value={text} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span>{f.hint}</span>
        {f.max && <span className="tabular-nums">{text.length}/{f.max}</span>}
      </div>
    </div>
  );
}
