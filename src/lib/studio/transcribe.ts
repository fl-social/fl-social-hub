/** Browser-only: sends the video's sound to the AI a few minutes at a time and collects a timed transcript. */
import { audioChunk } from "./engine";
import type { Asset as Source } from "./assets";
import type { Line } from "./types";

const PIECE = 300; // seconds per request: small enough to upload quickly and answer within the time limit

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Couldn't read the audio"));
    r.readAsDataURL(blob);
  });

const cacheKey = (src: Source) => `tables:transcript:${src.key}`;

export function cachedTranscript(src: Source): Line[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(src));
    return raw ? (JSON.parse(raw) as Line[]) : null;
  } catch { return null; }
}

export function saveTranscript(src: Source, lines: Line[]) {
  try { localStorage.setItem(cacheKey(src), JSON.stringify(lines)); } catch { /* storage full: just don't cache */ }
}

async function transcribePiece(src: Source, start: number, end: number): Promise<Line[]> {
  const audio = await toBase64(await audioChunk(src, start, end));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/studio/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio, mimeType: "audio/mpeg", offset: start, duration: end - start }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data.lines as Line[];
    if (attempt >= 2 || res.status < 500) throw new Error(data.error ?? "The AI couldn't listen to part of the video.");
    await new Promise((r) => setTimeout(r, 8000 * (attempt + 1)));
  }
}

/** Transcribes the given parts of the video (default: all of it). */
export async function transcribe(
  src: Source,
  onProgress: (done: number, total: number) => void,
  ranges: { start: number; end: number }[] = [{ start: 0, end: src.duration }],
  signal?: AbortSignal,
): Promise<Line[]> {
  if (!src.hasAudio) throw new Error("This video has no sound to transcribe.");
  const pieces: { start: number; end: number }[] = [];
  for (const r of ranges) for (let t = r.start; t < r.end - 0.5; t += PIECE) pieces.push({ start: t, end: Math.min(r.end, t + PIECE) });
  const results: Line[][] = new Array(pieces.length);
  let next = 0, done = 0;
  onProgress(0, pieces.length);
  const worker = async () => {
    while (next < pieces.length) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      const i = next++;
      results[i] = await transcribePiece(src, pieces[i].start, pieces[i].end);
      onProgress(++done, pieces.length);
    }
  };
  await Promise.all([worker(), worker()]);
  return results.flat().sort((a, b) => a.start - b.start);
}
