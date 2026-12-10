/**
 * Browser-only: hands a ready-made edit from the clip cutter to the editor page. Kept in memory
 * (client-side navigation keeps this module alive), so the opened video doesn't have to load again.
 */
import type { Asset } from "./assets";
import type { Project } from "./types";

export type Handoff = { assets: Asset[]; project: Project; draft?: { title?: string; caption?: string }; transcripts?: Record<string, import("./types").Line[]> };

let pending: Handoff | null = null;
export const sendToEditor = (h: Handoff) => { pending = h; };
export const takeHandoff = () => { const h = pending; pending = null; return h; };
