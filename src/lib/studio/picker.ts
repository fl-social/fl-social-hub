/**
 * Browser-only: open a video or photo from anyone's Google Drive with Google's own file picker.
 * The person signs in with their Google account and chooses the file (a pasted link jumps straight
 * to it). Tables only gets access to the files they choose ("drive.file"), and downloads them straight
 * from Google to this device.
 */

export type PickerConfig = { clientId: string; apiKey: string; appId: string };
export type PickedFile = { id: string; name: string; mimeType: string; sizeBytes?: number };

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { google?: any; gapi?: any }
}

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scripts.delete(src); reject(new Error("Couldn't load Google's file picker. Check your connection.")); };
      document.head.appendChild(s);
    }));
  }
  return scripts.get(src)!;
}

async function ready() {
  await Promise.all([loadScript("https://accounts.google.com/gsi/client"), loadScript("https://apis.google.com/js/api.js")]);
  if (!window.google?.picker) await new Promise<void>((resolve) => window.gapi.load("picker", { callback: resolve }));
}

const SCOPE = "https://www.googleapis.com/auth/drive.file";
let token: { value: string; exp: number } | null = null;
let client: any = null;

/** The person's own Google access, asking them (in a Google pop-up) when needed. */
export async function driveToken(cfg: PickerConfig): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  await ready();
  return new Promise((resolve, reject) => {
    client = window.google.accounts.oauth2.initTokenClient({
      client_id: cfg.clientId,
      scope: SCOPE,
      callback: (r: any) => {
        if (r.error || !r.access_token) return reject(new Error(r.error === "access_denied" ? "Google Drive access wasn't allowed." : "Couldn't sign in to Google Drive."));
        token = { value: r.access_token, exp: Date.now() + Number(r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e: any) => reject(new Error(e?.type === "popup_closed" ? "The Google sign-in window was closed." : "Couldn't open the Google sign-in window. Allow pop-ups for this site.")),
    });
    client.requestAccessToken({ prompt: token ? "" : undefined });
  });
}

/** Pulls the file ID out of a Drive link (or accepts a bare ID). */
export function driveIdFromLink(link: string): string | null {
  const s = link.trim();
  const m = s.match(/\/d\/([\w-]{20,})/) ?? s.match(/[?&]id=([\w-]{20,})/) ?? s.match(/^([\w-]{25,})$/);
  return m ? m[1] : null;
}

/**
 * Shows Google's picker. With `fileId` it opens on that one file, so the person just presses Select.
 * Resolves to null if they close it.
 */
export async function pickFromDrive(cfg: PickerConfig, opts: { fileId?: string; multiple?: boolean; videosOnly?: boolean } = {}): Promise<PickedFile[] | null> {
  const oauth = await driveToken(cfg);
  await ready();
  const g = window.google;
  return new Promise((resolve) => {
    const view = new g.picker.DocsView(g.picker.ViewId.DOCS)
      .setIncludeFolders(true)
      .setEnableDrives(true)
      .setMimeTypes(opts.videosOnly ? "video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo" : "video/mp4,video/quicktime,video/webm,video/x-matroska,image/jpeg,image/png,image/webp,image/heic");
    if (opts.fileId) view.setFileIds(opts.fileId);
    const builder = new g.picker.PickerBuilder()
      .setAppId(cfg.appId)
      .setDeveloperKey(cfg.apiKey)
      .setOAuthToken(oauth)
      .addView(view)
      .enableFeature(g.picker.Feature.SUPPORT_DRIVES)
      .setTitle(opts.fileId ? "Press Select to open this file in Tables" : "Choose from Google Drive")
      .setCallback((data: any) => {
        const action = data[g.picker.Response.ACTION];
        if (action === g.picker.Action.PICKED) {
          resolve((data[g.picker.Response.DOCUMENTS] as any[]).map((d) => ({
            id: d[g.picker.Document.ID], name: d[g.picker.Document.NAME], mimeType: d[g.picker.Document.MIME_TYPE], sizeBytes: d.sizeBytes,
          })));
        } else if (action === g.picker.Action.CANCEL) resolve(null);
      });
    if (opts.multiple) builder.enableFeature(g.picker.Feature.MULTISELECT_ENABLED);
    builder.build().setVisible(true);
  });
}
