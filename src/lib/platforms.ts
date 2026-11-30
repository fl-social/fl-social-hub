export type PublishMode = "auto" | "manual";

export interface PlatformInfo {
  id: string;
  name: string;
  short: string;
  color: string;
  /** "auto" = the app will publish via API once connected (Phase 2). "manual" = checklist hand-off. */
  mode: PublishMode;
  captionLimit: number;
  note?: string;
  /** Opens the platform so a teammate can paste/post by hand. */
  composeUrl?: (text: string) => string;
}

export const PLATFORMS: PlatformInfo[] = [
  { id: "youtube", name: "YouTube", short: "YT", color: "#FF0033", mode: "auto", captionLimit: 5000, note: "Videos & Shorts. Community posts are manual." },
  { id: "facebook", name: "Facebook", short: "FB", color: "#1877F2", mode: "auto", captionLimit: 63206 },
  { id: "instagram", name: "Instagram", short: "IG", color: "#E1306C", mode: "auto", captionLimit: 2200 },
  { id: "tiktok", name: "TikTok", short: "TT", color: "#111111", mode: "auto", captionLimit: 2200 },
  { id: "pinterest", name: "Pinterest", short: "PI", color: "#E60023", mode: "auto", captionLimit: 500 },
  { id: "telegram", name: "Telegram", short: "TG", color: "#229ED9", mode: "auto", captionLimit: 4096 },
  {
    id: "x", name: "X", short: "X", color: "#000000", mode: "manual", captionLimit: 280,
    note: "X API is pay-per-use, so posts are handed off manually.",
    composeUrl: (t) => `https://x.com/intent/post?text=${encodeURIComponent(t)}`,
  },
  { id: "snapchat", name: "Snapchat", short: "SC", color: "#FFFC00", mode: "manual", captionLimit: 250, note: "No public posting API." },
  { id: "whatsapp", name: "WhatsApp Channel", short: "WA", color: "#25D366", mode: "manual", captionLimit: 65536, note: "No official Channels API." },
  { id: "medium", name: "Medium", short: "MD", color: "#000000", mode: "manual", captionLimit: 100000, note: "Medium no longer issues API tokens.", composeUrl: () => "https://medium.com/new-story" },
];

export const platformById = (id: string) => PLATFORMS.find((p) => p.id === id);
