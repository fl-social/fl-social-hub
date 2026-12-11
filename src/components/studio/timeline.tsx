"use client";

import { useEffect, useRef, useState } from "react";
import { CanvasSink } from "mediabunny";
import { Captions, ImageIcon, Music, Type } from "lucide-react";
import type { Asset } from "@/lib/studio/assets";
import { clipLength, clipStarts, clockTime, projectLength, type Project } from "@/lib/studio/types";

export type Selection = { kind: "clip" | "text"; id: string } | null;

type Drag =
  | { kind: "trim"; id: string; edge: "in" | "out"; x0: number; v0: number }
  | { kind: "text"; id: string; mode: "move" | "start" | "end"; x0: number; s0: number; e0: number }
  | { kind: "seek" };

/** A still from a video asset, for the clip blocks. */
const posters = new Map<string, Promise<string>>();
function poster(a: Asset): Promise<string> {
  if (a.kind === "image") return Promise.resolve(a.url);
  if (!posters.has(a.id)) {
    posters.set(a.id, (async () => {
      const track = await a.input!.getPrimaryVideoTrack();
      if (!track) return "";
      const sink = new CanvasSink(track, { height: 96, fit: "contain" });
      const c = await sink.getCanvas(Math.min(1, a.duration / 2));
      if (!c) return "";
      const cv = c.canvas;
      return cv instanceof HTMLCanvasElement ? cv.toDataURL("image/jpeg", 0.6) : URL.createObjectURL(await (cv as OffscreenCanvas).convertToBlob({ type: "image/jpeg", quality: 0.6 }));
    })().catch(() => ""));
  }
  return posters.get(a.id)!;
}

