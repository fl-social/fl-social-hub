"use client";

import { useRef } from "react";
import { PLATFORM_SETTINGS, type Options } from "@/lib/platform-settings";
import { platformById } from "@/lib/platforms";
import type { MediaItem } from "@/lib/types";
import { PlatformIcon } from "../ui";
import { Field } from "./field";
import { PlatformPreview } from "./preview";
import { TemplatesPicker } from "./templates-picker";

/** One tab per chosen platform: its settings, its own caption (when customising) and a preview. */
export function PlatformTabs({
  selected, active, onTab, options, onOption, captionMode, caption, overrides, onOverride, onCustomise, textFor, firstMedia, title, accountName, groupId,
}: {
  selected: string[];
  active?: string;
  onTab: (p: string) => void;
  options: Record<string, Options>;
  onOption: (p: string, k: string, v: string | boolean) => void;
  captionMode: "same" | "custom";
  caption: string;
  overrides: Record<string, string>;
  /** undefined resets the platform to the base caption. */
  onOverride: (p: string, v: string | undefined) => void;
  onCustomise: () => void;
  textFor: (p: string) => string;
  firstMedia?: MediaItem;
  title: string;
  accountName: string;
  groupId: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  if (!selected.length || !active) return null;
  const p = active;
  const info = platformById(p)!;
  const s = PLATFORM_SETTINGS[p];
  const o = options[p];
  const capLabel = s?.captionLabel(o);

  return (
    <section className="card overflow-hidden">
      <div className="flex gap-1 overflow-x-auto border-b border-line bg-surface-2 p-1.5 [scrollbar-width:none]" role="tablist" aria-label="Platform settings">
        {selected.map((id) => (
          <button type="button" key={id} role="tab" aria-selected={active === id} onClick={() => onTab(id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition ${active === id ? "bg-surface shadow-soft" : "text-muted hover:text-ink"}`}>
            <PlatformIcon id={id} size={15} /> {platformById(id)!.name}
          </button>
        ))}
      </div>
      <div key={p} role="tabpanel" className="space-y-4 p-4 animate-rise">
        {s?.fields.filter((f) => !f.when || f.when(o)).map((f) => (
          <Field key={f.key} id={`opt-${p}-${f.key}`} f={f} value={o[f.key]} onChange={(v) => onOption(p, f.key, v)} />
        ))}
        {capLabel ? (
          captionMode === "custom" ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="label" htmlFor={`cap-${p}`}>{capLabel} for {info.name}</label>
                <TemplatesPicker textarea={box} value={overrides[p] ?? caption} onChange={(v) => onOverride(p, v)} groupId={groupId} />
              </div>
              <textarea ref={box} id={`cap-${p}`} rows={5} className="input mt-1 resize-y" value={overrides[p] ?? caption} onChange={(e) => onOverride(p, e.target.value)} />
              <div className="mt-1 flex justify-between text-[11px] text-muted">
                {overrides[p] !== undefined && overrides[p] !== caption ? (
                  <button type="button" onClick={() => onOverride(p, undefined)} className="text-accent hover:underline">Reset to base caption</button>
                ) : <span>Starts from the base caption</span>}
                <span className={`tabular-nums ${textFor(p).length > info.captionLimit ? "font-bold text-danger" : ""}`}>{textFor(p).length}/{info.captionLimit}</span>
              </div>
            </div>
          ) : (
            <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
              Uses the shared caption as the {capLabel.toLowerCase()}.{" "}
              <button type="button" onClick={onCustomise} className="font-semibold text-accent hover:underline">Customise per platform</button>
            </p>
          )
        ) : (
          <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
            {p === "youtube" ? "Shorts show the title as the caption, so there's no separate description." : `${info.name} doesn't show a caption for this type.`}
          </p>
        )}
        <PlatformPreview platform={p} options={o} caption={capLabel ? textFor(p) : ""} media={firstMedia} title={title} accountName={accountName} />
      </div>
    </section>
  );
}
