/**
 * Repeating posts: the rule and its dates. No server or browser APIs, so both sides can use it.
 * Dates are worked out on the wall clock of the series' time zone, so "Sunday 9:00" stays 9:00
 * across daylight-saving changes.
 */

export type RepeatFreq = "weekly" | "biweekly" | "monthly";
export type RepeatChoice = "none" | RepeatFreq;

export interface RepeatRule {
  freq: RepeatFreq;
  /** IANA zone the times were picked in, e.g. "Africa/Accra". */
  timeZone: string;
}

export const REPEAT_FREQS: RepeatFreq[] = ["weekly", "biweekly", "monthly"];
export const isRepeatFreq = (v: unknown): v is RepeatFreq => typeof v === "string" && (REPEAT_FREQS as string[]).includes(v);

export function safeZone(tz: string | undefined | null) {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

type Wall = { y: number; m: number; d: number; hh: number; mm: number };

/** The wall-clock date and time of an instant in a zone. */
export function wallClock(iso: string | number, timeZone: string): Wall {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeZone(timeZone), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: n("year"), m: n("month"), d: n("day"), hh: n("hour") % 24, mm: n("minute") };
}

/** The instant (ms) when the zone's wall clock reads this date and time. */
export function zonedToUtc(w: Wall, timeZone: string): number {
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.hh, w.mm);
  let guess = asUtc;
  for (let i = 0; i < 2; i++) {
    const seen = wallClock(guess, timeZone);
    const seenUtc = Date.UTC(seen.y, seen.m - 1, seen.d, seen.hh, seen.mm);
    guess += asUtc - seenUtc;
  }
  return guess;
}

/** YYYY-MM-DD of an instant in a zone. */
export function zonedDate(iso: string | number, timeZone: string) {
  const w = wallClock(iso, timeZone);
  return `${w.y}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}

/**
 * The n-th repeat after the first post (n = 1 is the next one). Null when that month has no such
 * date (a monthly series on the 31st skips shorter months).
 */
export function occurrenceAt(anchorIso: string, rule: RepeatRule, n: number): string | null {
  const a = wallClock(anchorIso, rule.timeZone);
  if (rule.freq === "monthly") {
    const total = a.m - 1 + n;
    const y = a.y + Math.floor(total / 12);
    const m = (total % 12) + 1;
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (a.d > daysIn) return null;
    return new Date(zonedToUtc({ ...a, y, m }, rule.timeZone)).toISOString();
  }
  const step = rule.freq === "weekly" ? 7 : 14;
  const day = new Date(Date.UTC(a.y, a.m - 1, a.d + step * n));
  return new Date(zonedToUtc({ ...a, y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate() }, rule.timeZone)).toISOString();
}

/** A safe index to start looking for repeats after `fromMs` (a little early, never past it). */
export function firstIndexNear(anchorIso: string, rule: RepeatRule, fromMs: number) {
  const stepDays = rule.freq === "weekly" ? 7 : rule.freq === "biweekly" ? 14 : 28;
  return Math.max(1, Math.floor((fromMs - Date.parse(anchorIso)) / (stepDays * 86_400_000)) - 2);
}

const ordinal = (d: number) => `${d}${d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th"}`;

/** "Every week on Sunday", "Every month on the 7th", plus "until …" when there's an end date. */
export function describeRepeat(freq: RepeatFreq, anchorIso: string | undefined, timeZone: string, endDate?: string) {
  let s = freq === "weekly" ? "Every week" : freq === "biweekly" ? "Every 2 weeks" : "Every month";
  if (anchorIso && !Number.isNaN(Date.parse(anchorIso))) {
    if (freq === "monthly") s += ` on the ${ordinal(wallClock(anchorIso, timeZone).d)}`;
    else s += ` on ${new Date(anchorIso).toLocaleDateString("en-GB", { weekday: "long", timeZone: safeZone(timeZone) })}`;
  }
  if (endDate) s += ` until ${new Date(endDate + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  return s;
}

export const shortRepeatLabel = (freq: RepeatFreq) => (freq === "weekly" ? "Repeats weekly" : freq === "biweekly" ? "Repeats every 2 weeks" : "Repeats monthly");
