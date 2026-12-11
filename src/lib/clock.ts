/**
 * The church's time zone (CHURCH_TIME_ZONE, default Africa/Accra). Dates rendered on the server use it,
 * so emails, notifications and pages show the church's local time whatever zone the server runs in.
 * In the browser, dates use the person's own zone.
 */
export const CHURCH_TIME_ZONE_DEFAULT = "Africa/Accra";

function validZone(z: string | undefined) {
  if (!z) return undefined;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: z });
    return z;
  } catch {
    return undefined;
  }
}

/** The church's IANA time zone (server-side setting). */
export function churchTimeZone(): string {
  return validZone(typeof process !== "undefined" ? process.env?.CHURCH_TIME_ZONE : undefined) ?? CHURCH_TIME_ZONE_DEFAULT;
}

/** The zone to show dates in: the church's on the server, the browser's own in the browser. */
const defaultZone = () => (typeof window === "undefined" ? churchTimeZone() : undefined);

/** Hours and minutes of a moment in a time zone (undefined = this machine's zone). */
function hoursMinutes(d: Date, timeZone?: string): [number, number] {
  if (!timeZone) return [d.getHours(), d.getMinutes()];
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return [get("hour") % 24, get("minute")];
}

/** Times the way people say them: "6 pm", "6:30 pm", "12 noon" is just "12 pm". */
export function clock(input: string | Date | undefined | null, timeZone: string | undefined = defaultZone()): string {
  if (!input) return "";
  let h: number, m: number;
  if (input instanceof Date) { [h, m] = hoursMinutes(input, timeZone); }
  else {
    const x = /^(\d{1,2}):(\d{2})/.exec(input);
    if (!x) return input;
    h = Number(x[1]); m = Number(x[2]);
  }
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

/** An hour of the day (0–23) as "6 pm". */
export const hourLabel = (h: number) => clock(`${h}:00`);

/** "Mon 2 Dec, 6 pm" style date and time (in the church's zone on the server, the person's own in the browser). */
export function dateClock(
  iso: string | Date,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
  timeZone: string | undefined = defaultZone(),
) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${d.toLocaleDateString("en-GB", { ...opts, ...(timeZone ? { timeZone } : {}) })}, ${clock(d, timeZone)}`;
}

/**
 * The moment a wall-clock date and time ("2026-03-29T10:00") happens in an IANA time zone, as an ISO
 * string. DST-correct: the zone's offset is worked out for that date itself. Returns null for a bad zone
 * or date. A time skipped by a DST change moves forward by the gap, as clocks do.
 */
export function zonedTimeToIso(local: string, timeZone: string): string | null {
  const x = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(local);
  if (!x || !validZone(timeZone)) return null;
  const [y, mo, d, h, mi, s] = x.slice(1).map((v) => Number(v ?? 0));
  const wall = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  if (Number.isNaN(wall)) return null;
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  /** The zone's offset from UTC (ms) at a given instant. */
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((q) => [q.type, q.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
    return asUtc - t;
  };
  // Guess with the offset at the wall time, then correct once with the offset at the guessed instant.
  const o1 = offsetAt(wall);
  let t = wall - o1;
  const o2 = offsetAt(t);
  if (wall - o2 !== t) t = wall - o2;
  // A wall time skipped by a DST change never reads back the same: use the offset from before the
  // change (the smaller one), which moves it forward by the gap in zones east and west of UTC alike.
  if (t + offsetAt(t) !== wall) t = wall - Math.min(o1, o2);
  return new Date(t).toISOString();
}
