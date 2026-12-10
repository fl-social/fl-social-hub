import "server-only";
import { geminiConfigured, geminiGenerate } from "./gemini";

/**
 * Speech-to-text and long writing jobs (meeting minutes) go to Groq first: its free key has its own
 * allowance, so Gemini's is left for Zaza and captions. Gemini is the backup when Groq isn't set up
 * or its allowance is used up. Needs GROQ_API_KEY; models overridable with GROQ_WHISPER_MODEL / GROQ_MODEL.
 */
export const groqConfigured = () => !!process.env.GROQ_API_KEY;
export const speechConfigured = () => groqConfigured() || geminiConfigured();

export type SpokenLine = { start: number; end: number; text: string };

const GROQ = "https://api.groq.com/openai/v1";

class GroqError extends Error {
  constructor(public status: number, public detail: string) { super(`Groq ${status}`); }
}
/** Groq stays out of the way for a while after it runs out of allowance (per server instance). */
let groqRestingUntil = 0;
const groqUsable = () => groqConfigured() && Date.now() > groqRestingUntil;
function noteGroqFailure(e: unknown) {
  if (e instanceof GroqError && e.status === 429) groqRestingUntil = Date.now() + (/day/i.test(e.detail) ? 30 * 60_000 : 60_000);
  console.error("[groq]", e instanceof GroqError ? `${e.status} ${e.detail.slice(0, 400)}` : e);
}

/** "1:15.5" or "75.5" → 75.5 */
function seconds(v: unknown): number {
  if (typeof v === "number") return v;
  const parts = String(v).trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((t, n) => t * 60 + n, 0);
}

type Word = { word: string; start: number; end: number };
type Segment = { start: number; end: number; text: string; no_speech_prob?: number };

/** Whisper's long segments → short phrases (≤ maxWords) using its word timings, for captions. */
function phrases(segments: Segment[], words: Word[], maxWords: number): SpokenLine[] {
  const keep = segments.filter((s) => (s.no_speech_prob ?? 0) < 0.6 && s.text.trim());
  if (!words.length) return keep.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() }));
  const out: SpokenLine[] = [];
  for (const s of keep) {
    const ws = words.filter((w) => w.start >= s.start - 0.05 && w.start < s.end);
    if (!ws.length) { out.push({ start: s.start, end: s.end, text: s.text.trim() }); continue; }
    // Break at sentence ends or every maxWords words, using the segment's punctuated text where they agree.
    const tokens = s.text.trim().split(/\s+/);
    const useTokens = tokens.length === ws.length;
    for (let i = 0; i < ws.length; ) {
      let j = i;
      while (j < ws.length && j - i < maxWords) {
        const t = useTokens ? tokens[j] : ws[j].word;
        j++;
        if (/[.?!]$/.test(t.trim())) break;
      }
      const text = (useTokens ? tokens.slice(i, j) : ws.slice(i, j).map((w) => w.word.trim())).join(" ");
      out.push({ start: ws[i].start, end: ws[j - 1].end, text });
      i = j;
    }
  }
  return out;
}

