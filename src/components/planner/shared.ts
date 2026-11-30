import { displayName } from "@/lib/member-name";
import type { Campaign, Member, PlanItem } from "@/lib/types";

export type View = "board" | "calendar" | "timeline" | "list";
export type SortKey = "publishDate" | "dueDate" | "assignee" | "platform" | "status" | "title";

export const SORTS: { id: SortKey; label: string }[] = [
  { id: "publishDate", label: "Publish date" },
  { id: "dueDate", label: "Due date" },
  { id: "assignee", label: "Assignee" },
  { id: "platform", label: "Platform" },
  { id: "status", label: "Status" },
  { id: "title", label: "Title" },
];

export const PRESET_COLORS = ["#6c63ff", "#ddf24c", "#c79bf2", "#ff7a59", "#22b8a6", "#ff5fa2", "#f5b82e", "#3b82f6"];

export const NO_CAMPAIGN_COLOR = "#a7a0be";

const STATUS_ORDER = ["idea", "planned", "in_progress", "ready", "done"];

export function sortItems(items: PlanItem[], key: SortKey, members: Member[]) {
  const name = (id?: string) => (id ? (() => { const m = members.find((x) => x.id === id); return m ? displayName(m) : id; })() : "￿");
  const val = (i: PlanItem): string => {
    switch (key) {
      case "publishDate": return i.publishDate ?? "9999";
      case "dueDate": return i.dueDate ?? "9999";
      case "assignee": return name(i.assignee).toLowerCase();
      case "platform": return i.platforms[0] ?? "￿";
      case "status": return String(STATUS_ORDER.indexOf(i.status));
      case "title": return i.title.toLowerCase();
    }
  };
  return [...items].sort((a, b) => val(a).localeCompare(val(b)) || (a.publishDate ?? "").localeCompare(b.publishDate ?? ""));
}

export const campaignColor = (campaigns: Campaign[], id?: string) =>
  campaigns.find((c) => c.id === id)?.color ?? NO_CAMPAIGN_COLOR;

/** Picks dark or light text for a solid background colour. */
export function readableOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#1e1b2e" : "#ffffff";
}

export const fmtDay = (d?: string) =>
  d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "—";

export const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
