/** Browser-only: sends a whole meeting recording to Deepgram to find who spoke when. */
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

/** The whole recording → lines labelled s0, s1… Throws if Deepgram isn't set up or fails. */
export async function findSpeakers(audio: Blob): Promise<MeetingLine[]> {
  const t = await fetch("/api/meetings/speakers-token", { method: "POST" });
  const td = await t.json().catch(() => ({}));
  if (!t.ok) throw new Error(td.error ?? "Couldn't reach Deepgram.");
  const q = new URLSearchParams({ model: "nova-3", language: "en", diarize: "true", smart_format: "true", punctuate: "true" });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${td.token}`, "Content-Type": audio.type || "audio/webm" },
    body: audio,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status === 402 ? "Deepgram's free credit has run out." : data.err_msg ?? `Deepgram said ${res.status}.`);
  const words: DgWord[] = data.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
  return toLines(words);
}
