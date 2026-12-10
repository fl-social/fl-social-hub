"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, Loader2, Send, UploadCloud, X } from "lucide-react";
import { render } from "@/lib/studio/engine";
import type { Asset } from "@/lib/studio/assets";
import type { Project } from "@/lib/studio/types";
import { clockTime, projectLength } from "@/lib/studio/types";
import { uploadOne } from "@/components/uploader";
import { fmtSize } from "@/components/ui";

/** Draft text handed to the New post page when a finished video goes straight into a post. */
export const STUDIO_DRAFT_KEY = "tables:studio-draft";

type State =
  | { kind: "idle" }
  | { kind: "rendering"; done: number; stage: string; startedAt: number }
  | { kind: "ready"; file: File; url: string }
  | { kind: "error"; message: string };

/** Export button, progress, and what to do with the finished file. */
export function ExportBox({ assets, project, name, label = "Export video", draft, canUpload, autoStart }: {
  assets: Map<string, Asset>; project: Project; name?: string; label?: string; canUpload: boolean; autoStart?: boolean;
  /** Title and caption to pre-fill when making a post from this video. */
  draft?: { title?: string; caption?: string };
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [saved, setSaved] = useState<{ id: string } | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string>();
  const abort = useRef<AbortController | null>(null);
  const started = useRef(false);

  async function start() {
    abort.current?.abort();
    const mine = new AbortController();
    abort.current = mine;
    const current = () => abort.current === mine;
    setSaved(null);
    setSaveError(undefined);
    const startedAt = Date.now();
    setState({ kind: "rendering", done: 0, stage: "Getting ready", startedAt });
    try {
      const file = await render(project, assets, (p) => { if (current()) setState({ kind: "rendering", done: p.done, stage: p.stage, startedAt }); }, mine.signal, name);
      if (current()) setState({ kind: "ready", file, url: URL.createObjectURL(file) });
    } catch (e) {
      const err = e as Error;
      if (current()) setState(err.name === "AbortError" ? { kind: "idle" } : { kind: "error", message: err.message || "Something went wrong while making the video." });
    }
  }

  useEffect(() => {
    if (autoStart && !started.current) { started.current = true; start(); }
    return () => { abort.current?.abort(); abort.current = null; started.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { if (state.kind === "ready") URL.revokeObjectURL(state.url); }, [state]);

  async function save() {
    if (state.kind !== "ready") return;
    setSaving(0);
    setSaveError(undefined);
    try {
      const item = await uploadOne(state.file, (p) => setSaving(p));
      setSaved({ id: item.id });
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  function toPost() {
    if (draft) sessionStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify(draft));
  }

  const length = projectLength(project);

  if (state.kind === "rendering") {
    const secs = (Date.now() - state.startedAt) / 1000;
    const left = state.done > 0.05 ? (secs / state.done) * (1 - state.done) : null;
    return (
      <div className="rounded-2xl bg-surface-2 p-4">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin" /> {state.stage}…</span>
          <span className="text-muted">{Math.round(state.done * 100)}%{left != null && left > 2 ? ` · about ${left < 60 ? `${Math.round(left)} s` : `${Math.round(left / 60)} min`} left` : ""}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${state.done * 100}%` }} /></div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-xs text-muted">Made on this device. Keep this tab open until it finishes.</p>
          <button type="button" className="btn-ghost text-xs" onClick={() => { abort.current?.abort(); abort.current = null; setState({ kind: "idle" }); }}><X className="h-3.5 w-3.5" /> Cancel</button>
        </div>
      </div>
    );
  }

  if (state.kind === "ready") {
    return (
      <div className="rounded-2xl bg-surface-2 p-4">
        <video src={state.url} controls playsInline className="mx-auto max-h-80 rounded-xl bg-black" />
        <p className="mt-2 text-center text-xs text-muted">{state.file.name} · {fmtSize(state.file.size)} · {clockTime(length)}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <a href={state.url} download={state.file.name} className="btn-ghost"><Download className="h-4 w-4" /> Download</a>
          {canUpload && !saved && (
            <button type="button" className="btn-ghost" onClick={save} disabled={saving != null}>
              {saving != null ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving {Math.round(saving * 100)}%</> : <><UploadCloud className="h-4 w-4" /> Save to Media</>}
            </button>
          )}
          {saved && (
            <Link href={`/posts/new?media=${saved.id}`} onClick={toPost} className="btn-lime"><Send className="h-4 w-4" /> Make a post with it</Link>
          )}
          <button type="button" className="btn-ghost" onClick={start}>Export again</button>
        </div>
        {saved && <p className="mt-2 text-center text-xs text-ok">Saved to Media (the church&apos;s Google Drive).</p>}
        {saveError && <p className="mt-2 text-center text-xs text-accent">{saveError}</p>}
      </div>
    );
  }

  return (
    <div>
      <button type="button" className="btn-lime w-full" onClick={start} disabled={length < 0.5}>{label}</button>
      {state.kind === "error" && <p className="mt-2 text-sm text-accent">{state.message}</p>}
    </div>
  );
}
