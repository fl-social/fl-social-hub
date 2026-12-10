/**
 * Browser-only: the videos and photos a Studio project uses. Everything is turned into a file on this
 * device first (Drive links download straight from Google with the person's own permission), so
 * previews, seeking and exporting are fast.
 */
import { ALL_FORMATS, BlobSource, Input } from "mediabunny";
import { PHOTO_SECONDS, uid } from "./types";

export type Asset = {
  id: string;
  kind: "video" | "image";
  name: string;
  /** Object URL for <video>/<img> previews. */
  url: string;
  width: number;
  height: number;
  /** Seconds (videos). Photos: how long they show by default. */
  duration: number;
  hasAudio: boolean;
  /** Stable key for caching the transcript. */
  key: string;
  input?: Input;
  image?: ImageBitmap;
  dispose: () => void;
};

export function studioSupported() {
  return typeof window !== "undefined" && "VideoEncoder" in window && "VideoDecoder" in window && "AudioEncoder" in window;
}

const isImage = (blob: Blob, name: string) => blob.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|avif)$/i.test(name);

/** Opens a video or photo that's already on this device. */
export async function assetFromBlob(blob: Blob, name: string, key: string, cleanup?: () => void): Promise<Asset> {
  const url = URL.createObjectURL(blob);
  const done = () => { URL.revokeObjectURL(url); cleanup?.(); };
  try {
    if (isImage(blob, name)) {
      const image = await createImageBitmap(blob).catch(() => { throw new Error(`Couldn't open the photo "${name}". Try a JPEG or PNG.`); });
      return { id: uid(), kind: "image", name, url, width: image.width, height: image.height, duration: PHOTO_SECONDS, hasAudio: false, key, image, dispose: () => { image.close(); done(); } };
    }
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    const video = await input.getPrimaryVideoTrack().catch(() => null);
    if (!video) throw new Error(`"${name}" isn't a video or photo this browser can open.`);
    if (!(await video.canDecode())) throw new Error(`This browser can't read the video format of "${name}". Try Chrome, or export it as an MP4 (H.264).`);
    const audio = await input.getPrimaryAudioTrack();
    return {
      id: uid(), kind: "video", name, url, key,
      width: video.displayWidth, height: video.displayHeight,
      duration: await input.computeDuration(),
      hasAudio: !!audio && (await audio.canDecode()),
      input,
      dispose: () => { input.dispose(); done(); },
    };
  } catch (e) {
    done();
    throw e;
  }
}

export const assetFromFile = (file: File) => assetFromBlob(file, file.name, `file:${file.name}:${file.size}`);

/**
 * Downloads a file into this device's private browser storage (on disk, so even a long service
 * recording doesn't fill up memory), reporting progress.
 */
async function download(url: string, headers: () => Promise<HeadersInit>, name: string, onProgress: (p: number) => void): Promise<{ blob: Blob; cleanup: () => void }> {
  const res = await fetch(url, { headers: await headers() });
  if (!res.ok || !res.body) {
    if (res.status === 404 || res.status === 403) throw new Error("Couldn't open that file. Make sure you have access to it in Google Drive.");
    throw new Error(`Download failed (${res.status}).`);
  }
  const total = Number(res.headers.get("content-length")) || 0;
  const type = res.headers.get("content-type") ?? "";
  const reader = res.body.getReader();
  let loaded = 0;

  // On disk where the browser allows it (Origin Private File System), otherwise in memory.
  const dir = await navigator.storage?.getDirectory?.().catch(() => null);
  if (dir && "createWritable" in FileSystemFileHandle.prototype) {
    const fname = `studio-${uid()}`;
    const handle = await dir.getFileHandle(fname, { create: true });
    const w = await handle.createWritable();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      await w.write(value);
      loaded += value.length;
      if (total) onProgress(loaded / total);
    }
    await w.close();
    const file = await handle.getFile();
    return { blob: new File([file], name, { type: type || file.type }), cleanup: () => { dir.removeEntry(fname).catch(() => {}); } };
  }
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    if (total) onProgress(loaded / total);
  }
  return { blob: new Blob(parts as BlobPart[], { type }), cleanup: () => {} };
}

const driveUrl = (id: string) => `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`;

export type LibraryItem = { id: string; name: string; size: number; mimeType: string };

/**
 * A video or photo from the Media page. It comes through Tables' own file route a few MB at a time
 * (each request stays small enough for the free hosting plan), so Media is best for short videos.
 */
export async function assetFromLibrary(item: LibraryItem, onProgress: (p: number) => void): Promise<Asset> {
  const url = `/api/media/${item.id}/file`;
  const STEP = 4 * 1024 * 1024;
  const parts: Blob[] = [];
  let total = item.size || 0;
  for (let pos = 0; ; pos += STEP) {
    const res = await fetch(url, { headers: { Range: `bytes=${pos}-${pos + STEP - 1}` } });
    if (!res.ok) throw new Error(`Couldn't load "${item.name}" from Media (${res.status}).`);
    const part = await res.blob();
    if (res.status === 200) { parts.length = 0; parts.push(part); break; } // whole file at once
    parts.push(part);
    const m = /\/(\d+)$/.exec(res.headers.get("content-range") ?? "");
    if (m) total = Number(m[1]);
    if (total) onProgress(Math.min(1, (pos + part.size) / total));
    if (!part.size || (total && pos + part.size >= total)) break;
  }
  return assetFromBlob(new Blob(parts, { type: item.mimeType }), item.name, `media:${item.id}`);
}

/** A file picked from someone's Google Drive (see picker.ts), read with their own permission. */
export async function assetFromDrive(file: { id: string; name: string; mimeType: string }, token: () => Promise<string>, onProgress: (p: number) => void): Promise<Asset> {
  const { blob, cleanup } = await download(driveUrl(file.id), async () => ({ Authorization: `Bearer ${await token()}` }), file.name, onProgress);
  return assetFromBlob(blob.type ? blob : new Blob([blob], { type: file.mimeType }), file.name, `drive:${file.id}`, cleanup);
}
