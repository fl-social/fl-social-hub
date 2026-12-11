import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

/**
 * Encrypts account tokens (Drive, Gmail sender, Facebook, Instagram, TikTok, YouTube, Pinterest)
 * before they're stored, so a leaked database or backup doesn't hand over the accounts.
 *
 * AES-256-GCM with a key derived from TOKEN_ENC_KEY (or AUTH_SECRET when that isn't set).
 * Stored form: "enc:v1:<iv>:<tag>:<ciphertext>" (base64url). Values without the prefix are
 * older plain tokens: they read as they are and are encrypted the next time they're saved.
 */

const PREFIX = "enc:v1:";
const SALT = "tables-token-encryption";

const keys = new Map<string, Buffer>();
function keyFrom(secret: string) {
  let k = keys.get(secret);
  if (!k) {
    k = Buffer.from(hkdfSync("sha256", secret, SALT, "account-tokens:v1", 32));
    keys.set(secret, k);
  }
  return k;
}

/** The key used for new values: TOKEN_ENC_KEY, else AUTH_SECRET. */
function sealingSecret() {
  const s = process.env.TOKEN_ENC_KEY || process.env.AUTH_SECRET;
  if (!s) throw new Error("TOKEN_ENC_KEY (or AUTH_SECRET) isn't set, so account tokens can't be stored safely.");
  return s;
}

/** Every key a stored value might have been sealed with (so adding TOKEN_ENC_KEY later doesn't lock old ones). */
const openingSecrets = () => [...new Set([process.env.TOKEN_ENC_KEY, process.env.AUTH_SECRET].filter((s): s is string => !!s))];

export const isSealed = (v: unknown): v is string => typeof v === "string" && v.startsWith(PREFIX);

/** Encrypts a token for storage. Empty values and values that are already encrypted are left alone. */
export function sealToken<T extends string | undefined>(plain: T): T {
  if (!plain || isSealed(plain)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(sealingSecret()), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${ct.toString("base64url")}` as T;
}

/**
 * Decrypts a stored token. Plain (older) values come back unchanged. Throws when the value can't be
 * opened, e.g. because the key was changed.
 */
export function openToken<T extends string | undefined>(stored: T): T {
  if (!stored || !isSealed(stored)) return stored;
  const [iv, tag, ct] = stored.slice(PREFIX.length).split(":");
  for (const secret of openingSecrets()) {
    try {
      const d = createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64url"));
      d.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8") as T;
    } catch { /* try the next key */ }
  }
  throw new Error("A saved account token couldn't be unlocked (TOKEN_ENC_KEY may have changed). Reconnect the account.");
}

/** Like openToken, but gives undefined instead of throwing (the caller treats it as "needs reconnecting"). */
export function tryOpenToken(stored: string | undefined): string | undefined {
  try {
    return openToken(stored);
  } catch (e) {
    console.error("[tokens]", (e as Error).message);
    return undefined;
  }
}
