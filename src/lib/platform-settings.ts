/**
 * Per-platform post settings (shown as tabs in the composer and validated on the server).
 * Values are stored on each post target as `options`.
 */

export type FieldType = "select" | "text" | "textarea" | "toggle" | "url";
export type Options = Record<string, string | boolean | undefined>;

export interface SettingField {
  key: string;
  label: string;
  type: FieldType;
  choices?: { value: string; label: string; hint?: string }[];
  max?: number;
  placeholder?: string;
  hint?: string;
  required?: (o: Options) => boolean;
  /** Only show the field when this returns true. */
  when?: (o: Options) => boolean;
  default?: string | boolean;
}

export interface PlatformSettings {
  fields: SettingField[];
  /** What the caption is called for this platform, or null when the platform doesn't use one. */
  captionLabel: (o: Options) => string | null;
  /** Whether a thumbnail / cover can be set. */
  thumbnail: (o: Options) => "custom" | "frame" | null;
}

export const PLATFORM_SETTINGS: Record<string, PlatformSettings> = {
  youtube: {
    fields: [
      {
        key: "format", label: "Type", type: "select", default: "video",
        choices: [
          { value: "video", label: "Video", hint: "Full video with a title and description" },
          { value: "short", label: "Short", hint: "Vertical, up to 3 minutes; the title is the caption" },
        ],
      },
      { key: "title", label: "Title", type: "text", max: 100, placeholder: "What viewers see first", required: () => true },
      { key: "tags", label: "Tags", type: "text", max: 400, placeholder: "worship, sermon, first love church", hint: "Separate with commas", when: (o) => o.format !== "short" },
      {
        key: "visibility", label: "Visibility", type: "select", default: "public",
        choices: [{ value: "public", label: "Public" }, { value: "unlisted", label: "Unlisted" }, { value: "private", label: "Private" }],
      },
      { key: "madeForKids", label: "Made for kids", type: "toggle", default: false },
    ],
    captionLabel: (o) => (o.format === "short" ? null : "Description"),
    thumbnail: (o) => (o.format === "short" ? "frame" : "custom"),
  },
  facebook: {
    fields: [{
      key: "format", label: "Type", type: "select", default: "post",
      choices: [{ value: "post", label: "Post" }, { value: "reel", label: "Reel" }, { value: "story", label: "Story" }],
    }],
    captionLabel: (o) => (o.format === "story" ? null : "Caption"),
    thumbnail: (o) => (o.format === "story" ? null : "custom"),
  },
  instagram: {
    fields: [
      {
        key: "format", label: "Type", type: "select", default: "post",
        choices: [{ value: "post", label: "Post / carousel" }, { value: "reel", label: "Reel" }, { value: "story", label: "Story" }],
      },
      { key: "shareToFeed", label: "Also show Reel in the main feed", type: "toggle", default: true, when: (o) => o.format === "reel" },
    ],
    captionLabel: (o) => (o.format === "story" ? null : "Caption"),
    thumbnail: (o) => (o.format === "reel" ? "custom" : null),
  },
  tiktok: {
    fields: [
      {
        key: "privacy", label: "Who can watch", type: "select", default: "public",
        choices: [{ value: "public", label: "Everyone" }, { value: "friends", label: "Friends" }, { value: "private", label: "Only me" }],
      },
      { key: "allowComments", label: "Allow comments", type: "toggle", default: true },
      { key: "allowDuet", label: "Allow Duet", type: "toggle", default: true },
      { key: "allowStitch", label: "Allow Stitch", type: "toggle", default: true },
    ],
    captionLabel: () => "Caption",
    thumbnail: () => "frame",
  },
  pinterest: {
    fields: [
      { key: "board", label: "Board", type: "text", max: 100, placeholder: "e.g. Sermon quotes" },
      { key: "pinTitle", label: "Pin title", type: "text", max: 100, placeholder: "Short, searchable title" },
      { key: "link", label: "Destination link", type: "url", max: 500, placeholder: "https://firstlovecenter.com/…" },
    ],
    captionLabel: () => "Description",
    thumbnail: () => "custom",
  },
  telegram: {
    fields: [
      { key: "silent", label: "Send without notification sound", type: "toggle", default: false },
      { key: "pin", label: "Pin in the channel", type: "toggle", default: false },
    ],
    captionLabel: () => "Message",
    thumbnail: () => null,
  },
};

export function defaultOptions(platform: string): Options {
  const s = PLATFORM_SETTINGS[platform];
  return Object.fromEntries((s?.fields ?? []).filter((f) => f.default !== undefined).map((f) => [f.key, f.default]));
}

/** Keeps only known keys with the right types and lengths. */
export function cleanOptions(platform: string, raw: unknown): Options {
  const s = PLATFORM_SETTINGS[platform];
  if (!s || typeof raw !== "object" || !raw) return {};
  const out: Options = {};
  for (const f of s.fields) {
    const v = (raw as Record<string, unknown>)[f.key];
    if (f.type === "toggle") out[f.key] = v === true;
    else if (f.type === "select") out[f.key] = f.choices?.some((c) => c.value === v) ? String(v) : (f.default as string | undefined);
    else if (typeof v === "string" && v.trim()) out[f.key] = v.trim().slice(0, f.max ?? 1000);
  }
  return out;
}

/** Returns a human error for the first problem, or null. */
export function validateOptions(platform: string, platformName: string, o: Options): string | null {
  const s = PLATFORM_SETTINGS[platform];
  if (!s) return null;
  for (const f of s.fields) {
    if (f.when && !f.when(o)) continue;
    const v = o[f.key];
    if (f.required?.(o) && (typeof v !== "string" || !v.trim())) return `${platformName}: add a ${f.label.toLowerCase()}.`;
    if (typeof v === "string" && f.max && v.length > f.max) return `${platformName}: ${f.label.toLowerCase()} is ${v.length} characters (limit ${f.max}).`;
    if (f.type === "url" && typeof v === "string" && v && !/^https:\/\//.test(v)) return `${platformName}: the ${f.label.toLowerCase()} must start with https://`;
  }
  return null;
}

/**
 * Typical high-engagement times (day 0 = Sunday, 24h, the viewer's local time).
 * Used until each channel's own analytics are connected, then replaced by real audience data.
 */
export const TYPICAL_BEST_TIMES: Record<string, { day: number; hour: number }[]> = {
  youtube: [{ day: 0, hour: 7 }, { day: 3, hour: 19 }, { day: 6, hour: 18 }],
  facebook: [{ day: 0, hour: 8 }, { day: 3, hour: 13 }, { day: 4, hour: 19 }],
  instagram: [{ day: 0, hour: 8 }, { day: 3, hour: 12 }, { day: 5, hour: 19 }],
  tiktok: [{ day: 2, hour: 19 }, { day: 5, hour: 20 }, { day: 6, hour: 11 }],
  pinterest: [{ day: 6, hour: 20 }, { day: 0, hour: 21 }, { day: 5, hour: 15 }],
  telegram: [{ day: 0, hour: 7 }, { day: 3, hour: 18 }, { day: 5, hour: 17 }],
};