function Poster({ asset }: { asset: Asset }) {
  const [src, setSrc] = useState("");
  useEffect(() => { let live = true; poster(asset).then((s) => live && setSrc(s)); return () => { live = false; }; }, [asset]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover opacity-60" /> : null;
}

/**
 * Tracks left to right in finished-video time: clips, text, captions and music. Drag a selected clip's
 * edges to trim it, drag text blocks to move or stretch them, click anywhere to move the playhead.
 * Keyboard: Tab to a clip or text block; arrow keys move a clip earlier/later on the track, or nudge
 * text by a tenth of a second (Shift: a whole second).
 */
export function Timeline({ project, assets, time, onSeek, selection, onSelect, onTrim, onText, onDragStart, onMoveClip, pps }: {
  project: Project;
  assets: Map<string, Asset>;
  time: number;
  onSeek: (t: number) => void;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onTrim: (id: string, edge: "in" | "out", value: number) => void;
  onText: (id: string, start: number, end: number) => void;
  /** Called once when a drag that changes the project begins (for undo). */
  onDragStart: () => void;
  /** Swap a clip with its neighbour (keyboard nudge). */
  onMoveClip?: (id: string, dir: -1 | 1) => void;
  /** Pixels per second. */
  pps: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const total = projectLength(project);
  const starts = clipStarts(project);
  const width = Math.max(total * pps + 120, 300);
  const timeAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(total, Math.max(0, (clientX - r.left) / pps));
  };

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = box.current?.parentElement;
    if (!el) return;
    const x = time * pps;
    if (x < el.scrollLeft + 20 || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - el.clientWidth / 3);
  }, [time, pps]);

  const step = pps >= 60 ? 1 : pps >= 25 ? 5 : pps >= 10 ? 10 : 30;
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "seek") { onSeek(timeAt(e.clientX)); return; }
    const dt = (e.clientX - d.x0) / pps;
    if (d.kind === "trim") onTrim(d.id, d.edge, d.v0 + dt);
    else {
      const len = d.e0 - d.s0;
      if (d.mode === "move") { const s = Math.min(Math.max(0, d.s0 + dt), Math.max(0, total - len)); onText(d.id, s, s + len); }
      else if (d.mode === "start") onText(d.id, Math.min(Math.max(0, d.s0 + dt), d.e0 - 0.3), d.e0);
      else onText(d.id, d.s0, Math.max(Math.min(total, d.e0 + dt), d.s0 + 0.3));
    }
  }

  const arrow = (e: React.KeyboardEvent) => (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0);

  const begin = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation();
    try { box.current!.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    if (d.kind !== "seek") onDragStart();
    drag.current = d;
  };

  return (
    <div className="overflow-x-auto rounded-2xl bg-[#17161c] p-2 [scrollbar-width:thin]">
      <div
        ref={box}
        className="relative select-none touch-none"
        style={{ width }}
        onPointerDown={(e) => { onSeek(timeAt(e.clientX)); onSelect(null); begin(e, { kind: "seek" }); }}
        onPointerMove={onMove}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {/* Ruler */}
        <div className="relative h-5 text-[10px] text-white/50">
          {ticks.map((t) => (
            <span key={t} className="absolute top-0 border-l border-white/20 pl-1" style={{ left: t * pps }}>{clockTime(t)}</span>
          ))}
        </div>

        {/* Clips */}
        <div className="relative h-16">
          {project.clips.map((c, i) => {
            const a = assets.get(c.assetId);
            const on = selection?.kind === "clip" && selection.id === c.id;
            const w = clipLength(c) * pps;
            return (
              <div key={c.id}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`Clip ${i + 1}: ${a?.name ?? "missing file"}, ${clockTime(clipLength(c), true)}. Arrow keys move it earlier or later.`}
                className={`absolute inset-y-0 overflow-hidden rounded-lg border-2 bg-[#2a2833] outline-none focus-visible:ring-2 focus-visible:ring-white ${on ? "z-10 border-lime" : "border-white/10 hover:border-white/40"}`}
                style={{ left: starts[i] * pps, width: Math.max(4, w - 2) }}
                onPointerDown={(e) => { e.stopPropagation(); onSelect({ kind: "clip", id: c.id }); onSeek(timeAt(e.clientX)); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ kind: "clip", id: c.id }); onSeek(starts[i]); return; }
                  const dir = arrow(e);
                  if (!dir) return;
                  e.preventDefault();
                  onSelect({ kind: "clip", id: c.id });
                  onMoveClip?.(c.id, dir);
                }}
                title={a?.name}
              >
                {a && <Poster asset={a} />}
                <span className="pointer-events-none absolute bottom-1 left-1.5 right-1.5 flex items-center gap-1 truncate text-[10px] font-semibold text-white drop-shadow">
                  {a?.kind === "image" && <ImageIcon className="h-3 w-3 shrink-0" />}{w > 60 && <span className="truncate">{a?.name}</span>} <span className="ml-auto shrink-0 opacity-80">{clockTime(clipLength(c), true)}</span>
                </span>
                {on && (["in", "out"] as const).map((edge) => (
                  <span key={edge} title={edge === "in" ? "Drag to trim the start" : "Drag to trim the end"}
                    className={`absolute inset-y-0 w-3 cursor-ew-resize bg-lime pointer-coarse:w-6 ${edge === "in" ? "left-0" : "right-0"}`}
                    onPointerDown={(e) => begin(e, { kind: "trim", id: c.id, edge, x0: e.clientX, v0: edge === "in" ? c.in : c.out })} />
                ))}
              </div>
            );
          })}
          {!project.clips.length && <div className="grid h-full place-items-center text-xs text-white/50">Add videos or photos to start</div>}
        </div>

        {/* Text */}
        <div className="relative mt-1.5 h-7">
          {project.texts.map((o) => {
            const on = selection?.kind === "text" && selection.id === o.id;
            return (
              <div key={o.id}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`Text "${o.text}", ${clockTime(o.start, true)} to ${clockTime(o.end, true)}. Arrow keys move it.`}
                className={`absolute inset-y-0 flex cursor-grab items-center gap-1 overflow-hidden rounded-md px-1.5 text-[10px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white ${on ? "z-10 bg-lime text-lime-ink" : "bg-lavender text-lavender-ink"}`}
                style={{ left: o.start * pps, width: Math.max(8, (o.end - o.start) * pps) }}
                onPointerDown={(e) => { onSelect({ kind: "text", id: o.id }); begin(e, { kind: "text", id: o.id, mode: "move", x0: e.clientX, s0: o.start, e0: o.end }); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ kind: "text", id: o.id }); return; }
                  const dir = arrow(e);
                  if (!dir) return;
                  e.preventDefault();
                  onSelect({ kind: "text", id: o.id });
                  onDragStart();
                  const len = o.end - o.start;
                  const s = Math.min(Math.max(0, o.start + dir * (e.shiftKey ? 1 : 0.1)), Math.max(0, total - len));
                  onText(o.id, s, s + len);
                }}
              >
                <Type className="h-3 w-3 shrink-0" /><span className="truncate">{o.text}</span>
                {on && <>
                  <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-black/20 pointer-coarse:w-5" onPointerDown={(e) => begin(e, { kind: "text", id: o.id, mode: "start", x0: e.clientX, s0: o.start, e0: o.end })} />
                  <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-black/20 pointer-coarse:w-5" onPointerDown={(e) => begin(e, { kind: "text", id: o.id, mode: "end", x0: e.clientX, s0: o.start, e0: o.end })} />
                </>}
              </div>
            );
          })}
        </div>

        {/* Captions + music */}
        {(project.captions.length > 0 && project.showCaptions) && (
          <div className="relative mt-1 h-3">
            {project.captions.map((c, i) => <span key={i} className="absolute inset-y-0 rounded-sm bg-white/25" style={{ left: c.start * pps, width: Math.max(1, (c.end - c.start) * pps - 1) }} />)}
            <Captions className="absolute -left-0.5 top-0 h-3 w-3 text-white/60" />
          </div>
        )}
        {project.music && (
          <div className="mt-1 flex h-4 items-center gap-1 rounded-md bg-[#3b5bdb]/60 px-1.5 text-[10px] text-white" style={{ width: total * pps }}>
            <Music className="h-3 w-3 shrink-0" /><span className="truncate">{project.music.name}</span>
          </div>
        )}

        {/* Playhead */}
        <div className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-accent" style={{ left: time * pps }}>
          <span className="absolute -left-1.5 -top-0.5 h-3 w-3.5 rounded-sm bg-accent" />
        </div>
      </div>
    </div>
  );
}
