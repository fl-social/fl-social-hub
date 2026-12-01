import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { appUrl } from "./drive";

/**
 * Short-lived public links to media, for platforms that fetch files from a URL (Instagram,
 * Facebook videos). The link is signed and expires, so nothing becomes permanently public.
 */
const key = () => process.env.AUTH_SECRET ?? "fl-social-hub";
const sign = (id: string, exp: number) => createHmac("sha256", key()).update(`${id}.${exp}`).digest("base64url");

export function publicMediaUrl(id: string, ttlSeconds = 6 * 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `${appUrl()}/api/m/${id}?e=${exp}&s=${sign(id, exp)}`;
}

export function checkPublicMedia(id: string, e: string | null, s: string | null) {
  const exp = Number(e);
  if (!s || !Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const want = Buffer.from(sign(id, exp));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got);
}
