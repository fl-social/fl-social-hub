import "server-only";
import type { MeetingLine } from "./meetings/types";

/**
 * Deepgram tells speakers apart in a meeting recording when Gladia (see gladia.ts) can't. Optional:
 * needs DEEPGRAM_API_KEY; its one-off sign-up credit covers many hours. The server sends the
 * recording from the church Drive, so the key never leaves the server.
 */
export const deepgramConfigured = () => !!process.env.DEEPGRAM_API_KEY;

type DgWord = { word: string; punctuated_word?: string; start: number; end: number; speaker?: number };

/** Deepgram's words → lines of one speaker each, broken at sentence ends, long pauses or ~40 words. */
export function deepgramLines(words: DgWord[], maxWords = 40): MeetingLine[] {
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

/** The whole recording → lines labelled s0, s1… Takes a Blob, or a stream (sent on without holding it in memory). */
export async function deepgramSpeakers(audio: Blob | { stream: ReadableStream<Uint8Array>; type: string }): Promise<MeetingLine[]> {
  const isBlob = audio instanceof Blob;
  const q = new URLSearchParams({ model: "nova-3", language: "en", diarize: "true", smart_format: "true", punctuate: "true" });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
    method: "POST",
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, "Content-Type": audio.type || "audio/webm" },
    body: isBlob ? audio : audio.stream,
    // Needed by Node's fetch to send a streamed body.
    ...(isBlob ? {} : { duplex: "half" }),
    signal: AbortSignal.timeout(280_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("[deepgram]", res.status, JSON.stringify(data).slice(0, 300));
    throw new Error(res.status === 402 ? "Deepgram's free credit has run out."
      : [400, 401, 403].includes(res.status) && /credential|auth|key/i.test(JSON.stringify(data)) ? "The Deepgram key isn't accepted. An admin needs to check it."
      : `Deepgram didn't manage it (${res.status}).`);
  }
  return deepgramLines(data.results?.channels?.[0]?.alternatives?.[0]?.words ?? []);
}
