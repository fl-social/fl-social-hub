"use client";

import { useEffect, useRef, useState } from "react";
import type { Source } from "@/lib/studio/engine";
import type { Segment } from "@/lib/studio/types";
import { clockTime } from "@/lib/studio/types";

/**
 * The source video laid out left to right. Kept parts are bright; the selected part has handles to
 * drag its start and end. Click anywhere to move the playhead.
 */
export function Timeline({ source, segments, selected, onSelect, onResize, time, onSeek, view }: {
  source: Source;
  segments: Segment[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onResize: (id: string, edge: "start" | "end", t: number) => void;
  time: number;
  onSeek: (t: number) => void;
  view: { from: number; to: number };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const drag = useRef<{ id: string; edge: "start" | "end" } | null>(null);
  const span = Math.max(0.1, view.to - view.from);
  const pct = (t: number) => `${((t - view.from) / span) * 100}%`;

  // A strip of stills for the visible range.
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      try {
        const shots = await stripAt(source, view.from, span);
        if (live) setThumbs(shots);
      } catch { /* stills are just decoration */ }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [source, view.from, span]);

  const timeAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(source.duration, Math.max(0, view.from + ((clientX - r.left) / r.width) * span));
  };

  return (
    <div className="select-none">
      <div
        ref={box}
        className="relative h-20 cursor-pointer overflow-hidden rounded-xl bg-black touch-none"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).dataset.edge) return;
          const t = timeAt(e.clientX);
          onSeek(t);
          onSelect(segments.find((s) => t >= s.start && t <= s.end)?.id ?? null);
        }}
        onPointerMove={(e) => { if (drag.current) onResize(drag.current.id, drag.current.edge, timeAt(e.clientX)); }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        <div className="absolute inset-0 flex opacity-40">
          {thumbs.map((src, i) => (src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt="" className="h-full min-w-0 flex-1 object-cover" draggable={false} />
          ) : <div key={i} className="flex-1" />))}
        </div>
        {segments.map((s) => {
          const on = s.id === selected;
          return (
            <div
              key={s.id}
              className={`absolute inset-y-1 rounded-lg border-2 ${on ? "border-lime bg-lime/25" : "border-white/70 bg-white/15"}`}
              style={{ left: pct(s.start), width: `calc(${pct(s.end)} - ${pct(s.start)})` }}
            >
              {on && (["start", "end"] as const).map((edge) => (
                <span
                  key={edge}
                  data-edge={edge}
                  title={edge === "start" ? "Drag to change where this part starts" : "Drag to change where this part ends"}
                  className={`absolute inset-y-0 w-3 cursor-ew-resize bg-lime ${edge === "start" ? "-left-1.5 rounded-l-md" : "-right-1.5 rounded-r-md"}`}
                  onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget.parentElement!.parentElement as HTMLElement).setPointerCapture(e.pointerId); drag.current = { id: s.id, edge }; }}
                />
              ))}
            </div>
          );
        })}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent" style={{ left: pct(time) }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span>{clockTime(view.from)}</span>
        <span>{clockTime((view.from + view.to) / 2)}</span>
        <span>{clockTime(view.to)}</span>
      </div>
    </div>
  );
}

/** Stills across [from, from + span]. */
async function stripAt(source: Source, from: number, span: number) {
  const { CanvasSink } = await import("mediabunny");
  const track = await source.input.getPrimaryVideoTrack();
  if (!track) return [];
  const sink = new CanvasSink(track, { height: 72, fit: "contain" });
  const times = Array.from({ length: 12 }, (_, i) => from + (span * (i + 0.5)) / 12);
  const out: string[] = [];
  for await (const c of sink.canvasesAtTimestamps(times)) {
    if (!c) { out.push(""); continue; }
    const cv = c.canvas;
    out.push(cv instanceof HTMLCanvasElement ? cv.toDataURL("image/jpeg", 0.6) : URL.createObjectURL(await (cv as OffscreenCanvas).convertToBlob({ type: "image/jpeg", quality: 0.6 })));
  }
  return out;
}
