import "server-only";
import { cache } from "react";
import { getSetting } from "./data";

export const DEFAULT_ASSISTANT_NAME = "Assistant";
export const ASSISTANT_NAME_MAX = 30;

/**
 * The AI assistant's name, chosen by an admin in Settings (stored as the "assistant" setting).
 * Falls back to the ASSISTANT_NAME environment variable, then to "Assistant".
 */
export const assistantName = cache(async (): Promise<string> => {
  const s = await getSetting<{ name?: string }>("assistant").catch(() => null);
  return s?.name?.trim() || process.env.ASSISTANT_NAME?.trim() || DEFAULT_ASSISTANT_NAME;
});
