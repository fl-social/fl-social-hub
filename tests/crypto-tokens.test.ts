import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isSealed, openToken, sealToken, tryOpenToken } from "@/lib/crypto-tokens";

const env = { ...process.env };
beforeEach(() => {
  process.env.TOKEN_ENC_KEY = "key-one";
  process.env.AUTH_SECRET = "auth-secret";
});
afterEach(() => {
  process.env = { ...env };
  vi.restoreAllMocks();
});

describe("token encryption", () => {
  it("round-trips a token", () => {
    const sealed = sealToken("EAAB-token-123");
    expect(isSealed(sealed)).toBe(true);
    expect(sealed).not.toContain("EAAB");
    expect(openToken(sealed)).toBe("EAAB-token-123");
  });

  it("uses a fresh IV each time", () => {
    expect(sealToken("same")).not.toBe(sealToken("same"));
  });

  it("leaves empty and already-sealed values alone", () => {
    expect(sealToken("")).toBe("");
    expect(sealToken(undefined)).toBeUndefined();
    const once = sealToken("x");
    expect(sealToken(once)).toBe(once);
  });

  it("passes plain (older) tokens through when opening", () => {
    expect(openToken("plain-token")).toBe("plain-token");
    expect(openToken(undefined)).toBeUndefined();
    expect(tryOpenToken("plain-token")).toBe("plain-token");
  });

  it("still opens values sealed with AUTH_SECRET after TOKEN_ENC_KEY is added", () => {
    delete process.env.TOKEN_ENC_KEY;
    const sealed = sealToken("old");
    process.env.TOKEN_ENC_KEY = "new-key";
    expect(openToken(sealed)).toBe("old");
  });

  it("fails with the wrong key", () => {
    const sealed = sealToken("secret");
    process.env.TOKEN_ENC_KEY = "other";
    process.env.AUTH_SECRET = "other-too";
    expect(() => openToken(sealed)).toThrow(/couldn't be unlocked/);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(tryOpenToken(sealed)).toBeUndefined();
  });

  it("refuses to seal without any key", () => {
    delete process.env.TOKEN_ENC_KEY;
    delete process.env.AUTH_SECRET;
    expect(() => sealToken("x")).toThrow(/TOKEN_ENC_KEY/);
  });
});
