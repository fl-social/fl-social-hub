"use client";

import { useEffect, useState } from "react";
import { Film, FolderOpen, Loader2, Scissors, Sparkles, Upload } from "lucide-react";
import { openFile, openLibrary, studioSupported, type Source } from "@/lib/studio/engine";
import { cachedTranscript, saveTranscript } from "@/lib/studio/transcribe";
import { clockTime, newProject, type ClipIdea, type Line, type Project } from "@/lib/studio/types";
import { Editor } from "./editor";
import { ClipFinder, clipProject } from "./clip-finder";

type LibraryVideo = { id: string; name: string; size: number };

export function Studio({ library, aiEnabled, canUpload }: { library: LibraryVideo[]; aiEnabled: boolean; canUpload: boolean }) {
  const [supported, setSupported] = useState(true);
  const [source, setSource] = useState<Source | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  const [tab, setTab] = useState<"clips" | "edit">("clips");
  const [lines, setLines] = useState<Line[] | null>(null);
  const [ideas, setIdeas] = useState<ClipIdea[]>([]);
  /** Changing the key starts the editor fresh with a new project. */
  const [edit, setEdit] = useState<{ key: number; project: Project; draft?: { title?: string; caption?: string } } | null>(null);

  useEffect(() => setSupported(studioSupported()), []);
  useEffect(() => () => source?.dispose(), [source]);

  async function open(fn: () => Promise<Source>) {
    setOpening(true);
    setError(undefined);
    try {
      const s = await fn();
      source?.dispose();
      setSource(s);
      setLines(cachedTranscript(s));
      setIdeas([]);
      setEdit({ key: Date.now(), project: newProject(s.duration) });
      // Long recordings are usually for clipping; short ones for editing.
      setTab(s.duration > 300 && aiEnabled && s.hasAudio ? "clips" : "edit");
    } catch (e) {
      setError((e as Error).message || "Couldn't open that video.");
    } finally {
      setOpening(false);
    }
  }

  if (!supported) {
    return (
      <div className="card p-6 text-sm">
        <p className="font-semibold">This browser can&apos;t edit video.</p>
        <p className="mt-1 text-muted">The Studio makes videos on your own device using features in recent versions of Chrome, Edge and Safari. Please open Tables in one of those, ideally on a laptop.</p>
      </div>
    );
  }

  if (!source) {
    return (
      <div className="grid gap-5 md:grid-cols-2">
        <label className={`card card-hover flex cursor-pointer flex-col items-center justify-center gap-3 p-10 text-center ${opening ? "pointer-events-none opacity-60" : ""}`}>
          {opening ? <Loader2 className="h-8 w-8 animate-spin text-accent" /> : <Upload className="h-8 w-8 text-accent" />}
          <span className="font-extrabold">{opening ? "Opening…" : "Open a video from this device"}</span>
          <span className="text-xs text-muted">Fastest. A full service recording or a short clip; it stays on your device until you save the result.</span>
          <input type="file" accept="video/*" className="hidden" disabled={opening} onChange={(e) => { const f = e.target.files?.[0]; if (f) open(() => openFile(f)); e.target.value = ""; }} />
        </label>
        <div className="card p-5">
          <h3 className="mb-1 flex items-center gap-2 font-extrabold"><FolderOpen className="h-4 w-4" /> Or pick one from Media</h3>
          <p className="mb-3 text-xs text-muted">Read from the church&apos;s Google Drive as it plays, so big files are slower than opening them from your device.</p>
          {library.length ? (
            <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {library.map((m) => (
                <li key={m.id}>
                  <button type="button" disabled={opening} onClick={() => open(() => openLibrary(m))} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-surface-2">
                    <Film className="h-4 w-4 shrink-0 text-muted" /> <span className="truncate">{m.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted">{(m.size / 1e6).toFixed(0)} MB</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No videos in Media yet.</p>}
        </div>
        {error && <p className="text-sm text-accent md:col-span-2">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">{source.name}</p>
          <p className="text-xs text-muted">{clockTime(source.duration)} · {source.width}×{source.height}{source.hasAudio ? "" : " · no sound"}</p>
        </div>
        <div className="flex rounded-full bg-surface-2 p-1">
          <button type="button" onClick={() => setTab("clips")} className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${tab === "clips" ? "bg-accent text-accent-ink" : ""}`}><Sparkles className="h-4 w-4" /> Find clips</button>
          <button type="button" onClick={() => setTab("edit")} className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${tab === "edit" ? "bg-accent text-accent-ink" : ""}`}><Scissors className="h-4 w-4" /> Editor</button>
        </div>
        <button type="button" className="btn-ghost" onClick={() => { setSource(null); setEdit(null); }}>Open another video</button>
      </div>

      <div className={tab === "clips" ? "" : "hidden"}>
        <ClipFinder
          source={source} lines={lines} onLines={setLines} ideas={ideas} onIdeas={setIdeas} aiEnabled={aiEnabled} canUpload={canUpload}
          onEdit={(idea) => { setEdit({ key: Date.now(), project: clipProject(source, idea, lines), draft: { title: idea.title, caption: idea.caption } }); setTab("edit"); }}
        />
      </div>
      {edit && (
        <div className={tab === "edit" ? "" : "hidden"}>
        <Editor key={edit.key} source={source} initial={edit.project} draft={edit.draft} lines={lines} aiEnabled={aiEnabled} canUpload={canUpload}
          onLines={(l) => { setLines(l); saveTranscript(source, l); }} />
        </div>
      )}
    </div>
  );
}
