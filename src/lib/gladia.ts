import "server-only";
import { getSetting, putSetting } from "./data";
import type { MeetingLine } from "./meetings/types";

/**
 * Gladia tells speakers apart in a meeting's saved recording. Optional: needs GLADIA_API_KEY. Its free plan
 * gives a number of hours each month, so it's tried first; when the month's hours are used up,
 * Tables rests it until the 1st and Deepgram (if set up) takes over.
 */
// The church workspace is in Gladia's EU region; GLADIA_API_URL overrides (e.g. https://api.gladia.io).
const API = `${(process.env.GLADIA_API_URL ?? "https://eu.api.gladia.io").replace(/\/$/, "")}/v2`;
export const gladiaConfigured = () => !!process.env.GLADIA_API_KEY;
const headers = () => ({ "x-gladia-key": process.env.GLADIA_API_KEY! });

export class GladiaError extends Error {
  constructor(public status: number, public detail: string) {
    super(status === 401 || status === 403 ? "The Gladia key isn't accepted. An admin needs to check it."
      : status === 402 || status === 429 ? "Gladia's free hours for this month are used up."
      : `Gladia didn't manage it (${status}).`);
  }
}

type Rest = { until?: string };
/** True while Gladia's monthly allowance is known to be used up. */
export async function gladiaResting() {
  const r = await getSetting<Rest>("gladiaRest").catch(() => null);
  return !!r?.until && Date.parse(r.until) > Date.now();
}
/** Month's hours used up: leave Gladia alone until the 1st. A refused key: for ten minutes. */
export async function noteGladiaFailure(e: unknown) {
  console.error("[gladia]", e instanceof GladiaError ? `${e.status} ${e.detail.slice(0, 300)}` : e);
  if (!(e instanceof GladiaError)) return;
  const d = new Date();
  const usedUp = e.status === 402 || (e.status === 429 && /quota|month|hours|credit|exceed/i.test(e.detail));
  const until = usedUp ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
    : e.status === 401 || e.status === 403 ? new Date(Date.now() + 10 * 60_000)
    : e.status === 429 ? new Date(Date.now() + 60_000) : null;
  if (until) await putSetting<Rest>("gladiaRest", { until: until.toISOString() }).catch((e) => console.warn("[gladia] rest not saved", e));
}

/** Uploads the recording and starts the job; returns the job id. */
export async function gladiaStart(audio: Blob, name: string): Promise<string> {
  const form = new FormData();
  form.append("audio", audio, name);
  const up = await fetch(`${API}/upload`, { method: "POST", headers: headers(), body: form, signal: AbortSignal.timeout(240_000) });
  if (!up.ok) throw new GladiaError(up.status, await up.text());
  const { audio_url } = (await up.json()) as { audio_url: string };
  const job = await fetch(`${API}/pre-recorded`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ audio_url, diarization: true, language_config: { languages: ["en"], code_switching: false } }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!job.ok) throw new GladiaError(job.status, await job.text());
  return ((await job.json()) as { id: string }).id;
}

type Word = { word: string; start: number; end: number };
type Utterance = { start: number; end: number; text: string; speaker?: number; words?: Word[] };

/**
 * Gladia's utterances (often a few words each) → lines of one speaker each: neighbouring pieces by the
 * same speaker are joined up to a sentence end or ~40 words; very long pieces are split by their words.
 */
function toLines(utterances: Utterance[], maxWords = 40): MeetingLine[] {
  const pieces: MeetingLine[] = [];
  for (const u of utterances) {
    const speaker = `s${u.speaker ?? 0}`;
    const words = u.words ?? [];
    if (words.length <= maxWords) { if (u.text.trim()) pieces.push({ start: u.start, end: u.end, text: u.text.trim(), speaker }); continue; }
    for (let i = 0; i < words.length; i += maxWords) {
      const part = words.slice(i, i + maxWords);
      pieces.push({ start: part[0].start, end: part[part.length - 1].end, text: part.map((w) => w.word).join("").replace(/\s+/g, " ").trim(), speaker });
    }
  }
  const count = (t: string) => t.split(/\s+/).length;
  const out: MeetingLine[] = [];
  for (const p of pieces) {
    const last = out[out.length - 1];
    const join = last && last.speaker === p.speaker && p.start - last.end < 1.5
      && count(last.text) + count(p.text) <= maxWords && !(count(last.text) >= 8 && /[.?!]$/.test(last.text));
    if (join) { last.text = `${last.text} ${p.text}`; last.end = p.end; } else out.push({ ...p });
  }
  return out;
}

/** The job's state; when done, its lines (and Gladia's copy is deleted). */
export async function gladiaResult(id: string): Promise<{ status: "working" } | { status: "done"; lines: MeetingLine[] }> {
  const res = await fetch(`${API}/pre-recorded/${encodeURIComponent(id)}`, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new GladiaError(res.status, await res.text());
  const data = (await res.json()) as { status: string; error_code?: number; result?: { transcription?: { utterances?: Utterance[] } } };
  if (data.status === "error") throw new GladiaError(data.error_code ?? 500, "the job failed");
  if (data.status !== "done") return { status: "working" };
  const lines = toLines(data.result?.transcription?.utterances ?? []);
  await fetch(`${API}/pre-recorded/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers() }).catch((e) => console.warn("[gladia] cleanup failed", id, e));
  return { status: "done", lines };
}
