/** A recorded meeting: its transcript and the minutes written from it. Shared by server and browser. */
/** speaker: "you" (the person recording), "others" (everyone else on a call) or "s0", "s1"… (told apart by Deepgram). */
export type MeetingLine = { start: number; end: number; text: string; speaker?: string };

export type ActionItem = { task: string; owner: string; due: string; done?: boolean };

export interface Minutes {
  summary: string;
  attendees: string[];
  /** Topics discussed, each with short notes. */
  discussion: { topic: string; notes: string }[];
  decisions: string[];
  actions: ActionItem[];
  /** Prayer points, if any were raised. */
  prayer: string[];
  nextMeeting: string;
}

export interface Meeting {
  id: string;
  title: string;
  /** When it took place (ISO). */
  date: string;
  kind: "room" | "online" | "upload";
  /** Seconds of audio. */
  duration: number;
  transcript: MeetingLine[];
  /** The sound, kept in the church Google Drive ("Meeting recordings" folder). */
  recording?: { fileId: string; mimeType: string; size: number };
  /** Names given to speakers, by speaker key (see MeetingLine). */
  speakers?: Record<string, string>;
  minutes: Minutes | null;
  /** "recording" while it's still being recorded or transcribed. */
  status: "recording" | "ready";
  /** Profile group it belongs to. Older meetings have none: only the person who recorded it and publishers+ see those. */
  groupId?: string;
  /** The Gladia job telling the speakers apart, while one is running. */
  speakerJob?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const emptyMinutes = (): Minutes => ({ summary: "", attendees: [], discussion: [], decisions: [], actions: [], prayer: [], nextMeeting: "" });

/** What to call a speaker: their given name, else "You", "Others on the call" or "Speaker 2". */
export function speakerName(key: string | undefined, names: Record<string, string> | undefined): string {
  if (!key) return "";
  const given = names?.[key]?.trim();
  if (given) return given;
  if (key === "you") return "You";
  if (key === "others") return "Others on the call";
  const n = Number(key.replace(/^s/, ""));
  return Number.isFinite(n) ? `Speaker ${n + 1}` : key;
}

/** Speaker keys in the order they first speak. */
export const speakerKeys = (lines: MeetingLine[]) => [...new Set(lines.map((l) => l.speaker).filter((s): s is string => !!s))];

/** 75 → "1:15", 3725 → "1:02:05" */
export function hms(s: number) {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Plain-text minutes, for copying into WhatsApp, email or a document. */
export function minutesText(m: Meeting): string {
  const mins = m.minutes;
  const date = new Date(m.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const out = [`${m.title.toUpperCase()}`, `Minutes · ${date}`, ""];
  if (!mins) return [...out, "(No minutes yet)"].join("\n");
  if (mins.attendees.length) out.push(`Present: ${mins.attendees.join(", ")}`, "");
  if (mins.summary) out.push("SUMMARY", mins.summary, "");
  if (mins.discussion.length) { out.push("DISCUSSION"); mins.discussion.forEach((d, i) => out.push(`${i + 1}. ${d.topic}`, `   ${d.notes}`)); out.push(""); }
  if (mins.decisions.length) { out.push("DECISIONS"); mins.decisions.forEach((d) => out.push(`• ${d}`)); out.push(""); }
  if (mins.actions.length) {
    out.push("ACTION POINTS");
    mins.actions.forEach((a) => out.push(`• ${a.task}${a.owner ? ` (${a.owner})` : ""}${a.due ? ` by ${a.due}` : ""}${a.done ? " ✓" : ""}`));
    out.push("");
  }
  if (mins.prayer.length) { out.push("PRAYER POINTS"); mins.prayer.forEach((p) => out.push(`• ${p}`)); out.push(""); }
  if (mins.nextMeeting) out.push(`Next meeting: ${mins.nextMeeting}`);
  return out.join("\n").trim();
}
