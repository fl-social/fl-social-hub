/** Times the way people say them: "6 pm", "6:30 pm", "12 noon" is just "12 pm". */
export function clock(input: string | Date | undefined | null): string {
  if (!input) return "";
  let h: number, m: number;
  if (input instanceof Date) { h = input.getHours(); m = input.getMinutes(); }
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

/** "Mon 2 Dec, 6 pm" style date and time. */
export function dateClock(iso: string | Date, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${d.toLocaleDateString("en-GB", opts)}, ${clock(d)}`;
}
