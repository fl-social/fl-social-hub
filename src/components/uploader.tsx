"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { MediaItem } from "@/lib/types";

const CHUNK = 16 * 1024 * 1024; // multiple of 256 KB, as Drive requires

type Job = { name: string; progress: number; error?: string; done?: boolean };

function putChunk(url: string, blob: Blob, start: number, total: number, onProgress: (loaded: number) => void) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Range", `bytes ${start}-${start + blob.size - 1}/${total}`);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new Error("Network error while uploading"));
    xhr.send(blob);
  });
}

/** A video's length in ms, read in the browser (Drive often hasn't worked it out when the upload ends). */
function videoDurationMs(file: File): Promise<number | undefined> {
  if (!file.type.startsWith("video/")) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (ms?: number) => { URL.revokeObjectURL(url); v.removeAttribute("src"); resolve(ms); };
    const timer = setTimeout(() => done(undefined), 10_000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => { clearTimeout(timer); done(Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 1000) : undefined); };
    v.onerror = () => { clearTimeout(timer); done(undefined); };
    v.src = url;
  });
}

export async function uploadOne(file: File, onProgress: (p: number) => void = () => {}): Promise<MediaItem> {
  const start = await fetch("/api/media/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, mimeType: file.type, size: file.size }),
  });
  const s = await start.json();
  if (!start.ok) throw new Error(s.error ?? "Could not start upload");
  const durationMs = await videoDurationMs(file);

  if (s.mode === "local") {
    const fd = new FormData();
    fd.append("file", file);
    if (durationMs) fd.append("durationMs", String(durationMs));
    const r = await fetch("/api/media/local", { method: "POST", body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? "Upload failed");
    onProgress(1);
    return j;
  }

  let offset = 0;
  let driveFileId: string | undefined;
  while (offset < file.size) {
    const blob = file.slice(offset, Math.min(offset + CHUNK, file.size));
    let attempt = 0;
    let res: { status: number; body: string } | null = null;
    while (!res) {
      try {
        res = await putChunk(s.uploadUrl, blob, offset, file.size, (l) => onProgress((offset + l) / file.size));
      } catch (e) {
        if (++attempt >= 3) throw e;
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
    if (res.status === 200 || res.status === 201) {
      driveFileId = JSON.parse(res.body).id;
      break;
    }
    if (res.status !== 308) throw new Error(`Drive rejected the upload (${res.status})`);
    offset += blob.size;
  }
  if (!driveFileId) throw new Error("Upload did not complete");
  const done = await fetch("/api/media/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ driveFileId, durationMs }),
  });
  const item = await done.json();
  if (!done.ok) throw new Error(item.error ?? "Could not register upload");
  onProgress(1);
  return item;
}

export function Uploader({ onUploaded, compact }: { onUploaded?: (m: MediaItem) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [drag, setDrag] = useState(false);
  const router = useRouter();

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    const base = jobs.length;
    setJobs((j) => [...j, ...list.map((f) => ({ name: f.name, progress: 0 }))]);
    for (const [i, f] of list.entries()) {
      const idx = base + i;
      const set = (patch: Partial<Job>) => setJobs((j) => j.map((x, k) => (k === idx ? { ...x, ...patch } : x)));
      try {
        const item = await uploadOne(f, (p) => set({ progress: p }));
        set({ done: true, progress: 1 });
        onUploaded?.(item);
      } catch (e) {
        set({ error: (e as Error).message });
      }
    }
    router.refresh();
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files); }}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition ${
          drag ? "border-accent bg-accent-soft" : "border-line bg-surface"
        } ${compact ? "px-4 py-5" : "px-6 py-10"}`}
      >
        <p className="text-sm">Drag photos or videos here</p>
        <p className="mb-3 text-xs text-muted">They&apos;re stored in the church&apos;s Google Drive</p>
        <button type="button" className="btn-ghost" onClick={() => input.current?.click()}>Choose files</button>
        <input
          ref={input}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => { handle(e.target.files); e.target.value = ""; }}
        />
      </div>
      {jobs.length > 0 && (
        <ul className="mt-3 space-y-2">
          {jobs.map((j, i) => (
            <li key={i} className="text-sm">
              <div className="flex justify-between gap-2">
                <span className="truncate">{j.name}</span>
                <span className={j.error ? "text-accent" : "text-muted"}>
                  {j.error ? "Failed" : j.done ? "Done" : `${Math.round(j.progress * 100)}%`}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded bg-surface-2">
                <div className={`h-full ${j.error ? "bg-accent" : "bg-ok"}`} style={{ width: `${j.progress * 100}%` }} />
              </div>
              {j.error && <p className="mt-1 text-xs text-accent">{j.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
