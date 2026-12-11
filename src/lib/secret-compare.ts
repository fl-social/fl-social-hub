import { createHash, timingSafeEqual } from "crypto";

/**
 * Compares two secrets in constant time. Both sides are hashed first, so the buffers are always
 * the same length and the comparison doesn't reveal how long the expected secret is.
 */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y) && a.length === b.length;
}

/** AUTH_SECRET, required for signing links and webhook secrets. Read when used, so builds work without it. */
export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET isn't set. Add it to the app's environment variables.");
  return s;
}
