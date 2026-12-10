"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Captions, Loader2, Music, Pause, Play, Plus, Scissors, Trash2, Type, Undo2, Maximize2, Minimize2 } from "lucide-react";
import type { Source } from "@/lib/studio/engine";
import { drawFrame, loadLogo, outputSize } from "@/lib/studio/draw";
import { ASPECTS, captionsFor, clockTime, outputLength, uid, type Line, type Project, type TextOverlay } from "@/lib/studio/types";
import { transcribe } from "@/lib/studio/transcribe";
import { Timeline } from "./timeline";
import { ExportBox } from "./export-box";

const STYLES = [
  { id: "outline", label: "Outline" },
  { id: "box", label: "Dark box" },
  { id: "lime", label: "Lime" },
] as const;
const POSITIONS = [
  { id: "top", label: "Top" },
  { id: "middle", label: "Middle" },
  { id: "bottom", label: "Bottom" },
] as const;

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold">{icon}{title}</h3>
      {children}
    </section>
  );
}

function Pills<T extends string>({ value, options, onChange }: { value: T; options: readonly { id: T; label: string; hint?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} type="button" title={o.hint} onClick={() => onChange(o.id)}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${value === o.id ? "bg-accent text-accent-ink" : "bg-surface-2 hover:bg-lavender hover:text-lavender-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Editor({ source, initial, lines, onLines, aiEnabled, canUpload, draft }: {
  source: Source;
  initial: Project;
  /** The whole video's transcript, if it's been made. */
  lines: Line[] | null;
  onLines: (l: Line[]) => void;
  aiEnabled: boolean;
  canUpload: boolean;
  draft?: { title?: string; caption?: string };
}) {
  const [project, setProject] = useState<Project>(initial);
  const [past, setPast] = useState<Project[]>([]);
  const projectRef = useRef(project);
  projectRef.current = project;
  const update = useCallback((fn: (p: Project) => Project, undoable = true) => {
    if (undoable) setPast((h) => [...h.slice(-30), projectRef.current]);
    setProject(fn);
  }, []);
  const undo = () => {
    if (!past.length) return;
    setProject(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };

  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const musicEl = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(initial.segments[0]?.start ?? 0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(initial.segments[0]?.id ?? null);
  const [wholeView, setWholeView] = useState(source.duration <= 600);
  const [capBusy, setCapBusy] = useState<string | null>(null);
  const [capError, setCapError] = useState<string>();
  const [musicUrl, setMusicUrl] = useState<string | null>(null);

  const segs = useMemo(() => [...project.segments].sort((a, b) => a.start - b.start), [project.segments]);
  const total = outputLength(project);
  const view = useMemo(() => {
    if (wholeView || !segs.length) return { from: 0, to: source.duration };
    const from = Math.max(0, segs[0].start - 15), to = Math.min(source.duration, segs[segs.length - 1].end + 15);
    return { from, to };
  }, [wholeView, segs, source.duration]);

  const out = outputSize(project.aspect, project.quality, source.width, source.height);
  const scale = Math.min(1, 640 / Math.max(out.width, out.height));
  const pw = Math.round(out.width * scale), ph = Math.round(out.height * scale);

  useEffect(() => { if (project.logo) loadLogo().catch(() => {}); }, [project.logo]);
  useEffect(() => {
    if (!project.music) { setMusicUrl(null); return; }
    const u = URL.createObjectURL(project.music.file);
    setMusicUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [project.music]);

  /** Where source time `t` lands in the finished video. */
  const outAt = useCallback((t: number) => {
    let acc = 0;
    for (const s of segs) {
      if (t >= s.end) { acc += s.end - s.start; continue; }
      return acc + Math.max(0, t - s.start);
    }
    return acc;
  }, [segs]);

  // Live preview: draw every frame through the same code the export uses, and hop over cut parts.
  const segsRef = useRef(segs);
  segsRef.current = segs;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = video.current, c = canvas.current;
      if (v && c && v.readyState >= 2) {
        const t = v.currentTime;
        if (!v.paused) {
          const list = segsRef.current;
          const cur = list.find((s) => t >= s.start - 0.05 && t < s.end - 0.03);
          if (!cur) {
            const next = list.find((s) => s.start > t);
            if (next) v.currentTime = next.start;
            else { v.pause(); musicEl.current?.pause(); if (list[0]) v.currentTime = list[0].start; }
          }
        }
        drawFrame(c.getContext("2d")!, v, v.videoWidth, v.videoHeight, projectRef.current, t, c.width, c.height);
        setTime(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => { if (video.current) video.current.volume = Math.min(1, project.originalVolume); }, [project.originalVolume]);
  useEffect(() => { if (musicEl.current && project.music) musicEl.current.volume = Math.min(1, project.music.volume); }, [project.music]);

  function seek(t: number) {
    if (video.current) video.current.currentTime = t;
    setTime(t);
  }

  function togglePlay() {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      if (!segs.some((s) => v.currentTime >= s.start && v.currentTime < s.end - 0.05)) {
        const next = segs.find((s) => s.start > v.currentTime) ?? segs[0];
        if (next) v.currentTime = next.start;
      }
      v.play();
      const m = musicEl.current;
      if (m && project.music && m.duration) { m.currentTime = outAt(v.currentTime) % m.duration; m.play(); }
    } else {
      v.pause();
      musicEl.current?.pause();
    }
  }

  /** The playhead, read straight from the player so it's exact even between screen refreshes. */
  const now = () => video.current?.currentTime ?? time;

  function split() {
    const time = now();
    const s = segs.find((s) => time > s.start + 0.1 && time < s.end - 0.1);
    if (!s) return;
    const a = { id: uid(), start: s.start, end: time }, b = { id: uid(), start: time, end: s.end };
    update((p) => ({ ...p, segments: p.segments.flatMap((x) => (x.id === s.id ? [a, b] : [x])) }));
    setSelected(b.id);
  }

  function removeSelected() {
    if (!selected) return;
    update((p) => ({ ...p, segments: p.segments.filter((s) => s.id !== selected) }));
    setSelected(null);
  }

  const resizeStart = useRef<Project | null>(null);
  function resize(id: string, edge: "start" | "end", t: number) {
    if (!resizeStart.current) { resizeStart.current = project; setPast((h) => [...h.slice(-30), project]); setTimeout(() => (resizeStart.current = null), 400); }
    update((p) => {
      const others = p.segments.filter((s) => s.id !== id).sort((a, b) => a.start - b.start);
      return {
        ...p,
        segments: p.segments.map((s) => {
          if (s.id !== id) return s;
          if (edge === "start") {
            const floor = others.filter((o) => o.end <= s.start + 0.01).pop()?.end ?? 0;
            return { ...s, start: Math.min(Math.max(t, floor), s.end - 0.3) };
          }
          const ceil = others.find((o) => o.start >= s.end - 0.01)?.start ?? source.duration;
          return { ...s, end: Math.max(Math.min(t, ceil), s.start + 0.3) };
        }),
      };
    }, false);
    seek(t);
  }

  function addText() {
    const time = now();
    const o: TextOverlay = { id: uid(), text: "Your text here", start: time, end: Math.min(source.duration, time + 3), pos: "top", size: "m", style: "box" };
    update((p) => ({ ...p, texts: [...p.texts, o] }));
  }
  const setText = (id: string, patch: Partial<TextOverlay>) => update((p) => ({ ...p, texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), false);

  async function makeCaptions() {
    setCapError(undefined);
    try {
      let src = lines;
      if (!src) {
        setCapBusy("Listening…");
        src = await transcribe(source, (d, n) => setCapBusy(`Listening… ${d} of ${n}`), segs.map((s) => ({ start: s.start, end: s.end })));
        if (segs.length === 1 && segs[0].start <= 0.5 && segs[0].end >= source.duration - 0.5) onLines(src);
      }
      const caps = captionsFor(src, segs);
      if (!caps.length) throw new Error("No speech was found in the kept parts of this video.");
      update((p) => ({ ...p, captions: caps, showCaptions: true }));
    } catch (e) {
      setCapError((e as Error).message);
    } finally {
      setCapBusy(null);
    }
  }

  const crops = project.aspect !== "original";

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <div className="card p-4">
          <div className="flex justify-center rounded-2xl bg-[#111112] p-3">
            <canvas ref={canvas} width={pw} height={ph} className="max-h-[60vh] w-auto max-w-full rounded-lg" style={{ aspectRatio: `${pw} / ${ph}` }} onClick={togglePlay} />
          </div>
          <video ref={video} src={source.url} playsInline preload="auto" className="hidden" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
            onLoadedMetadata={() => seek(initial.segments[0]?.start ?? 0)} />
          {musicUrl && <audio ref={musicEl} src={musicUrl} loop preload="auto" />}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="btn-lime" onClick={togglePlay}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{playing ? "Pause" : "Play"}</button>
            <span className="font-mono text-sm tabular-nums">{clockTime(outAt(time), true)} <span className="text-muted">/ {clockTime(total, true)}</span></span>
            <span className="flex-1" />
            <button type="button" className="btn-ghost" onClick={split} title="Cut the video in two at the playhead"><Scissors className="h-4 w-4" /> Split</button>
            <button type="button" className="btn-ghost" onClick={removeSelected} disabled={!selected} title="Remove the selected part"><Trash2 className="h-4 w-4" /> Delete part</button>
            <button type="button" className="btn-ghost" onClick={undo} disabled={!past.length}><Undo2 className="h-4 w-4" /> Undo</button>
          </div>

          <div className="mt-3">
            <Timeline source={source} segments={segs} selected={selected} onSelect={setSelected} onResize={resize} time={time} onSeek={seek} view={view} />
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
              <span>Click to move the playhead. Select a part to drag its ends; Split and Delete to cut bits out.</span>
              {source.duration > 600 && (
                <button type="button" className="inline-flex items-center gap-1 font-semibold text-accent" onClick={() => setWholeView((w) => !w)}>
                  {wholeView ? <><Minimize2 className="h-3.5 w-3.5" /> Zoom to the clip</> : <><Maximize2 className="h-3.5 w-3.5" /> Whole video</>}
                </button>
              )}
            </div>
            {!segs.length && (
              <button type="button" className="mt-2 text-sm font-semibold text-accent" onClick={() => update((p) => ({ ...p, segments: [{ id: uid(), start: 0, end: source.duration }] }))}>
                Everything is cut. Start again with the whole video
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <Section title="Shape">
          <Pills value={project.aspect} options={ASPECTS} onChange={(aspect) => update((p) => ({ ...p, aspect }))} />
          <p className="mt-2 text-xs text-muted">{ASPECTS.find((a) => a.id === project.aspect)?.hint}</p>
          {crops && (
            <div className="mt-3 space-y-2 text-xs">
              <label className="block">Left ↔ right
                <input type="range" min={0} max={1} step={0.01} value={project.framing.x} className="w-full accent-[var(--color-accent)]"
                  onChange={(e) => update((p) => ({ ...p, framing: { ...p.framing, x: +e.target.value } }), false)} /></label>
              <label className="block">Up ↕ down
                <input type="range" min={0} max={1} step={0.01} value={project.framing.y} className="w-full accent-[var(--color-accent)]"
                  onChange={(e) => update((p) => ({ ...p, framing: { ...p.framing, y: +e.target.value } }), false)} /></label>
              <label className="block">Zoom
                <input type="range" min={1} max={2} step={0.01} value={project.zoom} className="w-full accent-[var(--color-accent)]"
                  onChange={(e) => update((p) => ({ ...p, zoom: +e.target.value }), false)} /></label>
            </div>
          )}
        </Section>

        <Section title="Captions" icon={<Captions className="h-4 w-4" />}>
          {project.captions.length ? (
            <>
              <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={project.showCaptions} onChange={(e) => update((p) => ({ ...p, showCaptions: e.target.checked }))} /> Show captions</label>
              <div className="space-y-2">
                <Pills value={project.captionStyle} options={STYLES} onChange={(captionStyle) => update((p) => ({ ...p, captionStyle }))} />
                <Pills value={project.captionPos} options={POSITIONS} onChange={(captionPos) => update((p) => ({ ...p, captionPos }))} />
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-accent">Fix caption words ({project.captions.length})</summary>
                <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1">
                  {project.captions.map((c, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <button type="button" className="w-12 shrink-0 text-left font-mono text-[11px] text-muted hover:text-accent" onClick={() => seek(c.start)}>{clockTime(c.start)}</button>
                      <input className="input py-1 text-xs" value={c.text} onChange={(e) => update((p) => ({ ...p, captions: p.captions.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) }), false)} />
                    </li>
                  ))}
                </ul>
              </details>
              <button type="button" className="mt-2 text-xs font-semibold text-accent" onClick={makeCaptions} disabled={!!capBusy}>Redo captions for the current cut</button>
            </>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted">Words on screen as they&apos;re spoken. Most people watch without sound.</p>
              <button type="button" className="btn-ghost w-full" onClick={makeCaptions} disabled={!!capBusy || (!lines && (!aiEnabled || !source.hasAudio))}>
                {capBusy ? <><Loader2 className="h-4 w-4 animate-spin" /> {capBusy}</> : <><Captions className="h-4 w-4" /> Add captions</>}
              </button>
              {!lines && !aiEnabled && <p className="mt-2 text-xs text-muted">Needs the free AI key (Settings).</p>}
            </>
          )}
          {capBusy && project.captions.length > 0 && <p className="mt-2 flex items-center gap-2 text-xs"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {capBusy}</p>}
          {capError && <p className="mt-2 text-xs text-accent">{capError}</p>}
        </Section>

        <Section title="Text" icon={<Type className="h-4 w-4" />}>
          <ul className="space-y-3">
            {project.texts.map((o) => (
              <li key={o.id} className="rounded-xl bg-surface-2 p-3">
                <textarea className="input min-h-0 text-sm" rows={2} value={o.text} onChange={(e) => setText(o.id, { text: e.target.value })} />
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                  <button type="button" className="rounded-full bg-surface px-2 py-1" onClick={() => setText(o.id, { start: time, end: Math.max(o.end, time + 0.5) })} title="Start at the playhead">From {clockTime(o.start)}</button>
                  <button type="button" className="rounded-full bg-surface px-2 py-1" onClick={() => setText(o.id, { end: Math.max(time, o.start + 0.5) })} title="End at the playhead">to {clockTime(o.end)}</button>
                  <select className="rounded-full bg-surface px-2 py-1" value={o.pos} onChange={(e) => setText(o.id, { pos: e.target.value as TextOverlay["pos"] })}>
                    {POSITIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  <select className="rounded-full bg-surface px-2 py-1" value={o.style} onChange={(e) => setText(o.id, { style: e.target.value as TextOverlay["style"] })}>
                    {STYLES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  <select className="rounded-full bg-surface px-2 py-1" value={o.size} onChange={(e) => setText(o.id, { size: e.target.value as TextOverlay["size"] })}>
                    <option value="s">Small</option><option value="m">Medium</option><option value="l">Large</option>
                  </select>
                  <button type="button" className="ml-auto text-accent" onClick={() => update((p) => ({ ...p, texts: p.texts.filter((t) => t.id !== o.id) }))} title="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="btn-ghost mt-2 w-full" onClick={addText}><Plus className="h-4 w-4" /> Add text at {clockTime(time)}</button>
          <p className="mt-2 text-xs text-muted">Shows for 3 seconds from the playhead; use From / to to change that.</p>
        </Section>

        <Section title="Logo">
          <Pills value={project.logo ?? "none"} options={[{ id: "none", label: "None" }, { id: "tl", label: "Top left" }, { id: "tr", label: "Top right" }, { id: "bl", label: "Bottom left" }, { id: "br", label: "Bottom right" }] as const}
            onChange={(v) => update((p) => ({ ...p, logo: v === "none" ? null : v }))} />
        </Section>

        <Section title="Sound" icon={<Music className="h-4 w-4" />}>
          <label className="block text-xs">Video&apos;s own sound {Math.round(project.originalVolume * 100)}%
            <input type="range" min={0} max={1.5} step={0.05} value={project.originalVolume} className="w-full accent-[var(--color-accent)]"
              onChange={(e) => update((p) => ({ ...p, originalVolume: +e.target.value }), false)} /></label>
          {project.music ? (
            <div className="mt-3">
              <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate">♪ {project.music.name}</span>
                <button type="button" className="text-xs font-semibold text-accent" onClick={() => update((p) => ({ ...p, music: null }))}>Remove</button></div>
              <label className="mt-1 block text-xs">Music {Math.round(project.music.volume * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={project.music.volume} className="w-full accent-[var(--color-accent)]"
                  onChange={(e) => update((p) => ({ ...p, music: p.music && { ...p.music, volume: +e.target.value } }), false)} /></label>
            </div>
          ) : (
            <label className="btn-ghost mt-3 w-full cursor-pointer"><Music className="h-4 w-4" /> Add background music
              <input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) update((p) => ({ ...p, music: { file: f, name: f.name, volume: 0.25 } })); e.target.value = ""; }} />
            </label>
          )}
          <p className="mt-2 text-xs text-muted">Only use music the church has the rights to; platforms mute or remove videos with copyrighted songs.</p>
        </Section>

        <Section title="Export">
          <div className="mb-3 flex items-center justify-between gap-2 text-sm">
            <Pills value={project.quality} options={[{ id: "1080", label: "1080p (best)" }, { id: "720", label: "720p (faster)" }] as const} onChange={(quality) => update((p) => ({ ...p, quality }))} />
          </div>
          <p className="mb-3 text-xs text-muted">{out.width}×{out.height} · {clockTime(total)} long · MP4 that every platform accepts</p>
          <ExportBox source={source} project={project} canUpload={canUpload} draft={draft} />
        </Section>
      </div>
    </div>
  );
}
