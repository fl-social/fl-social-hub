import "server-only";
import { getSetting, putSetting } from "./data";
import type { DriveSettings } from "./types";
import { isSealed, sealToken, tryOpenToken } from "./crypto-tokens";

/**
 * Google Drive storage. An admin connects the church's Google account once (scope: drive.file,
 * so the app only sees files it created). Browsers upload straight to Drive via resumable sessions,
 * so large videos never pass through our server.
 */

const SCOPES = ["https://www.googleapis.com/auth/drive.file", "openid", "email"];
const ROOT_FOLDER_NAME = "FL Social Hub";

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const redirectUri = () => `${appUrl()}/api/drive/callback`;

/** Drive settings with the refresh token unlocked (it's stored encrypted; see crypto-tokens.ts). */
export const driveSettings = async (): Promise<DriveSettings> => {
  const s = (await getSetting<DriveSettings>("drive")) ?? {};
  // A token saved before encryption is encrypted now.
  if (s.refreshToken && !isSealed(s.refreshToken)) await saveDriveSettings(s).catch(() => {});
  return s.refreshToken ? { ...s, refreshToken: tryOpenToken(s.refreshToken) ?? s.refreshToken } : s;
};
export const saveDriveSettings = async (s: DriveSettings) => putSetting("drive", { ...s, refreshToken: sealToken(s.refreshToken) });
export const driveConfigured = () => !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export function driveAuthUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.AUTH_GOOGLE_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeDriveCode(code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.AUTH_GOOGLE_ID!,
      client_secret: process.env.AUTH_GOOGLE_SECRET!,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Token exchange failed: ${await res.text()}`);
  const tok = (await res.json()) as { access_token: string; refresh_token?: string; id_token?: string };
  if (!tok.refresh_token) throw new Error("Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again.");
  const info = await (await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tok.access_token}` },
  })).json();
  return { refreshToken: tok.refresh_token, email: info.email as string };
}

let cached: { token: string; exp: number } | null = null;

export async function driveAccessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const s = await driveSettings();
  if (!s.refreshToken) throw new Error("Google Drive is not connected. An admin can connect it in Settings.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: s.refreshToken,
      client_id: process.env.AUTH_GOOGLE_ID!,
      client_secret: process.env.AUTH_GOOGLE_SECRET!,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Drive token refresh failed: ${await res.text()}`);
  const t = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

async function driveFetch(path: string, init: RequestInit = {}) {
  const token = await driveAccessToken();
  return fetch(`https://www.googleapis.com${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
  });
}

async function findOrCreateFolder(name: string, parentId?: string): Promise<string> {
  const q = [
    `name = '${name.replace(/'/g, "\\'")}'`,
    "mimeType = 'application/vnd.google-apps.folder'",
    "trashed = false",
    parentId ? `'${parentId}' in parents` : null,
  ].filter(Boolean).join(" and ");
  const found = await (await driveFetch(
    `/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
  )).json();
  if (found.files?.[0]?.id) return found.files[0].id;
  const res = await driveFetch(`/drive/v3/files?supportsAllDrives=true&fields=id`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: parentId ? [parentId] : undefined }),
  });
  if (!res.ok) throw new Error(`Could not create Drive folder: ${await res.text()}`);
  return (await res.json()).id;
}

async function rootFolder(): Promise<string> {
  const s = await driveSettings();
  if (s.rootFolderId) return s.rootFolderId;
  const root = await findOrCreateFolder(ROOT_FOLDER_NAME);
  await saveDriveSettings({ ...s, rootFolderId: root });
  return root;
}

/** FL Social Hub / Meeting recordings */
export async function meetingRecordingsFolder(): Promise<string> {
  return findOrCreateFolder("Meeting recordings", await rootFolder());
}

/** FL Social Hub / 2026 / 11-Nov */
export async function monthFolder(date = new Date()): Promise<string> {
  const root = await rootFolder();
  const year = await findOrCreateFolder(String(date.getFullYear()), root);
  const month = `${String(date.getMonth() + 1).padStart(2, "0")}-${date.toLocaleString("en", { month: "short" })}`;
  return findOrCreateFolder(month, year);
}

/** Start a resumable upload; returns the session URL the browser PUTs the file to. */
export async function startResumableUpload(opts: { name: string; mimeType: string; size: number; origin: string; folderId?: string }) {
  const folderId = opts.folderId ?? (await monthFolder());
  const res = await driveFetch(`/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": opts.mimeType || "application/octet-stream",
      "X-Upload-Content-Length": String(opts.size),
      // Lets the browser upload directly to this session (CORS).
      Origin: opts.origin,
    },
    body: JSON.stringify({ name: opts.name, parents: [folderId] }),
  });
  const location = res.headers.get("location");
  if (!res.ok || !location) throw new Error(`Could not start Drive upload: ${await res.text()}`);
  return { uploadUrl: location, folderId };
}

