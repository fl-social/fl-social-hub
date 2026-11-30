"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import type { MediaItem } from "@/lib/types";
import { uploadOne } from "./uploader";
import { MediaThumb } from "./media-thumb";

type Thumb = { mediaId: string; frameTime?: number } | undefined;

/** Pick a cover: capture a frame from the post's video, or upload a custom image. */
export function ThumbnailPicker({
  video, value, onChange, library, onUploaded, canUpload, appliesTo,
}: {
  video?: MediaItem;
  value: Thumb;
  onChange: (t: Thumb) => void;
  library: MediaItem[];
  onUploaded: (m: MediaItem) => void;
  canUpload: boolean;
  appliesTo: string[];
}) {
  const vid = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [time, setTime] = useState(value?.frameTime ?? 0);
  const [duration, setDuration] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const current = value ? library.find((m) => m.id === value.mediaId) : undefined;

  async function captureFrame() {
    const v = vid.current;
    if (!v) return;
    setBusy("Capturing frame…");
    setError(undefined);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext("2d")!.drawImage(v, 0, 0);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      if (!blob) throw new Error("Couldn't capture that frame.");
      const name = `${(video?.name ?? "video").replace(/\.[^.]+$/, "")}-cover-${Math.round(time)}s.jpg`;
      const item = await uploadOne(new File([blob], name, { type: "image/jpeg" }));
      onUploaded(item);
      onChange({ mediaId: item.id, frameTime: time });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  async function uploadCustom(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Choose an image file (JPG or PNG)."); return; }
    setBusy("Uploading thumbnail…");
    setError(undefined);
    try {
      const item = await uploadOne(file);
      onUploaded(item);
      onChange({ mediaId: item.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">Used as the cover on {appliesTo.join(", ")}.</p>
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <div>
          {current ? (
            <div className="relative">
              <MediaThumb item={current} className="aspect-video" />
              <button type="button" onClick={() => onChange(undefined)} aria-label="Remove thumbnail" className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ) : (
            <div className="grid aspect-video place-items-center rounded-lg border-2 border-dashed border-line text-xs text-muted">No thumbnail yet</div>
          )}
        </div>
        <div className="space-y-2">
          {video && (
            <div className="rounded-2xl bg-surface-2 p-2">
              <video
                ref={vid}
                src={`/api/media/${video.id}/file`}
                crossOrigin="anonymous"
                preload="metadata"
                muted
                playsInline
                className="aspect-video w-full rounded-xl bg-black object-contain"
                onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration || 0); e.currentTarget.currentTime = time; }}
              />
              <input
                type="range" min={0} max={duration || 0} step={0.1} value={time}
                onChange={(e) => { const t = Number(e.target.value); setTime(t); if (vid.current) vid.current.currentTime = t; }}
                className="mt-2 w-full accent-[var(--accent)]" aria-label="Choose a moment in the video"
              />
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span className="tabular-nums">{Math.floor(time / 60)}:{String(Math.floor(time % 60)).padStart(2, "0")}</span>
                {canUpload && (
                  <button type="button" onClick={captureFrame} disabled={!!busy || !duration} className="btn-primary shrink-0 whitespace-nowrap py-1.5 text-xs">
                    <Camera className="h-3.5 w-3.5" /> Use this frame
                  </button>
                )}
              </div>
            </div>
          )}
          {canUpload && (
            <>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className="btn-ghost whitespace-nowrap py-1.5 text-xs">
                <ImagePlus className="h-3.5 w-3.5" /> Upload a custom thumbnail
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { uploadCustom(e.target.files?.[0]); e.target.value = ""; }} />
            </>
          )}
          {!video && <p className="text-xs text-muted">Add a video to the post to pick a frame from it.</p>}
          {busy && <p className="text-xs text-accent">{busy}</p>}
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
      </div>
    </div>
  );
}
