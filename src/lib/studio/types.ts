/**
 * Shared shapes for the Studio (AI clip cutter + video editor).
 * Clip in/out points are seconds in their own source file; text, captions and the playhead are
 * seconds in the finished video ("output time").
 */

/** A piece of the transcript: a short phrase and when it's said. */
export type Line = { start: number; end: number; text: string };

export type Aspect = "original" | "9:16" | "1:1" | "4:5" | "16:9";
export type TextStyle = "outline" | "box" | "lime";
export type TextPos = "top" | "middle" | "bottom";

/** One piece on the main track: part of a video, or a photo shown for a while. */
export type Clip = {
  id: string;
  assetId: string;
  /** Source seconds. For photos: 0 and the photo's duration on screen. */
  in: number;
  out: number;
  /** Where the frame sits inside the source when cropping: 0 = left/top edge, 1 = right/bottom edge. */
  framing: { x: number; y: number };
  /** 1 = as wide as the crop allows; up to 2 = punched in. */
  zoom: number;
  /** 0–1.5 */
  volume: number;
};

export type TextOverlay = { id: string; text: string; start: number; end: number; pos: TextPos; size: "s" | "m" | "l"; style: TextStyle };

export type Project = {
  clips: Clip[];
  aspect: Aspect;
  /** How one clip turns into the next. */
  transition: "cut" | "fade";
  texts: TextOverlay[];
  captions: Line[];
  showCaptions: boolean;
  captionStyle: TextStyle;
  captionPos: TextPos;
  logo: null | "tl" | "tr" | "bl" | "br";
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
  { id: "original", label: "Original", hint: "The first video's own shape" },
];

export const PHOTO_SECONDS = 3;

export const uid = () => Math.random().toString(36).slice(2, 10);

export const emptyProject = (): Project => ({
  clips: [],
  aspect: "9:16",
  transition: "cut",
  texts: [],
  captions: [],
  showCaptions: true,
  captionStyle: "outline",
  captionPos: "bottom",
  logo: null,
  music: null,
  quality: "1080",
});

export const newClip = (assetId: string, inPt: number, outPt: number): Clip => ({
  id: uid(), assetId, in: inPt, out: outPt, framing: { x: 0.5, y: 0.5 }, zoom: 1, volume: 1,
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

export const clipLength = (c: Clip) => Math.max(0, c.out - c.in);
export const projectLength = (p: Project) => p.clips.reduce((n, c) => n + clipLength(c), 0);

/** Where each clip starts in the finished video. */
export function clipStarts(p: Project) {
  let t = 0;
  return p.clips.map((c) => { const s = t; t += clipLength(c); return s; });
}

/** The clip playing at output time `t`, and the matching moment in its source. */
export function clipAt(p: Project, t: number) {
  let start = 0;
  for (let i = 0; i < p.clips.length; i++) {
    const c = p.clips[i], len = clipLength(c);
    if (t < start + len || i === p.clips.length - 1) return { clip: c, index: i, start, source: Math.min(c.out, c.in + Math.max(0, t - start)) };
    start += len;
  }
  return null;
}

/**
 * Turns transcript phrases (source time) into punchy on-screen captions (output time), a few words at a
 * time, for the part [inPt, outPt] of a source that starts at `at` in the finished video.
 */
export function captionsFor(lines: Line[], inPt: number, outPt: number, at: number, maxWords = 4): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    if (l.end <= inPt || l.start >= outPt) continue;
    const words = l.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const per = (l.end - l.start) / words.length;
    for (let i = 0; i < words.length; i += maxWords) {
      const w = words.slice(i, i + maxWords);
      const s = l.start + i * per, e = Math.min(l.end, s + w.length * per);
      if (e <= inPt || s >= outPt) continue;
      out.push({ start: at + Math.max(s, inPt) - inPt, end: at + Math.min(e, outPt) - inPt, text: w.join(" ") });
    }
  }
  return out;
}