async function groqTranscribe(audio: Blob, name: string, maxWords: number): Promise<SpokenLine[]> {
  const form = new FormData();
  form.append("file", audio, name);
  form.append("model", process.env.GROQ_WHISPER_MODEL ?? "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "segment");
  form.append("timestamp_granularities[]", "word");
  form.append("temperature", "0");
  const res = await fetch(`${GROQ}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new GroqError(res.status, await res.text());
  const data = (await res.json()) as { segments?: Segment[]; words?: Word[] };
  return phrases(data.segments ?? [], data.words ?? [], maxWords);
}

async function geminiTranscribe(audio: Blob, duration: number, purpose: string): Promise<SpokenLine[]> {
  const schema = {
    type: "OBJECT",
    properties: {
      lines: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            start: { type: "STRING", description: "When the phrase starts, as M:SS.s from the start of THIS audio" },
            end: { type: "STRING", description: "When the phrase ends, as M:SS.s" },
            text: { type: "STRING" },
          },
          required: ["start", "end", "text"],
        },
      },
    },
    required: ["lines"],
  };
  const raw = await geminiGenerate({
    system:
      `You transcribe ${purpose}. Write exactly what is said, word for word, with normal punctuation. ` +
      "Split speech into short phrases of at most 10 words, each with accurate start and end times measured from the start of this audio. " +
      "Keep scripture references and names as spoken. Leave out music, singing without clear words, and silence. " +
      "If a phrase is in a language other than English (for example Twi), write it as heard. Never invent words.",
    turns: [{
      role: "user",
      text: `Transcribe this ${Math.round(duration)}-second recording.`,
      files: [{ mimeType: audio.type || "audio/mpeg", data: Buffer.from(await audio.arrayBuffer()).toString("base64") }],
    }],
    json: { schema },
    temperature: 0,
    fast: true,
    smart: true,
    timeoutMs: 100_000,
  });
  const data = JSON.parse(raw) as { lines?: { start: unknown; end: unknown; text: string }[] };
  return (data.lines ?? []).map((l) => ({ start: seconds(l.start), end: seconds(l.end), text: String(l.text ?? "").trim() }));
}

/**
 * What's said in one piece of audio, with times from the start of the piece (shifted by `offset`).
 * `purpose` tells the backup model what it's listening to.
 */
export async function transcribeAudio(audio: Blob, opts: { name: string; duration: number; offset: number; purpose: string; maxWords?: number }): Promise<SpokenLine[]> {
  let lines: SpokenLine[] | null = null;
  if (groqUsable()) {
    try { lines = await groqTranscribe(audio, opts.name, opts.maxWords ?? 10); } catch (e) { noteGroqFailure(e); }
  }
  if (!lines) {
    if (!geminiConfigured()) throw new Error(groqConfigured() ? "The free speech-to-text allowance is used up for now. Try again in a little while." : "Speech-to-text isn't switched on yet: an admin needs to add the free Groq key.");
    // Gemini reads base64 inside a JSON request, which must stay small.
    if (audio.size > 3_000_000) throw new Error("The free speech-to-text allowance is used up for now. Try again in a little while.");
    lines = await geminiTranscribe(audio, opts.duration, opts.purpose);
  }
  const d = opts.duration;
  return lines
    .filter((l) => l.text && Number.isFinite(l.start) && Number.isFinite(l.end) && l.start <= d + 2)
    .map((l) => {
      const start = Math.min(Math.max(0, l.start), d);
      const end = Math.min(Math.max(start + 0.3, l.end), d);
      return { start: +(opts.offset + start).toFixed(2), end: +(opts.offset + end).toFixed(2), text: l.text };
    })
    .sort((a, b) => a.start - b.start);
}

/** A JSON answer from Groq's chat model, or Gemini if Groq can't. `schemaHint` describes the shape in words. */
export async function writeJson<T>(opts: { system: string; prompt: string; schema: object; schemaHint: string; temperature?: number }): Promise<T> {
  if (groqUsable()) {
    // Free per-minute limits differ by model: a long transcript that's too big for one may fit another.
    const models = [process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile", "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"];
    for (const model of models) {
      try {
        const res = await fetch(`${GROQ}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            temperature: opts.temperature ?? 0.3,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: `${opts.system}\n\nAnswer with one JSON object only, shaped like this:\n${opts.schemaHint}` },
              { role: "user", content: opts.prompt },
            ],
          }),
          signal: AbortSignal.timeout(120_000),
        });
        if (!res.ok) throw new GroqError(res.status, await res.text());
        const data = await res.json();
        return JSON.parse(data.choices?.[0]?.message?.content ?? "") as T;
      } catch (e) {
        noteGroqFailure(e);
        // A bad key won't work on the next model either; anything else (too big, busy, model retired) might.
        if (e instanceof GroqError && [401, 403].includes(e.status)) break;
      }
    }
  }
  if (!geminiConfigured()) throw new Error("The AI isn't switched on yet: an admin needs to add the free Groq or Gemini key.");
  const raw = await geminiGenerate({ system: opts.system, turns: [{ role: "user", text: opts.prompt }], json: { schema: opts.schema }, temperature: opts.temperature ?? 0.3, smart: true, timeoutMs: 120_000 });
  return JSON.parse(raw) as T;
}
