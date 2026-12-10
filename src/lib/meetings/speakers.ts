/** Browser-only: sends a whole meeting recording to Gladia or Deepgram to find who spoke when. */
import type { MeetingLine } from "./types";

type DgWord = { word: string; punctuated_word?: string; start: number; end: number; speaker?: number };

/** Deepgram's words → lines of one speaker each, broken at sentence ends, long pauses or ~40 words. */
export function toLines(words: DgWord[], maxWords = 40): MeetingLine[] {
  const out: MeetingLine[] = [];
  let cur: { words: DgWord[]; speaker: number } | null = null;
  const flush = () => {
    if (cur?.words.length) out.push({
      start: cur.words[0].start, end: cur.words[cur.words.length - 1].end,
      text: cur.words.map((w) => w.punctuated_word ?? w.word).join(" "), speaker: `s${cur.speaker}`,
    });
    cur = null;
  };
  for (const w of words) {
    const spk = w.speaker ?? 0;
    if (cur && (cur.speaker !== spk || w.start - cur.words[cur.words.length - 1].end > 1.5)) flush();
    cur ??= { words: [], speaker: spk };
    cur.words.push(w);
    if (cur.words.length >= maxWords || (cur.words.length >= 8 && /[.?!]$/.test(w.punctuated_word ?? ""))) flush();
  }
  flush();
  return out;
}

async function start(audio: Blob, skipGladia: boolean) {
  const res = await fetch("/api/meetings/speakers", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ size: audio.size, type: audio.type || "audio/webm", skipGladia }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Couldn't start telling the speakers apart.");
  return data as { provider: "gladia"; uploadUrl: string } | { provider: "deepgram"; token: string };
}

async function viaDeepgram(audio: Blob, token: string): Promise<MeetingLine[]> {
  const q = new URLSearchParams({ model: "nova-3", language: "en", diarize: "true", smart_format: "true", punctuate: "true" });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": audio.type || "audio/webm" },
    body: audio,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status === 402 ? "Deepgram's free credit has run out." : data.err_msg ?? `Deepgram said ${res.status}.`);
  return toLines(data.results?.channels?.[0]?.alternatives?.[0]?.words ?? []);
}

/** Recording → church Drive (temporarily) → Gladia, then wait for the result. */
async function viaGladia(audio: Blob, uploadUrl: string, onStatus: (s: string) => void): Promise<MeetingLine[]> {
  onStatus("Sending the recording to tell the speakers apart…");
  const put = await fetch(uploadUrl, { method: "PUT", body: audio });
  if (!put.ok) throw new Error(`The upload was refused (${put.status}).`);
  const fileId = (await put.json()).id as string;
  const started = await fetch("/api/meetings/speakers/gladia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileId }) });
  const s = await started.json().catch(() => ({}));
  if (!started.ok) throw new Error(s.error ?? "Gladia didn't take the recording.");
  onStatus("Telling the speakers apart…");
  const until = Date.now() + 15 * 60_000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 5000));
    const res = await fetch(`/api/meetings/speakers/gladia?job=${encodeURIComponent(s.job)}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error ?? "Gladia didn't finish.");
    if (d.status === "done") return d.lines as MeetingLine[];
  }
  throw new Error("Gladia took too long.");
}

/**
 * The whole recording → lines labelled s0, s1… Gladia first (free hours each month); if it can't,
 * Deepgram. Throws if neither is set up or both fail.
 */
export async function findSpeakers(audio: Blob, onStatus: (s: string) => void = () => {}): Promise<MeetingLine[]> {
  const first = await start(audio, false);
  if (first.provider === "deepgram") return viaDeepgram(audio, first.token);
  try {
    return await viaGladia(audio, first.uploadUrl, onStatus);
  } catch (e) {
    const next = await start(audio, true).catch(() => null);
    if (next?.provider !== "deepgram") throw e;
    onStatus("Telling the speakers apart (second try)…");
    return viaDeepgram(audio, next.token);
  }
}
