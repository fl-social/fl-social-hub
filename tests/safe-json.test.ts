import { describe, expect, it } from "vitest";
import { parseAiJson, safeJson } from "@/lib/safe-json";

describe("safeJson", () => {
  it("reads plain JSON", () => {
    expect(safeJson('{"a":1}')).toEqual({ a: 1 });
    expect(safeJson("[1,2]")).toEqual([1, 2]);
  });
  it("strips code fences", () => {
    expect(safeJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(safeJson('```\n[{"b":2}]\n```')).toEqual([{ b: 2 }]);
  });
  it("finds JSON wrapped in prose", () => {
    expect(safeJson('Sure! Here it is: {"a":{"b":[1]}} Hope that helps.')).toEqual({ a: { b: [1] } });
    expect(safeJson("The list: [1, 2, 3].")).toEqual([1, 2, 3]);
  });
  it("returns null for empty or unreadable input", () => {
    expect(safeJson(null)).toBeNull();
    expect(safeJson(undefined)).toBeNull();
    expect(safeJson("")).toBeNull();
    expect(safeJson("no json here")).toBeNull();
    expect(safeJson("{broken")).toBeNull();
    expect(safeJson("} backwards {")).toBeNull();
  });
});

describe("parseAiJson", () => {
  it("returns the value or throws a friendly error", () => {
    expect(parseAiJson('{"ok":true}')).toEqual({ ok: true });
    expect(() => parseAiJson("nope")).toThrow(/couldn't be read/);
    expect(() => parseAiJson("nope", "Custom")).toThrow("Custom");
  });
});
