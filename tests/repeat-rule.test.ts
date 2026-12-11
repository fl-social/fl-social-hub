import { describe, expect, it } from "vitest";
import { describeRepeat, firstIndexNear, occurrenceAt, wallClock, zonedDate, zonedToUtc } from "@/components/composer/repeat-rule";

describe("repeat dates", () => {
  it("weekly keeps the wall-clock time across a DST change (London)", () => {
    const rule = { freq: "weekly" as const, timeZone: "Europe/London" };
    const anchor = "2026-03-22T10:00:00.000Z"; // Sun 22 Mar, 10:00 GMT
    expect(occurrenceAt(anchor, rule, 1)).toBe("2026-03-29T09:00:00.000Z"); // 10:00 BST
    expect(occurrenceAt(anchor, rule, 2)).toBe("2026-04-05T09:00:00.000Z");
  });

  it("weekly in New York across the November change", () => {
    const rule = { freq: "weekly" as const, timeZone: "America/New_York" };
    const anchor = "2026-10-25T13:00:00.000Z"; // Sun 9:00 EDT
    expect(occurrenceAt(anchor, rule, 1)).toBe("2026-11-01T14:00:00.000Z"); // Sun 9:00 EST
  });

  it("biweekly steps 14 days", () => {
    const rule = { freq: "biweekly" as const, timeZone: "Africa/Accra" };
    expect(occurrenceAt("2026-12-27T09:00:00.000Z", rule, 1)).toBe("2027-01-10T09:00:00.000Z");
    expect(occurrenceAt("2026-12-27T09:00:00.000Z", rule, 3)).toBe("2027-02-07T09:00:00.000Z");
  });

  it("monthly keeps the date, rolls over the year, and skips short months", () => {
    const rule = { freq: "monthly" as const, timeZone: "Africa/Accra" };
    expect(occurrenceAt("2026-11-07T18:00:00.000Z", rule, 1)).toBe("2026-12-07T18:00:00.000Z");
    expect(occurrenceAt("2026-11-07T18:00:00.000Z", rule, 2)).toBe("2027-01-07T18:00:00.000Z");
    expect(occurrenceAt("2026-01-31T18:00:00.000Z", rule, 1)).toBeNull(); // no 31 Feb
    expect(occurrenceAt("2026-01-31T18:00:00.000Z", rule, 2)).toBe("2026-03-31T18:00:00.000Z");
  });

  it("wallClock / zonedToUtc / zonedDate agree", () => {
    const w = wallClock("2026-07-01T23:30:00.000Z", "Europe/London");
    expect(w).toEqual({ y: 2026, m: 7, d: 2, hh: 0, mm: 30 });
    expect(new Date(zonedToUtc(w, "Europe/London")).toISOString()).toBe("2026-07-01T23:30:00.000Z");
    expect(zonedDate("2026-07-01T23:30:00.000Z", "Europe/London")).toBe("2026-07-02");
    expect(zonedDate("2026-07-01T23:30:00.000Z", "Bad/Zone")).toBe("2026-07-01"); // falls back to UTC
  });

  it("firstIndexNear never starts past the wanted time", () => {
    const rule = { freq: "weekly" as const, timeZone: "Africa/Accra" };
    const anchor = "2026-01-04T09:00:00.000Z";
    const from = Date.parse("2026-06-01T00:00:00.000Z");
    const i = firstIndexNear(anchor, rule, from);
    expect(i).toBeGreaterThanOrEqual(1);
    expect(Date.parse(occurrenceAt(anchor, rule, i)!)).toBeLessThanOrEqual(from);
    expect(firstIndexNear(anchor, rule, Date.parse(anchor))).toBe(1);
  });

  it("describes the rule", () => {
    expect(describeRepeat("weekly", "2026-03-22T10:00:00.000Z", "Africa/Accra")).toBe("Every week on Sunday");
    expect(describeRepeat("monthly", "2026-03-22T10:00:00.000Z", "Africa/Accra")).toBe("Every month on the 22nd");
    expect(describeRepeat("biweekly", undefined, "Africa/Accra", "2026-12-31")).toBe("Every 2 weeks until 31 Dec 2026");
  });
});
