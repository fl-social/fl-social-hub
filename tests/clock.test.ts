import { describe, expect, it } from "vitest";
import { clock, zonedTimeToIso } from "@/lib/clock";

describe("zonedTimeToIso", () => {
  it("Africa/Accra is UTC all year", () => {
    expect(zonedTimeToIso("2026-01-15T10:00", "Africa/Accra")).toBe("2026-01-15T10:00:00.000Z");
    expect(zonedTimeToIso("2026-07-15T18:30", "Africa/Accra")).toBe("2026-07-15T18:30:00.000Z");
  });

  it("Europe/London across the March 2026 change (29 Mar, 01:00 UTC)", () => {
    expect(zonedTimeToIso("2026-03-28T10:00", "Europe/London")).toBe("2026-03-28T10:00:00.000Z"); // GMT
    expect(zonedTimeToIso("2026-03-29T10:00", "Europe/London")).toBe("2026-03-29T09:00:00.000Z"); // BST
    expect(zonedTimeToIso("2026-03-29T00:30", "Europe/London")).toBe("2026-03-29T00:30:00.000Z"); // just before
    // 01:30 doesn't exist that night: moves forward by the gap (02:30 BST = 01:30 UTC).
    expect(zonedTimeToIso("2026-03-29T01:30", "Europe/London")).toBe("2026-03-29T01:30:00.000Z");
  });

  it("Europe/London across the October change (25 Oct 2026)", () => {
    expect(zonedTimeToIso("2026-10-24T10:00", "Europe/London")).toBe("2026-10-24T09:00:00.000Z");
    expect(zonedTimeToIso("2026-10-25T10:00", "Europe/London")).toBe("2026-10-25T10:00:00.000Z");
  });

  it("America/New_York across the March 2026 change (8 Mar)", () => {
    expect(zonedTimeToIso("2026-03-07T09:00", "America/New_York")).toBe("2026-03-07T14:00:00.000Z"); // EST
    expect(zonedTimeToIso("2026-03-08T09:00", "America/New_York")).toBe("2026-03-08T13:00:00.000Z"); // EDT
    // 02:30 is skipped: becomes 03:30 EDT.
    expect(zonedTimeToIso("2026-03-08T02:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
  });

  it("America/New_York across the November change (1 Nov 2026)", () => {
    expect(zonedTimeToIso("2026-10-31T18:00", "America/New_York")).toBe("2026-10-31T22:00:00.000Z");
    expect(zonedTimeToIso("2026-11-01T18:00", "America/New_York")).toBe("2026-11-01T23:00:00.000Z");
  });

  it("keeps seconds and rejects bad input", () => {
    expect(zonedTimeToIso("2026-01-15T10:00:45", "Africa/Accra")).toBe("2026-01-15T10:00:45.000Z");
    expect(zonedTimeToIso("not a date", "Africa/Accra")).toBeNull();
    expect(zonedTimeToIso("2026-01-15T10:00", "Not/AZone")).toBeNull();
  });
});

describe("clock", () => {
  it("formats times the way people say them", () => {
    expect(clock("18:00")).toBe("6 pm");
    expect(clock("18:30")).toBe("6:30 pm");
    expect(clock("00:05")).toBe("12:05 am");
    expect(clock("12:00")).toBe("12 pm");
    expect(clock(new Date("2026-01-15T09:15:00Z"), "Africa/Accra")).toBe("9:15 am");
    expect(clock("")).toBe("");
  });
});
