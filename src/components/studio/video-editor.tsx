"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/modal";
import {
  ArrowLeft, ArrowRight, Captions, Copy, Loader2, Music, Pause, Play, Plus, Scissors, SkipBack, Trash2, Type, Undo2, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { studioSupported, type Asset, type LibraryItem } from "@/lib/studio/assets";
import type { PickerConfig } from "@/lib/studio/picker";
import { drawFrame, fadeAmount, loadLogo, outputSize } from "@/lib/studio/draw";
import { cachedTranscript, saveTranscript, transcribe } from "@/lib/studio/transcribe";
import { takeHandoff } from "@/lib/studio/handoff";
import {
  ASPECTS, captionsFor, clipAt, clipLength, clipStarts, clockTime, emptyProject, newClip, projectLength, uid,
  type Clip, type Line, type Project, type TextOverlay,
} from "@/lib/studio/types";
import { AddMedia } from "./add-media";
import { ExportBox } from "./export-box";
import { Timeline, type Selection } from "./timeline";
import { clearEdit, loadEdit, saveEdit, type SavedAsset, type SavedEdit } from "./autosave";

const STYLES = [{ id: "outline", label: "Outline" }, { id: "box", label: "Dark box" }, { id: "lime", label: "Lime" }] as const;
const POSITIONS = [{ id: "top", label: "Top" }, { id: "middle", label: "Middle" }, { id: "bottom", label: "Bottom" }] as const;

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

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="block text-xs">{label}
      <input type="range" min={min} max={max} step={step} value={value} className="w-full accent-[var(--color-accent)]" onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

/** The from-scratch editor: a main track of videos and photos, text, captions, logo, music and export. */
export function VideoEditor({ library, picker, aiEnabled, canUpload }: { library: LibraryItem[]; picker: PickerConfig | null; aiEnabled: boolean; canUpload: boolean }) {
  const [supported, setSupported] = useState(true);
  const router = useRouter();
  /** An in-app link clicked with an edit open: where to go once they say yes. */
  const [leaveTo, setLeaveTo] = useState<string>();
  const [assets, setAssets] = useState<Map<string, Asset>>(new Map());
  const [project, setProject] = useState<Project>(emptyProject);
  const [past, setPast] = useState<Project[]>([]);
  const [draft, setDraft] = useState<{ title?: string; caption?: string }>();
  const [transcripts, setTranscripts] = useState<Record<string, Line[]>>({});
  const [selection, setSelection] = useState<Selection>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pps, setPps] = useState(40);
  const [capBusy, setCapBusy] = useState<string | null>(null);
  const [capError, setCapError] = useState<string>();
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  /** An edit saved on this device from last time, waiting for "Restore" or "Discard". */
  const [saved, setSaved] = useState<SavedEdit | null>(null);
  /** Files a restored edit still needs (added again, they slot back into their clips). */
  const [missing, setMissing] = useState<SavedAsset[]>([]);

  const projectRef = useRef(project);
  projectRef.current = project;
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  const update = useCallback((fn: (p: Project) => Project, undoable = true) => {
    if (undoable) setPast((h) => [...h.slice(-40), projectRef.current]);
    setProject(fn);
  }, []);
  const undo = () => {
    if (!past.length) return;
    setProject(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };

  // A clip sent over from the clip cutter.
  useEffect(() => {
    setSupported(studioSupported());
    const h = takeHandoff();
    if (h) {
      setAssets(new Map(h.assets.map((a) => [a.id, a])));
      setProject(h.project);
      setDraft(h.draft);
      setTranscripts(h.transcripts ?? {});
      setSelection(h.project.clips[0] ? { kind: "clip", id: h.project.clips[0].id } : null);
    } else {
      loadEdit().then((e) => { if (e && e.project.clips.length) setSaved(e); });
    }
  }, []);

  // Keep the edit on this device as it changes (not while an older one is waiting to be restored).
  useEffect(() => {
    if (saved || !project.clips.length) return;
    const t = setTimeout(() => {
      const used = new Set(project.clips.map((c) => c.assetId));
      const known: SavedAsset[] = [...assets.values()].filter((a) => used.has(a.id)).map((a) => ({ id: a.id, key: a.key, name: a.name, kind: a.kind }));
      const stillMissing = missing.filter((m) => used.has(m.id) && !assets.has(m.id));
      saveEdit({ savedAt: new Date().toISOString(), project, assets: [...known, ...stillMissing], draft });
    }, 800);
    return () => clearTimeout(t);
  }, [project, assets, draft, saved, missing]);

  // Warn before leaving with an edit open: the files themselves aren't kept.
  useEffect(() => {
    if (!project.clips.length) return;
    const msg = "Leave the editor? Your edit is kept on this device, but you'll need to add the videos and photos again.";
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = msg; };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      e.preventDefault(); e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("beforeunload", onUnload); document.removeEventListener("click", onClick, true); };
  }, [project.clips.length]);

  function restoreSaved() {
    if (!saved) return;
    setProject(saved.project);
    setDraft(saved.draft);
    setPast([]);
    setMissing(saved.assets.filter((a) => !assets.has(a.id)));
    setSelection(null);
    setSaved(null);
  }
  function discardSaved() {
    setSaved(null);
    clearEdit();
  }
  // Free the files when leaving the page.
  useEffect(() => () => assetsRef.current.forEach((a) => a.dispose()), []);

  const total = projectLength(project);
  const first = project.clips[0] ? assets.get(project.clips[0].assetId) : [...assets.values()][0];
  const out = outputSize(project.aspect, project.quality, first?.width ?? 1080, first?.height ?? 1920);
  const scale = Math.min(1, 640 / Math.max(out.width, out.height));
  const pw = Math.round(out.width * scale), ph = Math.round(out.height * scale);

  const selClip = selection?.kind === "clip" ? project.clips.find((c) => c.id === selection.id) ?? null : null;
  const selText = selection?.kind === "text" ? project.texts.find((t) => t.id === selection.id) ?? null : null;

  function addAssets(incoming: Asset[]) {
    // Files a restored edit is waiting for take over their old id, so their clips come back.
    const waiting = [...missing];
    const list = incoming.map((a) => {
      const byKey = waiting.findIndex((m) => m.key === a.key);
      const i = byKey >= 0 ? byKey : waiting.findIndex((m) => m.name === a.name && m.kind === a.kind);
      if (i < 0) return { a, restored: false };
      const [m] = waiting.splice(i, 1);
      return { a: { ...a, id: m.id }, restored: true };
    });
    if (waiting.length !== missing.length) setMissing(waiting);
    const fresh = list.filter((x) => !x.restored).map((x) => x.a);
    const all = list.map((x) => x.a);
    setAssets((m) => { const n = new Map(m); all.forEach((a) => n.set(a.id, a)); return n; });
    setTranscripts((t) => { const n = { ...t }; all.forEach((a) => { const c = a.kind === "video" ? cachedTranscript(a) : null; if (c) n[a.id] = c; }); return n; });
    if (!fresh.length) { setAdding(false); return; }
    const clips = fresh.map((a) => newClip(a.id, 0, a.duration));
    update((p) => {
      // Insert after the selected clip, or at the end.
      const at = selClip ? p.clips.findIndex((c) => c.id === selClip.id) + 1 : p.clips.length;
      return { ...p, clips: [...p.clips.slice(0, at), ...clips, ...p.clips.slice(at)] };
    });
    if (clips[0]) setSelection({ kind: "clip", id: clips[0].id });
    setAdding(false);
  }

  // ---------- Preview ----------
  const canvas = useRef<HTMLCanvasElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const musicEl = useRef<HTMLAudioElement>(null);
  const timeRef = useRef(0);
  const playingRef = useRef(false);
  const activeRef = useRef<string | null>(null); // clip id currently driving playback
  const lastTick = useRef(0);

  const syncVideo = useCallback((t: number, play: boolean) => {
    const p = projectRef.current;
    const at = clipAt(p, t);
    videos.current.forEach((v, id) => { if (!at || id !== at.clip.assetId || !play) { if (!v.paused) v.pause(); } });
    if (!at) return;
    const a = assetsRef.current.get(at.clip.assetId);
    if (a?.kind !== "video") return;
    const v = videos.current.get(a.id);
    if (!v) return;
    v.volume = Math.min(1, at.clip.volume);
    if (Math.abs(v.currentTime - at.source) > 0.08) v.currentTime = at.source;
    if (play && v.paused) v.play().catch(() => {});
  }, []);

  const seek = useCallback((t: number) => {
    const tt = Math.max(0, Math.min(t, projectLength(projectRef.current)));
    timeRef.current = tt;
    setTime(tt);
    activeRef.current = clipAt(projectRef.current, tt)?.clip.id ?? null;
    syncVideo(tt, playingRef.current);
    const m = musicEl.current;
    if (m && m.duration) m.currentTime = tt % m.duration;
  }, [syncVideo]);

  const setPlay = useCallback((on: boolean) => {
    const len = projectLength(projectRef.current);
    if (on && timeRef.current >= len - 0.05) seek(0);
    playingRef.current = on;
    setPlaying(on);
    lastTick.current = performance.now();
    syncVideo(timeRef.current, on);
    const m = musicEl.current;
    if (m) { if (on && projectRef.current.music) { if (m.duration) m.currentTime = timeRef.current % m.duration; m.play().catch(() => {}); } else m.pause(); }
  }, [seek, syncVideo]);

  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      const p = projectRef.current;
      const len = projectLength(p);
      let t = timeRef.current;
      if (playingRef.current && len > 0) {
        const at = clipAt(p, t);
        const a = at && assetsRef.current.get(at.clip.assetId);
        const v = a?.kind === "video" ? videos.current.get(a.id) : undefined;
        if (at && v && !v.paused && v.readyState >= 2) t = at.start + Math.max(0, v.currentTime - at.clip.in);
        else t += (now - lastTick.current) / 1000;
        if (at && t >= at.start + clipLength(at.clip) - 0.02) t = at.start + clipLength(at.clip) + 0.001; // on to the next clip
        if (t >= len) { t = len; playingRef.current = false; setPlaying(false); syncVideo(t, false); musicEl.current?.pause(); }
        timeRef.current = t;
        const next = clipAt(p, t);
        if (next && next.clip.id !== activeRef.current) { activeRef.current = next.clip.id; syncVideo(t, playingRef.current); }
        setTime(t);
      }
      lastTick.current = now;

      const c = canvas.current;
      if (c) {
        const at = clipAt(p, Math.min(t, Math.max(0, len - 0.001)));
        const a = at && assetsRef.current.get(at.clip.assetId);
        let src: CanvasImageSource | null = null, w = 0, h = 0;
        if (a?.kind === "image" && a.image) { src = a.image; w = a.width; h = a.height; }
        else if (a) { const v = videos.current.get(a.id); if (v && v.readyState >= 2) { src = v; w = v.videoWidth; h = v.videoHeight; } }
        drawFrame(c.getContext("2d")!, src, w, h, at?.clip ?? null, p, t, c.width, c.height, fadeAmount(p, clipStarts(p), t, len));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [syncVideo]);

  useEffect(() => { if (project.logo) loadLogo().catch(() => {}); }, [project.logo]);
  useEffect(() => {
    if (!project.music) { setMusicUrl(null); return; }
    const u = URL.createObjectURL(project.music.file);
    setMusicUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [project.music]);
  useEffect(() => { if (musicEl.current && project.music) musicEl.current.volume = Math.min(1, project.music.volume); }, [project.music, musicUrl]);
  // Keep the preview in step after edits that move things around.
  useEffect(() => { if (!playingRef.current) syncVideo(timeRef.current, false); }, [project.clips, syncVideo]);

  // Space = play/pause, Delete = remove the selection (not while typing, and Space still presses a focused button).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.code === "Space") {
        if (el.closest("button, a, summary, [role=button], [role=radio], [role=tab], [role=checkbox], [role=menuitem]")) return;
        e.preventDefault(); setPlay(!playingRef.current);
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selection) { e.preventDefault(); removeSelection(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------- Editing ----------
  const setClip = (id: string, patch: Partial<Clip>, undoable = false) => update((p) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), undoable);
  const setText = (id: string, patch: Partial<TextOverlay>, undoable = false) => update((p) => ({ ...p, texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), undoable);

  function trim(id: string, edge: "in" | "out", v: number) {
    const c = projectRef.current.clips.find((x) => x.id === id);
    const a = c && assets.get(c.assetId);
    if (!c || !a) return;
    if (a.kind === "image") { if (edge === "out") setClip(id, { out: Math.max(0.5, Math.min(60, v)) }); return; }
    if (edge === "in") setClip(id, { in: Math.min(Math.max(0, v), c.out - 0.3) });
    else setClip(id, { out: Math.max(Math.min(a.duration, v), c.in + 0.3) });
  }

  function split() {
    const at = clipAt(project, time);
    if (!at) return;
    const local = at.source;
    if (local <= at.clip.in + 0.1 || local >= at.clip.out - 0.1) return;
    const b = { ...at.clip, id: uid(), in: local };
    update((p) => ({ ...p, clips: p.clips.flatMap((c) => (c.id === at.clip.id ? [{ ...c, out: local }, b] : [c])) }));
    setSelection({ kind: "clip", id: b.id });
  }

  function removeSelection() {
    if (!selection) return;
    if (selection.kind === "clip") update((p) => ({ ...p, clips: p.clips.filter((c) => c.id !== selection.id) }));
    else update((p) => ({ ...p, texts: p.texts.filter((t) => t.id !== selection.id) }));
    setSelection(null);
  }

  function moveClip(dir: -1 | 1, id = selClip?.id) {
    if (!id) return;
    update((p) => {
      const i = p.clips.findIndex((c) => c.id === id), j = i + dir;
      if (j < 0 || j >= p.clips.length) return p;
      const clips = [...p.clips];
      [clips[i], clips[j]] = [clips[j], clips[i]];
      return { ...p, clips };
    });
  }

  function duplicate() {
    if (!selClip) return;
    const copy = { ...selClip, id: uid() };
    update((p) => { const i = p.clips.findIndex((c) => c.id === selClip.id); return { ...p, clips: [...p.clips.slice(0, i + 1), copy, ...p.clips.slice(i + 1)] }; });
    setSelection({ kind: "clip", id: copy.id });
  }

  function addText() {
    const o: TextOverlay = { id: uid(), text: "Your text here", start: Math.min(time, Math.max(0, total - 1)), end: Math.min(total || 3, time + 3), pos: "top", size: "m", style: "box" };
    update((p) => ({ ...p, texts: [...p.texts, o] }));
    setSelection({ kind: "text", id: o.id });
  }

  async function makeCaptions() {
    setCapError(undefined);
    try {
      const have = { ...transcripts };
      const needs = project.clips.filter((c) => { const a = assets.get(c.assetId); return a?.kind === "video" && a.hasAudio && c.volume > 0; });
      if (!needs.length) throw new Error("None of the clips has sound to caption.");
      let done = 0;
      for (const c of needs) {
        const a = assets.get(c.assetId)!;
        const covered = (have[a.id] ?? []).some((l) => l.start < c.out && l.end > c.in);
        if (covered) continue;
        if (!aiEnabled) throw new Error("Captions need the free AI key (Settings).");
        setCapBusy(`Listening to clip ${++done}…`);
        const lines = await transcribe(a, (d, n) => setCapBusy(`Listening… ${d} of ${n}`), [{ start: c.in, end: c.out }]);
        have[a.id] = [...(have[a.id] ?? []), ...lines].sort((x, y) => x.start - y.start);
        if (c.in <= 0.5 && c.out >= a.duration - 0.5) saveTranscript(a, have[a.id]);
      }
      setTranscripts(have);
      const st = clipStarts(project);
      const caps = project.clips.flatMap((c, i) => (have[c.assetId] ? captionsFor(have[c.assetId], c.in, c.out, st[i]) : []));
      if (!caps.length) throw new Error("No speech was found in these clips.");
      update((p) => ({ ...p, captions: caps, showCaptions: true }));
    } catch (e) {
      setCapError((e as Error).message);
    } finally {
      setCapBusy(null);
    }
  }

  const videoAssets = [...assets.values()].filter((a) => a.kind === "video");
  const exportName = draft?.title || first?.name || "Tables video";

  const restoreBanner = saved && (
    <div role="status" className="card flex flex-wrap items-center gap-3 border-accent bg-accent-soft p-4 text-sm">
      <span className="min-w-0 flex-1">
        <strong>Pick up where you left off?</strong> An edit from {new Date(saved.savedAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} with {saved.project.clips.length} clip{saved.project.clips.length === 1 ? "" : "s"} is saved on this device.
      </span>
      <button type="button" className="btn-primary" onClick={restoreSaved}>Restore</button>
      <button type="button" className="btn-ghost" onClick={discardSaved}>Discard</button>
    </div>
  );
  const missingBanner = missing.length > 0 && (
    <div role="status" className="card flex flex-wrap items-center gap-3 border-warn/40 bg-warn-soft p-4 text-sm text-warn">
      <span className="min-w-0 flex-1">
        <strong>Add these files again to finish restoring:</strong> {missing.map((m) => m.name).join(", ")}. They&apos;ll slot back into their clips.
      </span>
      <button type="button" className="btn-ghost" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add files</button>
    </div>
  );

  if (!supported) return <p className="card p-6 text-sm">This browser can&apos;t edit video. Please open Tables in a recent Chrome, Edge or Safari, ideally on a laptop.</p>;

  if (!project.clips.length && !adding) {
    return (
      <div className="space-y-3">
        {restoreBanner}
        <p className="text-sm text-muted">Start by adding videos and photos. You can add more at any time.</p>
        <AddMedia library={library} picker={picker} onAdd={addAssets} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {leaveTo && (
        <Modal title="Leave the editor?" onClose={() => setLeaveTo(undefined)} size="sm">
          <p className="text-sm text-muted">Your edit is kept on this device, but you&apos;ll need to add the videos and photos again.</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" data-autofocus className="btn-ghost" onClick={() => setLeaveTo(undefined)}>Stay</button>
            <button type="button" className="btn-primary" onClick={() => { const to = leaveTo; setLeaveTo(undefined); router.push(to); }}>Leave</button>
          </div>
        </Modal>
      )}
      {/* Hidden players that feed the preview */}
      {videoAssets.map((a) => (
        <video key={a.id} src={a.url} preload="auto" playsInline className="hidden"
          ref={(el) => { if (el) videos.current.set(a.id, el); else videos.current.delete(a.id); }} />
      ))}
      {musicUrl && <audio ref={musicEl} src={musicUrl} loop preload="auto" />}
      {restoreBanner}
      {missingBanner}

      {adding && (
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between"><h3 className="font-extrabold">Add videos and photos</h3>
            <button type="button" className="btn-ghost text-xs" onClick={() => setAdding(false)}><X className="h-3.5 w-3.5" /> Close</button></div>
          <AddMedia library={library} picker={picker} onAdd={addAssets} />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-3">
          <div className="card p-3">
            <div className="flex justify-center rounded-2xl bg-[#111112] p-3">
              <canvas ref={canvas} width={pw} height={ph} className="max-h-[52vh] w-auto max-w-full cursor-pointer rounded-lg" style={{ aspectRatio: `${pw} / ${ph}` }} onClick={() => setPlay(!playing)} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-ghost px-3" onClick={() => seek(0)} title="Back to the start"><SkipBack className="h-4 w-4" /></button>
              <button type="button" className="btn-lime" onClick={() => setPlay(!playing)}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{playing ? "Pause" : "Play"}</button>
              <span className="font-mono text-sm tabular-nums">{clockTime(time, true)} <span className="text-muted">/ {clockTime(total, true)}</span></span>
              <span className="flex-1" />
              <button type="button" className="btn-ghost" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Media</button>
              <button type="button" className="btn-ghost" onClick={addText}><Type className="h-4 w-4" /> Text</button>
              <button type="button" className="btn-ghost" onClick={split} title="Cut the clip under the playhead in two"><Scissors className="h-4 w-4" /> Split</button>
              <button type="button" className="btn-ghost" onClick={undo} disabled={!past.length}><Undo2 className="h-4 w-4" /> Undo</button>
            </div>
          </div>

          <div>
            <Timeline project={project} assets={assets} time={time} onSeek={seek} selection={selection} onSelect={setSelection} pps={pps}
              onTrim={trim} onText={(id, start, end) => setText(id, { start, end })} onDragStart={() => setPast((h) => [...h.slice(-40), projectRef.current])}
              onMoveClip={(id, dir) => moveClip(dir, id)} />
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
              <span>Click a clip to select it, then drag its lime edges to trim. Drag text blocks to move them. Space plays and pauses. With the keyboard: Tab to a clip or text, then use the arrow keys to move it (Shift for bigger steps).</span>
              <span className="flex shrink-0 items-center gap-1">
                <button type="button" aria-label="Zoom out" className="grid h-8 w-8 place-items-center rounded-full hover:bg-surface-2 pointer-coarse:h-10 pointer-coarse:w-10" onClick={() => setPps((v) => Math.max(4, v / 1.5))} title="Zoom out"><ZoomOut className="h-4 w-4" /></button>
                <button type="button" aria-label="Zoom in" className="grid h-8 w-8 place-items-center rounded-full hover:bg-surface-2 pointer-coarse:h-10 pointer-coarse:w-10" onClick={() => setPps((v) => Math.min(240, v * 1.5))} title="Zoom in"><ZoomIn className="h-4 w-4" /></button>
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {selClip && (() => {
            const a = assets.get(selClip.assetId);
            const i = project.clips.findIndex((c) => c.id === selClip.id);
            return (
              <Section title={a?.kind === "image" ? "Photo" : "Clip"}>
                <p className="mb-2 truncate text-xs text-muted">{a?.name} · {clockTime(clipLength(selClip), true)}{a?.kind === "video" ? ` (from ${clockTime(selClip.in)} to ${clockTime(selClip.out)})` : ""}</p>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  <button type="button" className="btn-ghost px-2.5 text-xs" onClick={() => moveClip(-1)} disabled={i <= 0} title="Move earlier"><ArrowLeft className="h-3.5 w-3.5" /></button>
                  <button type="button" className="btn-ghost px-2.5 text-xs" onClick={() => moveClip(1)} disabled={i >= project.clips.length - 1} title="Move later"><ArrowRight className="h-3.5 w-3.5" /></button>
                  <button type="button" className="btn-ghost text-xs" onClick={duplicate}><Copy className="h-3.5 w-3.5" /> Duplicate</button>
                  <button type="button" className="btn-ghost text-xs" onClick={removeSelection}><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                </div>
                {a?.kind === "image" && (
                  <Slider label={`Shows for ${clipLength(selClip).toFixed(1)} s`} min={0.5} max={15} step={0.5} value={clipLength(selClip)} onChange={(v) => setClip(selClip.id, { in: 0, out: v })} />
                )}
                <Slider label="Left ↔ right" min={0} max={1} step={0.01} value={selClip.framing.x} onChange={(x) => setClip(selClip.id, { framing: { ...selClip.framing, x } })} />
                <Slider label="Up ↕ down" min={0} max={1} step={0.01} value={selClip.framing.y} onChange={(y) => setClip(selClip.id, { framing: { ...selClip.framing, y } })} />
                <Slider label="Zoom" min={1} max={2} step={0.01} value={selClip.zoom} onChange={(zoom) => setClip(selClip.id, { zoom })} />
                {a?.kind === "video" && a.hasAudio && (
                  <Slider label={`Sound ${Math.round(selClip.volume * 100)}%`} min={0} max={1.5} step={0.05} value={selClip.volume} onChange={(volume) => setClip(selClip.id, { volume })} />
                )}
              </Section>
            );
          })()}

          {selText && (
            <Section title="Text" icon={<Type className="h-4 w-4" />}>
              <textarea className="input text-sm" rows={2} value={selText.text} onChange={(e) => setText(selText.id, { text: e.target.value })} />
              <div className="mt-2 space-y-2">
                <Pills value={selText.style} options={STYLES} onChange={(style) => setText(selText.id, { style }, true)} />
                <Pills value={selText.pos} options={POSITIONS} onChange={(pos) => setText(selText.id, { pos }, true)} />
                <Pills value={selText.size} options={[{ id: "s", label: "Small" }, { id: "m", label: "Medium" }, { id: "l", label: "Large" }] as const} onChange={(size) => setText(selText.id, { size }, true)} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                <button type="button" className="rounded-full bg-surface-2 px-2.5 py-1" onClick={() => setText(selText.id, { start: Math.min(time, selText.end - 0.3) }, true)}>Start here ({clockTime(selText.start, true)})</button>
                <button type="button" className="rounded-full bg-surface-2 px-2.5 py-1" onClick={() => setText(selText.id, { end: Math.max(time, selText.start + 0.3) }, true)}>End here ({clockTime(selText.end, true)})</button>
                <button type="button" className="ml-auto text-accent" onClick={removeSelection} title="Remove"><Trash2 className="h-4 w-4" /></button>
              </div>
            </Section>
          )}

          <Section title="Shape">
            <Pills value={project.aspect} options={ASPECTS} onChange={(aspect) => update((p) => ({ ...p, aspect }))} />
            <p className="mt-2 text-xs text-muted">{ASPECTS.find((a) => a.id === project.aspect)?.hint}. Select a clip to change its framing.</p>
            <div className="mt-3">
              <p className="mb-1 text-xs font-semibold">Between clips</p>
              <Pills value={project.transition} options={[{ id: "cut", label: "Straight cut" }, { id: "fade", label: "Fade" }] as const} onChange={(transition) => update((p) => ({ ...p, transition }))} />
            </div>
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
                <button type="button" className="mt-2 text-xs font-semibold text-accent" onClick={makeCaptions} disabled={!!capBusy}>Redo captions after changing clips</button>
              </>
            ) : (
              <>
                <p className="mb-3 text-xs text-muted">Words on screen as they&apos;re spoken. Most people watch without sound.</p>
                <button type="button" className="btn-ghost w-full" onClick={makeCaptions} disabled={!!capBusy}>
                  {capBusy ? <><Loader2 className="h-4 w-4 animate-spin" /> {capBusy}</> : <><Captions className="h-4 w-4" /> Add captions with AI</>}
                </button>
              </>
            )}
            {capBusy && project.captions.length > 0 && <p className="mt-2 flex items-center gap-2 text-xs"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {capBusy}</p>}
            {capError && <p className="mt-2 text-xs text-accent">{capError}</p>}
          </Section>

          <Section title="Logo">
            <Pills value={project.logo ?? "none"} options={[{ id: "none", label: "None" }, { id: "tl", label: "Top left" }, { id: "tr", label: "Top right" }, { id: "bl", label: "Bottom left" }, { id: "br", label: "Bottom right" }] as const}
              onChange={(v) => update((p) => ({ ...p, logo: v === "none" ? null : v }))} />
          </Section>

          <Section title="Music" icon={<Music className="h-4 w-4" />}>
            {project.music ? (
              <>
                <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate">♪ {project.music.name}</span>
                  <button type="button" className="text-xs font-semibold text-accent" onClick={() => update((p) => ({ ...p, music: null }))}>Remove</button></div>
                <Slider label={`Music ${Math.round(project.music.volume * 100)}%`} min={0} max={1} step={0.05} value={project.music.volume}
                  onChange={(volume) => update((p) => ({ ...p, music: p.music && { ...p.music, volume } }), false)} />
              </>
            ) : (
              <label className="btn-ghost w-full cursor-pointer"><Music className="h-4 w-4" /> Add background music
                <input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) update((p) => ({ ...p, music: { file: f, name: f.name, volume: 0.25 } })); e.target.value = ""; }} />
              </label>
            )}
            <p className="mt-2 text-xs text-muted">Loops to fill the video and fades out at the end. Only use music the church has the rights to.</p>
          </Section>

          <Section title="Export">
            <div className="mb-2"><Pills value={project.quality} options={[{ id: "1080", label: "1080p (best)" }, { id: "720", label: "720p (faster)" }] as const} onChange={(quality) => update((p) => ({ ...p, quality }))} /></div>
            <p className="mb-3 text-xs text-muted">{out.width}×{out.height} · {clockTime(total)} long · MP4 that every platform accepts</p>
            {missing.length ? (
              <p className="text-xs text-warn">Add the missing files (see the note at the top) before exporting.</p>
            ) : (
              <ExportBox assets={assets} project={project} name={exportName} canUpload={canUpload} draft={draft} />
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
