import {
  siFacebook, siInstagram, siMedium, siPinterest, siSnapchat, siTelegram, siTiktok, siWhatsapp, siX, siYoutube,
} from "simple-icons";

/**
 * Only platforms FL Social Hub can connect to through an official API are offered anywhere in the app.
 * (X, Snapchat, WhatsApp Channels and Medium were removed: no usable free API.)
 */
export interface PlatformInfo {
  id: string;
  name: string;
  color: string;
  /** SVG path (24x24 viewBox) for the platform's logo. */
  icon: string;
  captionLimit: number;
  /** What the inbox can show for this platform once connected. */
  inbox: { comments: boolean; messages: boolean };
  note?: string;
}

export const PLATFORMS: PlatformInfo[] = [
  { id: "youtube", name: "YouTube", color: "#FF0033", icon: siYoutube.path, captionLimit: 5000, inbox: { comments: true, messages: false }, note: "Videos & Shorts" },
  { id: "facebook", name: "Facebook", color: "#0866FF", icon: siFacebook.path, captionLimit: 63206, inbox: { comments: true, messages: true }, note: "Page posts, Reels & Messenger" },
  { id: "instagram", name: "Instagram", color: "#E1306C", icon: siInstagram.path, captionLimit: 2200, inbox: { comments: true, messages: true }, note: "Posts, carousels, Reels & DMs" },
  { id: "tiktok", name: "TikTok", color: "#111111", icon: siTiktok.path, captionLimit: 2200, inbox: { comments: false, messages: false }, note: "Videos" },
  { id: "pinterest", name: "Pinterest", color: "#BD081C", icon: siPinterest.path, captionLimit: 500, inbox: { comments: false, messages: false }, note: "Pins" },
  { id: "telegram", name: "Telegram", color: "#26A5E4", icon: siTelegram.path, captionLimit: 4096, inbox: { comments: true, messages: true }, note: "Channel posts & bot messages" },
];

/** Publishing platforms only (what posts can target). */
export const platformById = (id: string) => PLATFORMS.find((p) => p.id === id);

/**
 * Extra platforms offered in the Planner only. There's no usable API, so the team posts on these
 * by hand; they never become post targets.
 */
export const PLANNING_ONLY: PlatformInfo[] = [
  { id: "x", name: "X", color: "#000000", icon: siX.path, captionLimit: 280, inbox: { comments: false, messages: false }, note: "Post manually" },
  { id: "snapchat", name: "Snapchat", color: "#FFFC00", icon: siSnapchat.path, captionLimit: 250, inbox: { comments: false, messages: false }, note: "Post manually" },
  { id: "whatsapp", name: "WhatsApp Channel", color: "#25D366", icon: siWhatsapp.path, captionLimit: 65536, inbox: { comments: false, messages: false }, note: "Post manually" },
  { id: "medium", name: "Medium", color: "#000000", icon: siMedium.path, captionLimit: 100000, inbox: { comments: false, messages: false }, note: "Post manually" },
];

export const PLAN_PLATFORMS = [...PLATFORMS, ...PLANNING_ONLY];
export const anyPlatformById = (id: string) => PLAN_PLATFORMS.find((p) => p.id === id);
export const isManualPlatform = (id: string) => PLANNING_ONLY.some((p) => p.id === id);
