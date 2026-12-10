/** Shared shapes for the Studio (video editor + AI clip cutter). All times are seconds in the source video. */

/** A piece of the transcript: a short phrase and when it's said. */
export type Line = { start: number; end: number; text: string };

/** A part of the source video that's kept. The output plays the kept parts back to back. */
export type Segment = { id: string; start: number; end: number };

export type Aspect = "original" | "9:16" | "1:1" | "4:5" | "16:9";

export type TextStyle = "outline" | "box" | "lime";
export type TextPos = "top" | "middle" | "bottom";

export type TextOverlay = { id: string; text: string; start: number; end: number; pos: TextPos; size: "s" | "m" | "l"; style: TextStyle };

export type Project = {
  segments: Segment[];
  aspect: Aspect;
  /** Where the frame sits inside the source when cropping: 0 = left/top edge, 1 = right/bottom edge. */
  framing: { x: number; y: number };
  /** 1 = as wide as the crop allows; up to 2 = punched in. */
  zoom: number;
  texts: TextOverlay[];
  captions: Line[];
  showCaptions: boolean;
  captionStyle: TextStyle;
  captionPos: TextPos;
  logo: null | "tl" | "tr" | "bl" | "br";
  /** 0–1.5 */
  originalVolume: number;
  music: null | { file: File; name: string; volume: number };
  quality: "720" | "1080";
};

/** What the AI suggests from a long video. */
export type ClipIdea = { start: number; end: number; title: string; hook: string; caption: string; why: string; score: number };

export const ASPECTS: { id: Aspect; label: string; hint: string }[] = [
  { id: "9:16", label: "9:16", hint: "Reels, TikTok, Shorts, Stories" },
  { id: "1:1", label: "1:1", hint: "Square feed post" },
  { id: "4:5", label: "4:5", hint: "Instagram & Facebook feed" },
  { id: "16:9", label: "16:9", hint: "YouTube, Facebook" },
  { id: "original", label: "Original", hint: "Keep the video's own shape" },
];

export const uid = () => Math.random().toString(36).slice(2, 10);

export const newProject = (duration: number, range?: { start: number; end: number }): Project => ({
  segments: [{ id: uid(), start: range?.start ?? 0, end: range?.end ?? duration }],
  aspect: range ? "9:16" : "original",
  framing: { x: 0.5, y: 0.5 },
  zoom: 1,
  texts: [],
  captions: [],
  showCaptions: true,
  captionStyle: "outline",
  captionPos: "bottom",
  logo: null,
  originalVolume: 1,
  music: null,
  quality: "1080",
});

/** 75.3 → "1:15", 3725 → "1:02:05". */
export function clockTime(s: number, tenths = false) {
  s = Math.max(0, s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = tenths ? sec.toFixed(1).padStart(4, "0") : String(Math.floor(sec)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Total length of the kept parts. */
export const outputLength = (p: Project) => p.segments.reduce((n, s) => n + Math.max(0, s.end - s.start), 0);

/**
 * Turns transcript phrases into punchy on-screen captions (a few words at a time), only for what's kept.
 * Word timings are spread evenly across each phrase, which reads naturally for speech.
 */
export function captionsFor(lines: Line[], segments: { start: number; end: number }[], maxWords = 4): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    if (!segments.some((s) => l.end > s.start && l.start < s.end)) continue;
    const words = l.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const chunks = Math.ceil(words.length / maxWords);
    const per = (l.end - l.start) / words.length;
    for (let i = 0; i < chunks; i++) {
      const w = words.slice(i * maxWords, (i + 1) * maxWords);
      const start = l.start + i * maxWords * per;
      out.push({ start, end: Math.min(l.end, start + w.length * per), text: w.join(" ") });
    }
  }
  return out;
}
