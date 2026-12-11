import "server-only";
import { countAiCall, geminiConfigured, geminiGenerate } from "./gemini";
import { parseAiJson } from "./safe-json";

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

/**
 * One overall time limit for a whole job, so the fallbacks never run past the route's 300 s.
 * Each call gets what's left (capped), and stops early when too little is left to be worth trying.
 */
const DEFAULT_BUDGET_MS = 270_000;
const timeLeft = (deadline: number) => deadline - Date.now();
function callTimeout(deadline: number, cap: number) {
  const left = timeLeft(deadline);
  if (left < 10_000) throw new Error("This is taking too long for one go. Please try again, or try a shorter piece.");
  return Math.min(cap, left);
}

/** Rough token count (about 4 characters a token), to choose a model that can take the text. */
const estimateTokens = (...texts: string[]) => Math.ceil(texts.reduce((n, t) => n + t.length, 0) / 4);
/** Groq free-plan tokens per minute, per chat model (a request bigger than this is refused with 413). */
const GROQ_TPM: Record<string, number> = {
  "llama-3.3-70b-versatile": 12_000,
  "meta-llama/llama-4-scout-17b-16e-instruct": 30_000,
  "openai/gpt-oss-120b": 8_000,
};
/** A refusal because the request is too big: no other free Groq model will take it either way. */
const tooBig = (e: unknown) =>
  e instanceof GroqError && (e.status === 413 || /tokens per minute|TPM|too large|context_length|reduce the length|request too large/i.test(e.detail));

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

async function groqTranscribe(audio: Blob, name: string, maxWords: number, deadline: number): Promise<SpokenLine[]> {
  const form = new FormData();
  form.append("file", audio, name);
  form.append("model", process.env.GROQ_WHISPER_MODEL ?? "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "segment");
  form.append("timestamp_granularities[]", "word");
  form.append("temperature", "0");
  const model = process.env.GROQ_WHISPER_MODEL ?? "whisper-large-v3-turbo";
  countAiCall("groq", model);
  const res = await fetch(`${GROQ}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(callTimeout(deadline, 120_000)),
  });
  if (!res.ok) throw new GroqError(res.status, await res.text());
  const data = (await res.json()) as { segments?: Segment[]; words?: Word[] };
  return phrases(data.segments ?? [], data.words ?? [], maxWords);
}

async function geminiTranscribe(audio: Blob, duration: number, purpose: string, deadline: number): Promise<SpokenLine[]> {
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
    timeoutMs: callTimeout(deadline, 100_000),
    deadline,
  });
  const data = parseAiJson<{ lines?: { start: unknown; end: unknown; text: string }[] }>(raw, "The transcript came back unreadable. Please try again.");
  return (data.lines ?? []).map((l) => ({ start: seconds(l.start), end: seconds(l.end), text: String(l.text ?? "").trim() }));
}

/**
 * What's said in one piece of audio, with times from the start of the piece (shifted by `offset`).
 * `purpose` tells the backup model what it's listening to.
 */
export async function transcribeAudio(audio: Blob, opts: { name: string; duration: number; offset: number; purpose: string; maxWords?: number; deadline?: number }): Promise<SpokenLine[]> {
  const deadline = opts.deadline ?? Date.now() + DEFAULT_BUDGET_MS;
  let lines: SpokenLine[] | null = null;
  if (groqUsable()) {
    try { lines = await groqTranscribe(audio, opts.name, opts.maxWords ?? 10, deadline); } catch (e) { noteGroqFailure(e); }
  }
  if (!lines) {
    if (!geminiConfigured()) throw new Error(groqConfigured() ? "The free speech-to-text allowance is used up for now. Try again in a little while." : "Speech-to-text isn't switched on yet: an admin needs to add the free Groq key.");
    // Gemini reads base64 inside a JSON request, which must stay small.
    if (audio.size > 3_000_000) throw new Error("The free speech-to-text allowance is used up for now. Try again in a little while.");
    lines = await geminiTranscribe(audio, opts.duration, opts.purpose, deadline);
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

/**
 * A JSON answer from Groq's chat model, or Gemini if Groq can't. `schemaHint` describes the shape in words.
 * The whole job keeps to one time limit (`deadline`, default about 270 s from now). Text too big for
 * Groq's free per-minute allowance goes straight to Gemini rather than failing at each Groq model first.
 */
export async function writeJson<T>(opts: { system: string; prompt: string; schema: object; schemaHint: string; temperature?: number; deadline?: number }): Promise<T> {
  const deadline = opts.deadline ?? Date.now() + DEFAULT_BUDGET_MS;
  if (groqUsable()) {
    const system = `${opts.system}\n\nAnswer with one JSON object only, shaped like this:\n${opts.schemaHint}`;
    // Room for the answer as well as the question.
    const need = estimateTokens(system, opts.prompt) + 3_000;
    // Free per-minute limits differ by model: a long transcript that's too big for one may fit another.
    const models = [process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile", "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"]
      .filter((m, i, all) => all.indexOf(m) === i)
      .filter((m) => need <= (GROQ_TPM[m] ?? 6_000));
    if (!models.length) console.log(`[groq] about ${need} tokens: too big for the free Groq models, using Gemini`);
    for (const model of models) {
      if (timeLeft(deadline) < 60_000) break; // leave Gemini time to answer
      try {
        countAiCall("groq", model);
        const res = await fetch(`${GROQ}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            temperature: opts.temperature ?? 0.3,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: system },
              { role: "user", content: opts.prompt },
            ],
          }),
          // Keep at least a minute back for Gemini.
          signal: AbortSignal.timeout(Math.max(10_000, Math.min(120_000, timeLeft(deadline) - 60_000))),
        });
        if (!res.ok) throw new GroqError(res.status, await res.text());
        const data = await res.json();
        return parseAiJson<T>(data.choices?.[0]?.message?.content ?? "");
      } catch (e) {
        noteGroqFailure(e);
        // A bad key won't work on the next model either, and text that's too big won't fit the others.
        if (e instanceof GroqError && [401, 403].includes(e.status)) break;
        if (tooBig(e)) break;
      }
    }
  }
  if (!geminiConfigured()) throw new Error("The AI isn't switched on yet: an admin needs to add the free Groq or Gemini key.");
  const raw = await geminiGenerate({
    system: opts.system, turns: [{ role: "user", text: opts.prompt }], json: { schema: opts.schema },
    temperature: opts.temperature ?? 0.3, smart: true, timeoutMs: callTimeout(deadline, 120_000), deadline,
  });
  return parseAiJson<T>(raw);
}
