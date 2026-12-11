"use client";

import { useRef, useState } from "react";
import { PLATFORM_SETTINGS, type Options } from "@/lib/platform-settings";
import { platformById } from "@/lib/platforms";
import { PlatformIcon } from "../ui";
import { ZazaAvatar } from "../zaza-avatar";
import { useAssistantName } from "../assistant-name";
import { TemplatesPicker } from "./templates-picker";

export function CaptionSection({
  title, caption, captionMode, selected, options, textFor, groupId, zazaEnabled, onCaption, onMode, onZaza,
}: {
  title: string;
  caption: string;
  captionMode: "same" | "custom";
  selected: string[];
  options: Record<string, Options>;
  textFor: (p: string) => string;
  groupId: string;
  zazaEnabled: boolean;
  onCaption: (v: string) => void;
  onMode: (m: "same" | "custom") => void;
  /** The assistant's caption, and per-platform versions when it wrote any. */
  onZaza: (caption: string, perPlatform: Record<string, string>) => void;
}) {
  const aiName = useAssistantName();
  const box = useRef<HTMLTextAreaElement>(null);
  const [zazaOpen, setZazaOpen] = useState(false);
  const [zazaNote, setZazaNote] = useState("");
  const [zazaBusy, setZazaBusy] = useState(false);
  const [zazaError, setZazaError] = useState<string>();

  async function askZaza() {
    setZazaBusy(true);
    setZazaError(undefined);
    try {
      const res = await fetch("/api/zaza/caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, draft: caption, instructions: zazaNote, platforms: selected }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `${aiName} couldn't write that.`);
      onZaza(data.caption, data.perPlatform ?? {});
      setZazaOpen(false);
    } catch (e) {
      setZazaError((e as Error).message);
    } finally {
      setZazaBusy(false);
    }
  }

  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="label mb-0">Caption</span>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-line bg-surface-2 p-0.5 text-xs font-semibold" role="radiogroup" aria-label="Caption mode">
            {([["same", "Same for all"], ["custom", "Customise per platform"]] as const).map(([v, l]) => (
              <button type="button" key={v} role="radio" aria-checked={captionMode === v} onClick={() => onMode(v)}
                className={`rounded-full px-3 py-1.5 transition ${captionMode === v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{l}</button>
            ))}
          </div>
          <TemplatesPicker textarea={box} value={caption} onChange={onCaption} groupId={groupId} />
          {zazaEnabled && (
            <button type="button" onClick={() => setZazaOpen((o) => !o)} className="pill border-2 border-line bg-surface py-1 transition hover:-translate-y-0.5 hover:border-accent hover:text-accent">
              <ZazaAvatar size={20} animated={false} /> Write with {aiName}
            </button>
          )}
        </div>
      </div>
      {zazaOpen && (
        <div className="glass mb-3 rounded-3xl bg-lavender p-3 text-lavender-ink animate-pop">
          <div className="flex items-start gap-2">
            <ZazaAvatar size={36} />
            <div className="flex-1 space-y-2">
              <p className="text-sm">{caption.trim() ? "I'll polish your caption" : "I'll write a caption from the title"}{selected.length ? ` and tailor it for ${selected.length} platform${selected.length === 1 ? "" : "s"}` : ""}. Anything I should know?</p>
              <input value={zazaNote} onChange={(e) => setZazaNote(e.target.value)} className="input bg-surface" placeholder="e.g. invite people to the youth night, mention it's free, playful tone" aria-label={`Instructions for ${aiName}`} />
              {zazaError && <p className="text-xs text-danger">{zazaError}</p>}
              <button type="button" onClick={askZaza} disabled={zazaBusy} className="btn-primary py-2">{zazaBusy ? "Writing…" : caption.trim() ? "Polish it" : "Write it"}</button>
            </div>
          </div>
        </div>
      )}
      <label className="sr-only" htmlFor="caption">{captionMode === "same" ? "Caption for all platforms" : "Base caption"}</label>
      <textarea ref={box} id="caption" name="caption" rows={5} value={caption} onChange={(e) => onCaption(e.target.value)} className="input resize-y"
        placeholder={captionMode === "same" ? "One caption for every platform" : "Starting caption; tailor it per platform in the tabs below"} />
      <div className="mt-1 flex flex-wrap justify-end gap-x-3 gap-y-1 text-[11px] text-muted">
        {selected.filter((p) => PLATFORM_SETTINGS[p]?.captionLabel(options[p])).map((p) => {
          const info = platformById(p)!; const n = textFor(p).length;
          return <span key={p} className={`flex items-center gap-1 tabular-nums ${n > info.captionLimit ? "font-bold text-danger" : ""}`}><PlatformIcon id={p} size={11} /> {n}/{info.captionLimit}</span>;
        })}
      </div>
    </section>
  );
}
