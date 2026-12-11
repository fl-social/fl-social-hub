import { afterEach, describe, expect, it } from "vitest";
import { authSecret, safeEqual } from "@/lib/secret-compare";

describe("safeEqual", () => {
  it("matches equal strings only", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
  it("is false for missing values", () => {
    expect(safeEqual(null, null)).toBe(false);
    expect(safeEqual(undefined, "x")).toBe(false);
    expect(safeEqual("x", null)).toBe(false);
  });
});

describe("authSecret", () => {
  const saved = process.env.AUTH_SECRET;
  afterEach(() => { if (saved === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = saved; });
  it("returns AUTH_SECRET or throws when unset", () => {
    process.env.AUTH_SECRET = "s3cret";
    expect(authSecret()).toBe("s3cret");
    delete process.env.AUTH_SECRET;
    expect(() => authSecret()).toThrow(/AUTH_SECRET/);
  });
});
