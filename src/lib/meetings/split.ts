import "server-only";
import { driveFileStream } from "@/lib/drive";
import { deepgramConfigured, deepgramSpeakers } from "@/lib/deepgram";
import { gladiaConfigured, gladiaResting, gladiaStart, noteGladiaFailure } from "@/lib/gladia";
import { saveMeeting } from "@/lib/data";
import { nowIso } from "@/lib/db";
import type { Meeting, MeetingLine } from "./types";

/** Whether a speaker service is set up at all. */
export const speakersConfigured = () => gladiaConfigured() || deepgramConfigured();

async function recordingBlob(m: Meeting): Promise<Blob> {
  const res = await driveFileStream(m.recording!.fileId);
  if (!res.ok) throw new Error(`The recording couldn't be read from Drive (${res.status}).`);
  return new Blob([await res.arrayBuffer()], { type: m.recording!.mimeType });
}

/** New speaker lines replace the transcript; names for the old speaker numbers no longer fit, so they go. */
export async function saveSplit(m: Meeting, lines: MeetingLine[]) {
  const speakers = Object.fromEntries(Object.entries(m.speakers ?? {}).filter(([k]) => !/^s\d+$/.test(k)));
  await saveMeeting({ ...m, transcript: lines, speakers, updatedAt: nowIso() });
}

/**
 * Starts telling the speakers apart from the meeting's saved recording. Gladia first (free hours each
 * month) as a job to check on; if it can't, Deepgram, which answers straight away.
 */
export async function startSplit(m: Meeting): Promise<{ job: string } | { lines: MeetingLine[] }> {
  if (!m.recording) throw new Error("This meeting has no saved recording.");
  const audio = await recordingBlob(m);
  if (gladiaConfigured() && !(await gladiaResting())) {
    try {
      return { job: await gladiaStart(audio, `meeting-${m.id}.${m.recording.mimeType.includes("mpeg") ? "mp3" : "webm"}`) };
    } catch (e) {
      await noteGladiaFailure(e);
      if (!deepgramConfigured()) throw e;
    }
  }
  if (!deepgramConfigured()) throw new Error("Gladia's free hours for this month are used up and Deepgram isn't set up.");
  const lines = await deepgramSpeakers(audio);
  await saveSplit(m, lines);
  return { lines };
}
