import type { DoodleName } from "@/components/doodles";

/** What the main calendar can show; shared by the server page and the filter bar. */
export const CAL_KINDS: { id: string; label: string; doodle: DoodleName }[] = [
  { id: "events", label: "Events", doodle: "party" },
  { id: "plan", label: "Plan items", doodle: "compass" },
  { id: "draft", label: "Drafts", doodle: "pencil" },
  { id: "review", label: "Awaiting approval", doodle: "hourglass" },
  { id: "scheduled", label: "Scheduled", doodle: "clock" },
  { id: "published", label: "Published", doodle: "tick" },
];
