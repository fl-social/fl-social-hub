import "server-only";
import { listMedia } from "@/lib/data";
import type { PickerConfig } from "./picker";

/** Videos and photos from Media, for the Studio's "From Media" list. */
export async function studioLibrary() {
  return (await listMedia())
    .filter((m) => m.mimeType.startsWith("video/") || m.mimeType.startsWith("image/"))
    .map((m) => ({ id: m.id, name: m.name, size: m.size, mimeType: m.mimeType }));
}

/**
 * Google's Drive picker needs the app's OAuth client, an API key restricted to this site, and the
 * Google Cloud project number. All three are public by design; it's off until they're set.
 */
export function pickerConfig(): PickerConfig | null {
  const clientId = process.env.AUTH_GOOGLE_ID, apiKey = process.env.GOOGLE_PICKER_API_KEY, appId = process.env.GOOGLE_PROJECT_NUMBER;
  return clientId && apiKey && appId ? { clientId, apiKey, appId } : null;
}
