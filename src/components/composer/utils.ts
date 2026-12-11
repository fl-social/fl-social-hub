import type { Options } from "@/lib/platform-settings";
import type { Post } from "@/lib/types";
import type { RepeatChoice } from "./repeat-rule";

export type PublishMode = "draft" | "now" | "schedule";

/** Everything the composer form holds; autosaved as one piece. */
export interface Draft {
  title: string;
  caption: string;
  captionMode: "same" | "custom";
  overrides: Record<string, string>;
  selected: string[];
  options: Record<string, Options>;
  mediaIds: string[];
  thumbnail?: Post["thumbnail"];
  mode: PublishMode;
  when: string;
  groupId: string;
  repeat: RepeatChoice;
  repeatEnd: string;
}

export function toLocalInput(d?: Date | string) {
  if (!d) return "";
  const x = typeof d === "string" ? new Date(d) : d;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

export const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

/** Puts text where the cursor is in a textarea (or at the end), and returns the new value. */
export function insertAt(el: HTMLTextAreaElement | null, value: string, text: string, how: "cursor" | "append") {
  if (how === "append" || !el) {
    const base = value.trimEnd();
    const next = base ? `${base}\n\n${text}` : text;
    return { next, cursor: next.length };
  }
  const s = el.selectionStart ?? value.length;
  const e = el.selectionEnd ?? value.length;
  const next = value.slice(0, s) + text + value.slice(e);
  return { next, cursor: s + text.length };
}
