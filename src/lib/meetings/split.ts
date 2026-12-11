import "server-only";
import { driveFileStream } from "@/lib/drive";
import { deepgramConfigured, deepgramSpeakers } from "@/lib/deepgram";
import { gladiaConfigured, gladiaResting, gladiaStart, noteGladiaFailure } from "@/lib/gladia";
import { updateMeeting } from "@/lib/data";
import type { Meeting, MeetingLine } from "./types";

/** Whether a speaker service is set up at all. */
export const speakersConfigured = () => gladiaConfigured() || deepgramConfigured();

/** Recordings bigger than this aren't sent for speaker separation (they'd fill the function's memory). */
export const MAX_SPLIT_BYTES = 300 * 1024 * 1024;

async function recordingResponse(m: Meeting) {
  const res = await driveFileStream(m.recording!.fileId);
  if (!res.ok || !res.body) throw new Error(`The recording couldn't be read from Drive (${res.status}).`);
  return res;
}

/** The recording in memory once (not copied again), for services that need the whole file. */
async function recordingBlob(m: Meeting): Promise<Blob> {
  const blob = await (await recordingResponse(m)).blob();
  return blob.type ? blob : new Blob([blob], { type: m.recording!.mimeType });
}

/** New speaker lines replace the transcript; names for the old speaker numbers no longer fit, so they go. */
export async function saveSplit(m: Meeting, lines: MeetingLine[], patch: Partial<Meeting> = {}) {
  // Read-modify-write under the meeting's updatedAt lock, so names or minutes saved meanwhile aren't lost.
  return updateMeeting(m.id, (cur) => ({
    ...cur,
    ...patch,
    transcript: lines,
    speakers: Object.fromEntries(Object.entries(cur.speakers ?? {}).filter(([k]) => !/^s\d+$/.test(k))),
  }));
}

/**
 * Starts telling the speakers apart from the meeting's saved recording. Gladia first (free hours each
 * month) as a job to check on; if it can't, Deepgram, which answers straight away.
 */
export async function startSplit(m: Meeting): Promise<{ job: string } | { lines: MeetingLine[] }> {
  if (!m.recording) throw new Error("This meeting has no saved recording.");
  if ((m.recording.size ?? 0) > MAX_SPLIT_BYTES) {
    throw new Error(`This recording is ${Math.round(m.recording.size / 1024 / 1024)} MB, over the ${MAX_SPLIT_BYTES / 1024 / 1024} MB that can be sent to tell speakers apart. Shorter recordings (under about 4 hours of audio) work.`);
  }
  let audio: Blob | null = null;
  if (gladiaConfigured() && !(await gladiaResting())) {
    // Gladia's upload needs the whole file; Deepgram (below) takes it streamed straight from Drive.
    audio = await recordingBlob(m);
    try {
      return { job: await gladiaStart(audio, `meeting-${m.id}.${m.recording.mimeType.includes("mpeg") ? "mp3" : "webm"}`) };
    } catch (e) {
      await noteGladiaFailure(e);
      if (!deepgramConfigured()) throw e;
    }
  }
  if (!deepgramConfigured()) throw new Error("Gladia's free hours for this month are used up and Deepgram isn't set up.");
  const lines = await deepgramSpeakers(audio ?? { stream: (await recordingResponse(m)).body!, type: m.recording.mimeType });
  await saveSplit(m, lines);
  return { lines };
}
