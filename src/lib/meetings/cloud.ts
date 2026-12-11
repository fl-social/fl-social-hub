/** Browser-only: keeps a meeting's recording in the church Drive and asks for the speakers to be told apart. */
import type { MeetingLine } from "./types";

async function json(res: Response) {
  return res.json().catch(() => ({}));
}

/** Uploads the recording straight to Drive (in 16 MB parts) and files it under the meeting. */
export async function saveRecording(meetingId: string, audio: Blob, onProgress: (p: number) => void = () => {}) {
  const type = audio.type || "audio/webm";
  const start = await fetch(`/api/meetings/${meetingId}/recording`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ size: audio.size, type }) });
  const s = await json(start);
  if (!start.ok) throw new Error(s.error ?? "Couldn't start saving the recording.");
  const CHUNK = 16 * 1024 * 1024;
  let fileId: string | undefined;
  for (let offset = 0; offset < audio.size && !fileId; ) {
    const part = audio.slice(offset, Math.min(offset + CHUNK, audio.size));
    let res: Response | null = null;
    for (let attempt = 0; !res; attempt++) {
      res = await fetch(s.uploadUrl, { method: "PUT", headers: { "Content-Range": `bytes ${offset}-${offset + part.size - 1}/${audio.size}` }, body: part }).catch(() => null);
      if (!res && attempt >= 2) throw new Error("The connection dropped while saving the recording.");
      if (!res) await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
    if (res.status === 200 || res.status === 201) fileId = (await json(res)).id;
    else if (res.status === 308) offset += part.size;
    else throw new Error(`Drive refused the recording (${res.status}).`);
    onProgress(Math.min(1, offset / audio.size));
  }
  if (!fileId) throw new Error("The recording didn't finish saving.");
  const done = await fetch(`/api/meetings/${meetingId}/recording`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileId }) });
  if (!done.ok) throw new Error((await json(done)).error ?? "Couldn't file the recording.");
}

/** Tells the speakers apart from the saved recording (Gladia, else Deepgram); the server saves the new transcript. */
export async function splitSpeakers(meetingId: string): Promise<MeetingLine[]> {
  const res = await fetch(`/api/meetings/${meetingId}/speakers`, { method: "POST" });
  const d = await json(res);
  if (!res.ok) throw new Error(d.error ?? "Couldn't tell the speakers apart.");
  if (d.lines) return d.lines;
  const until = Date.now() + 20 * 60_000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 5000));
    const r = await fetch(`/api/meetings/${meetingId}/speakers?job=${encodeURIComponent(d.job)}`);
    const p = await json(r);
    if (!r.ok) throw new Error(p.error ?? "Couldn't tell the speakers apart.");
    if (p.lines) return p.lines;
  }
  throw new Error("It took too long.");
}