export async function driveFileMeta(fileId: string) {
  const fields = "id,name,mimeType,size,parents,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis)";
  const res = await driveFetch(`/drive/v3/files/${fileId}?fields=${fields}&supportsAllDrives=true`);
  if (!res.ok) throw new Error(`Drive file lookup failed: ${await res.text()}`);
  return res.json();
}

/** Streams a thumbnail for previews (Drive thumbnail links need auth). */
export async function driveThumbnail(fileId: string) {
  const meta = await (await driveFetch(`/drive/v3/files/${fileId}?fields=thumbnailLink&supportsAllDrives=true`)).json();
  if (!meta.thumbnailLink) return null;
  const token = await driveAccessToken();
  return fetch(String(meta.thumbnailLink).replace(/=s\d+$/, "=s480"), {
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** Streams the file content (supports Range for video previews). */
export async function driveFileStream(fileId: string, range?: string | null) {
  return driveFetch(`/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`, {
    headers: range ? { Range: range } : {},
  });
}

/** Deletes a file the app made (used for temporary meeting recordings). */
export async function driveDelete(fileId: string) {
  const res = await driveFetch(`/drive/v3/files/${fileId}?supportsAllDrives=true`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Drive delete failed: ${await res.text()}`);
}

/** Moves a file to Drive's bin (recoverable there for 30 days), rather than deleting it for good. */
export async function driveTrash(fileId: string) {
  const res = await driveFetch(`/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Drive said no (${res.status}).`);
}

/* ---------- what may be uploaded, and how files are served back ---------- */

const MB = 1024 * 1024;
export const UPLOAD_LIMITS = { image: 50 * MB, video: 2048 * MB, audio: 500 * MB } as const;

/** Images (not SVG, which can carry script) and videos for the media library. */
export function mediaUploadProblem(mimeType: string, size: number): string | null {
  const t = mimeType.toLowerCase().split(";")[0].trim();
  if (t.startsWith("image/") && !t.includes("svg")) return size > UPLOAD_LIMITS.image ? "Pictures can be up to 50 MB." : null;
  if (t.startsWith("video/")) return size > UPLOAD_LIMITS.video ? "Videos can be up to 2 GB." : null;
  return "Only pictures and videos can be uploaded here.";
}

/** Sound (webm/ogg/mp4 audio, mp3…) for meeting recordings. */
export function recordingUploadProblem(mimeType: string, size: number): string | null {
  const t = mimeType.toLowerCase().split(";")[0].trim();
  if (!(t.startsWith("audio/") || t === "video/webm" || t === "video/ogg" || t === "video/mp4")) return "Only sound recordings can be kept for meetings.";
  return size > UPLOAD_LIMITS.audio ? "Recordings can be up to 500 MB." : null;
}

/** Types the browser may show inline from our own address; anything else is sent as a download. */
export const inlineSafeType = (mimeType: string) => {
  const t = mimeType.toLowerCase().split(";")[0].trim();
  return (t.startsWith("image/") && !t.includes("svg")) || t.startsWith("video/") || t.startsWith("audio/");
};

/** Headers that stop an uploaded file from running as a page on the app's address. */
export function protectFileHeaders(headers: Headers, mimeType: string, name = "file") {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "sandbox");
  if (!inlineSafeType(mimeType)) {
    headers.set("Content-Type", "application/octet-stream");
    if (!headers.has("Content-Disposition")) headers.set("Content-Disposition", `attachment; filename="${name.replace(/[^\w .-]+/g, "").slice(0, 120) || "file"}"`);
  }
  return headers;
}
