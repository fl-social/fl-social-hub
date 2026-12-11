import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { authSecret } from "./secret-compare";
import { appUrl } from "./drive";

/**
 * Short-lived public links to media, for platforms that fetch files from a URL (Instagram,
 * Facebook videos). The link is signed and expires, so nothing becomes permanently public.
 */
const key = () => authSecret();
const sign = (id: string, exp: number, f = "") => createHmac("sha256", key()).update(`${id}.${exp}${f ? `.${f}` : ""}`).digest("base64url");

/** jpeg: serve images converted to JPEG (Instagram only accepts JPEG). */
export function publicMediaUrl(id: string, opts: { jpeg?: boolean; ttlSeconds?: number } = {}) {
  const exp = Math.floor(Date.now() / 1000) + (opts.ttlSeconds ?? 6 * 3600);
  const f = opts.jpeg ? "jpg" : "";
  return `${appUrl()}/api/m/${id}?e=${exp}${f ? `&f=${f}` : ""}&s=${sign(id, exp, f)}`;
}

export function checkPublicMedia(id: string, e: string | null, s: string | null, f: string | null = null) {
  const exp = Number(e);
  if (!s || !Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const want = Buffer.from(sign(id, exp, f ?? ""));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got);
}
