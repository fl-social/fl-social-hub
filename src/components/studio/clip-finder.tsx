"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Play, Sparkles, Zap } from "lucide-react";
import type { Asset, LibraryItem } from "@/lib/studio/assets";
import { studioSupported } from "@/lib/studio/assets";
import type { PickerConfig } from "@/lib/studio/picker";
import { cachedTranscript, transcribe, saveTranscript } from "@/lib/studio/transcribe";
import { sendToEditor } from "@/lib/studio/handoff";
import { captionsFor, clockTime, emptyProject, newClip, uid, type ClipIdea, type Line, type Project } from "@/lib/studio/types";
import { AddMedia } from "./add-media";
import { CopyButton } from "@/components/copy-button";
import { ExportBox } from "./export-box";

/** The ready-made edit for a suggested clip: vertical, captions on, hook as a title for the first seconds, logo. */
export function clipProject(source: Asset, idea: ClipIdea, lines: Line[] | null): Project {
  const len = idea.end - idea.start;
  return {
    ...emptyProject(),
    clips: [newClip(source.id, idea.start, idea.end)],
    captions: lines ? captionsFor(lines, idea.start, idea.end, 0) : [],
    texts: idea.hook ? [{ id: uid(), text: idea.hook, start: 0, end: Math.min(len, 3.5), pos: "top", size: "m", style: "lime" }] : [],
    logo: "tr",
  };
}

/** The AI clip cutter page: pick one long recording, then let the AI find the clips. */
export function ClipCutter({ library, picker, aiEnabled, canUpload }: { library: LibraryItem[]; picker: PickerConfig | null; aiEnabled: boolean; canUpload: boolean }) {
  const router = useRouter();
  const [supported, setSupported] = useState(true);
  const [source, setSource] = useState<Asset | null>(null);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [ideas, setIdeas] = useState<ClipIdea[]>([]);
  const handedOff = useRef(false);
  useEffect(() => setSupported(studioSupported()), []);
  useEffect(() => () => { if (!handedOff.current) source?.dispose(); }, [source]);

  if (!supported) return <p className="card p-6 text-sm">This browser can&apos;t edit video. Please open Tables in a recent Chrome, Edge or Safari, ideally on a laptop.</p>;
  if (!source) {
    return (
      <AddMedia single videosOnly library={library} picker={picker}
        onAdd={([a]) => { setSource(a); setLines(cachedTranscript(a)); setIdeas([]); }} />
    );
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">{source.name}</p>
          <p className="text-xs text-muted">{clockTime(source.duration)} · {source.width}×{source.height}{source.hasAudio ? "" : " · no sound"}</p>
        </div>
        <button type="button" className="btn-ghost" onClick={() => setSource(null)}>Open another video</button>
      </div>
      <ClipFinder source={source} lines={lines} onLines={setLines} ideas={ideas} onIdeas={setIdeas} aiEnabled={aiEnabled} canUpload={canUpload}
        onEdit={(idea) => {
          handedOff.current = true;
          sendToEditor({ assets: [source], project: clipProject(source, idea, lines), draft: { title: idea.title, caption: idea.caption }, transcripts: lines ? { [source.id]: lines } : undefined });
          router.push("/studio/editor");
        }} />
    </div>
  );
}

