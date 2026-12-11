import "server-only";
import { getSetting, putSetting } from "./data";
import { appUrl } from "./drive";
import { isSealed, sealToken, tryOpenToken } from "./crypto-tokens";

/**
 * Sends notification emails from the church's Google account via the Gmail API (free).
 * An admin connects the sending account once in Settings (scope: gmail.send only).
 */

export interface MailerSettings {
  refreshToken?: string;
  email?: string;
  connectedAt?: string;
  connectedBy?: string;
}

const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "openid", "email"];
const redirectUri = () => `${appUrl()}/api/mailer/callback`;

/** Mailer settings with the refresh token unlocked (it's stored encrypted; see crypto-tokens.ts). */
export const mailerSettings = async (): Promise<MailerSettings> => {
  const s = (await getSetting<MailerSettings>("mailer")) ?? {};
  // A token saved before encryption is encrypted now.
  if (s.refreshToken && !isSealed(s.refreshToken)) {
    try { await putSetting("mailer", { ...s, refreshToken: sealToken(s.refreshToken) }); } catch (e) { console.warn("[mailer] re-saving token encrypted failed", e); /* stays as it was */ }
  }
  return s.refreshToken ? { ...s, refreshToken: tryOpenToken(s.refreshToken) ?? s.refreshToken } : s;
};

export function mailerAuthUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.AUTH_GOOGLE_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function connectMailer(code: string, by: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: process.env.AUTH_GOOGLE_ID!, client_secret: process.env.AUTH_GOOGLE_SECRET!,
      redirect_uri: redirectUri(), grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Couldn't connect email: ${await res.text()}`);
  const tok = (await res.json()) as { access_token: string; refresh_token?: string };
  if (!tok.refresh_token) throw new Error("Google didn't return a long-term token. Remove the app's access at myaccount.google.com/permissions and connect again.");
  const info = await (await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
  await putSetting("mailer", { refreshToken: sealToken(tok.refresh_token), email: info.email, connectedAt: new Date().toISOString(), connectedBy: by });
  return info.email as string;
}

let cached: { token: string; exp: number } | null = null;

async function accessToken() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const s = await mailerSettings();
  if (!s.refreshToken) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: s.refreshToken, client_id: process.env.AUTH_GOOGLE_ID!, client_secret: process.env.AUTH_GOOGLE_SECRET!, grant_type: "refresh_token",
    }),
  });
  if (!res.ok) { console.error("[mailer] token refresh failed", res.status); return null; }
  const t = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const b64url = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`);

/** Sends one branded notification email. Returns false (without throwing) when email isn't set up or fails. */
export async function sendMail(to: string, subject: string, text: string, link?: string, opts: { button?: string; footer?: string } = {}): Promise<boolean> {
  const token = await accessToken();
  if (!token) return false;
  const url = link ? `${appUrl()}${link}` : appUrl();
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5fb;font-family:Arial,Helvetica,sans-serif;color:#1e1b2e">
<div style="max-width:520px;margin:0 auto;padding:28px 20px">
  <div style="font-weight:800;font-size:18px;margin-bottom:16px"><span style="display:inline-block;background:#ddf24c;border-radius:10px;padding:4px 8px;margin-right:6px">&#9829;</span>Tables</div>
  <div style="background:#ffffff;border:1px solid #e6ddf3;border-radius:20px;padding:22px">
    <div style="font-size:18px;font-weight:700;margin-bottom:8px">${esc(subject)}</div>
    <div style="font-size:14px;line-height:1.55;color:#4a4560;white-space:pre-line">${esc(text)}</div>
    <a href="${esc(url)}" style="display:inline-block;margin-top:18px;background:#6c63ff;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:999px">${esc(opts.button ?? "Open in Tables")}</a>
  </div>
  <div style="font-size:11px;color:#6b6585;margin-top:14px">${esc(opts.footer ?? "You're getting this because of your notification settings in Tables. Change them under My settings.")}</div>
</div></body></html>`;
  const raw = [
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(html, "utf8").toString("base64"),
  ].join("\r\n");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: b64url(raw) }),
  });
  if (!res.ok) { console.error("[mailer] send failed", res.status, (await res.text()).slice(0, 300)); return false; }
  return true;
}