export function ClipFinder({ source, lines, onLines, ideas, onIdeas, onEdit, aiEnabled, canUpload }: {
  source: Asset;
  lines: Line[] | null;
  onLines: (l: Line[]) => void;
  ideas: ClipIdea[];
  onIdeas: (c: ClipIdea[]) => void;
  onEdit: (idea: ClipIdea) => void;
  aiEnabled: boolean;
  canUpload: boolean;
}) {
  const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [count, setCount] = useState(6);
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [quick, setQuick] = useState<Record<number, boolean>>({});
  const [previewing, setPreviewing] = useState<number | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const minutes = Math.ceil(source.duration / 60);
  const assetMap = useMemo(() => new Map([[source.id, source]]), [source]);

  async function find() {
    setError(undefined);
    try {
      let tr = lines;
      if (!tr) {
        setBusy("Listening to the video…");
        tr = await transcribe(source, (d, n) => setBusy(`Listening to the video… part ${d} of ${n}`));
        if (!tr.length) throw new Error("No speech was found in this video.");
        saveTranscript(source, tr);
        onLines(tr);
      }
      setBusy("Picking the best moments…");
      const res = await fetch("/api/studio/clips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: tr, duration: source.duration, count, length, focus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The AI couldn't pick clips just now.");
      if (!data.clips?.length) throw new Error("The AI didn't find clip-worthy moments. Try a different length or tell it what to look for.");
      onIdeas(data.clips);
      setQuick({});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function preview(i: number, idea: ClipIdea) {
    const v = player.current;
    if (!v) return;
    setPreviewing(i);
    v.currentTime = idea.start;
    v.play();
  }

  if (!aiEnabled) {
    return <p className="card p-5 text-sm text-muted">The clip finder uses the free AI key, which hasn&apos;t been added yet. An admin can add it in Settings. You can still edit by hand in the Editor tab.</p>;
  }
  if (!source.hasAudio) {
    return <p className="card p-5 text-sm text-muted">This video has no sound, so there&apos;s nothing for the AI to listen to. Use the Editor tab instead.</p>;
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="space-y-4">
        <section className="card p-4">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-extrabold"><Sparkles className="h-4 w-4 text-accent" /> Find clips with AI</h3>
          <p className="mb-4 text-xs text-muted">
            The AI listens to the whole {minutes}-minute video, then picks the moments that will work best as Reels, TikToks and Shorts.
            {!lines && ` Listening takes roughly ${Math.max(1, Math.round(minutes / 10))}–${Math.max(2, Math.round(minutes / 5))} minutes; it's saved on this device so it only happens once.`}
          </p>
          <label className="mb-1 block text-xs font-semibold">Clip length</label>
          <div className="mb-3 flex gap-1.5">
            {([["short", "15–30 s"], ["medium", "30–60 s"], ["long", "60–90 s"]] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setLength(id)} className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold ${length === id ? "bg-accent text-accent-ink" : "bg-surface-2"}`}>{label}</button>
            ))}
          </div>
          <label className="mb-1 block text-xs font-semibold">How many</label>
          <input type="range" min={2} max={10} value={count} onChange={(e) => setCount(+e.target.value)} className="w-full accent-[var(--color-accent)]" />
          <p className="mb-3 text-xs text-muted">Up to {count} clips</p>
          <label className="mb-1 block text-xs font-semibold">Anything to look for? (optional)</label>
          <input className="input mb-4 text-sm" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. the part about prayer, testimonies, the altar call" />
          <button type="button" className="btn-lime w-full" onClick={find} disabled={!!busy}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Working…</> : ideas.length ? "Find clips again" : "Find clips"}
          </button>
          {busy && <p className="mt-2 text-xs text-muted">{busy} Keep this tab open.</p>}
          {error && <p className="mt-2 text-xs text-accent">{error}</p>}
          {lines && !busy && <p className="mt-2 text-xs text-muted">Transcript ready ({lines.length} lines), so this will be quick.</p>}
        </section>
        <section className="card p-3">
          <video ref={player} src={source.url} controls playsInline className="w-full rounded-xl bg-black"
            onTimeUpdate={(e) => { const i = previewing; if (i != null && ideas[i] && e.currentTarget.currentTime >= ideas[i].end) { e.currentTarget.pause(); setPreviewing(null); } }} />
          <p className="mt-2 text-center text-xs text-muted">{previewing != null ? `Previewing clip ${previewing + 1}` : "Press ▶ Preview on a clip to watch it here"}</p>
        </section>
      </div>

      <div className="min-w-0">
        {!ideas.length ? (
          <div className="card grid min-h-60 place-items-center p-8 text-center text-sm text-muted">
            {busy ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {busy}</span> : "Suggested clips will show up here."}
          </div>
        ) : (
          <ul className="space-y-3">
            {ideas.map((c, i) => (
              <li key={`${c.start}-${i}`} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-lime px-2 py-0.5 text-xs font-bold text-lime-ink" title="How likely it is to do well, out of 10">{c.score}/10</span>
                      <h4 className="font-extrabold">{c.title}</h4>
                    </div>
                    <p className="mt-1 text-xs text-muted">{clockTime(c.start)}–{clockTime(c.end)} · {Math.round(c.end - c.start)} seconds</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className="btn-ghost text-xs" onClick={() => preview(i, c)}><Play className="h-3.5 w-3.5" /> Preview</button>
                    <button type="button" className="btn-ghost text-xs" onClick={() => onEdit(c)}><Pencil className="h-3.5 w-3.5" /> Edit</button>
                    {!quick[i] && <button type="button" className="btn-ghost text-xs" onClick={() => setQuick((q) => ({ ...q, [i]: true }))} title="Vertical, captions on, hook at the top, logo"><Zap className="h-3.5 w-3.5" /> Make it now</button>}
                  </div>
                </div>
                <p className="mt-2 text-sm"><span className="font-semibold">On-screen hook:</span> {c.hook}</p>
                <p className="mt-1 text-sm text-muted">{c.why}</p>
                <div className="mt-2 rounded-xl bg-surface-2 p-3 text-sm">
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold text-muted">Suggested caption <CopyButton text={c.caption} label="Copy" /></div>
                  <p className="whitespace-pre-wrap">{c.caption}</p>
                </div>
                {quick[i] && (
                  <div className="mt-3">
                    <ExportBox assets={assetMap} project={clipProject(source, c, lines)} name={c.title} canUpload={canUpload} autoStart draft={{ title: c.title, caption: c.caption }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
