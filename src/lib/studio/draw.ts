/**
 * Browser-only drawing for the Studio. The live preview and the exported video both go through
 * these functions, so what you see while editing is what you get in the file.
 */
import type { Aspect, Clip, Project, TextPos, TextStyle } from "./types";

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Output frame size for a project, given the source's display size. */
export function outputSize(aspect: Aspect, quality: Project["quality"], srcW: number, srcH: number) {
  const long = quality === "1080" ? 1920 : 1280;
  const short = quality === "1080" ? 1080 : 720;
  switch (aspect) {
    case "9:16": return { width: short, height: long };
    case "16:9": return { width: long, height: short };
    case "1:1": return { width: short, height: short };
    case "4:5": return { width: short, height: even(short * 1.25) };
    default: {
      const scale = Math.min(1, long / Math.max(srcW, srcH));
      return { width: even(srcW * scale), height: even(srcH * scale) };
    }
  }
}

/** Which part of the source frame (display pixels) ends up in the output. */
export function cropRect(p: Pick<Clip, "framing" | "zoom">, srcW: number, srcH: number, outW: number, outH: number) {
  const a = outW / outH;
  let cw = Math.min(srcW, srcH * a) / p.zoom;
  let ch = cw / a;
  if (ch > srcH) { ch = srcH; cw = ch * a; }
  return { left: (srcW - cw) * p.framing.x, top: (srcH - ch) * p.framing.y, width: cw, height: ch };
}

let fontFamily = "";
/** The app's display font, so captions match the brand. */
export function displayFont() {
  if (!fontFamily && typeof document !== "undefined") {
    const v = getComputedStyle(document.body).getPropertyValue("--font-display").trim();
    fontFamily = v ? `${v}, system-ui, sans-serif` : "system-ui, sans-serif";
  }
  return fontFamily || "system-ui, sans-serif";
}

let logo: HTMLImageElement | null = null;
export function loadLogo(): Promise<HTMLImageElement> {
  if (logo?.complete) return Promise.resolve(logo);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { logo = img; resolve(img); };
    img.onerror = () => reject(new Error("Couldn't load the logo"));
    img.src = "/logo-mark-bold.png";
  });
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function wrap(ctx: Ctx, text: string, maxWidth: number, maxLines: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
  }
  return lines.slice(0, maxLines);
}

/** Draws a block of text in one of the Studio's styles. */
export function drawText(ctx: Ctx, text: string, W: number, H: number, o: { pos: TextPos; px: number; style: TextStyle; maxLines?: number }) {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = `800 ${o.px}px ${displayFont()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = wrap(ctx, text, W * 0.84, o.maxLines ?? 4);
  const lh = o.px * 1.22;
  const block = lh * lines.length;
  const centreY = o.pos === "top" ? H * 0.14 + block / 2 : o.pos === "middle" ? H / 2 : H * 0.8 - block / 2;
  lines.forEach((line, i) => {
    const y = centreY - block / 2 + lh * (i + 0.5);
    const w = ctx.measureText(line).width;
    if (o.style === "outline") {
      ctx.lineJoin = "round";
      ctx.lineWidth = o.px * 0.2;
      ctx.strokeStyle = "rgba(0,0,0,0.9)";
      ctx.strokeText(line, W / 2, y);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, W / 2, y);
    } else {
      const padX = o.px * 0.4, padY = o.px * 0.14;
      ctx.fillStyle = o.style === "lime" ? "#ddf24c" : "rgba(17,17,18,0.78)";
      roundRect(ctx, W / 2 - w / 2 - padX, y - lh / 2 + padY / 2, w + padX * 2, lh - padY, o.px * 0.28);
      ctx.fillStyle = o.style === "lime" ? "#1b1a1f" : "#ffffff";
      ctx.fillText(line, W / 2, y);
    }
  });
  ctx.restore();
}

const SIZES = { s: 0.045, m: 0.065, l: 0.09 } as const;

/** Text, captions and logo for output time `t`, on top of a frame already drawn. */
export function drawOverlays(ctx: Ctx, p: Project, t: number, W: number, H: number) {
  const unit = Math.min(W, H);
  for (const o of p.texts) {
    if (t >= o.start && t < o.end) drawText(ctx, o.text, W, H, { pos: o.pos, px: Math.round(unit * SIZES[o.size]), style: o.style });
  }
  if (p.showCaptions) {
    const c = p.captions.find((c) => t >= c.start && t < c.end);
    if (c) drawText(ctx, c.text, W, H, { pos: p.captionPos, px: Math.round(unit * 0.072), style: p.captionStyle, maxLines: 2 });
  }
  if (p.logo && logo?.complete) {
    const s = Math.round(unit * 0.11), m = Math.round(unit * 0.04);
    const x = p.logo.endsWith("l") ? m : W - m - s;
    const y = p.logo.startsWith("t") ? m : H - m - s;
    ctx.save();
    ctx.fillStyle = "#ddf24c";
    roundRect(ctx, x, y, s, s, s * 0.26);
    ctx.drawImage(logo, x + s * 0.1, y + s * 0.1, s * 0.8, s * 0.8);
    ctx.restore();
  }
}

const FADE = 0.3;
/** How dark the picture should be at output time `t` for "fade" transitions (0 = normal). */
export function fadeAmount(p: Project, starts: number[], t: number, total: number) {
  if (p.transition !== "fade" || p.clips.length < 2) return 0;
  let d = Infinity;
  for (let i = 1; i < starts.length; i++) d = Math.min(d, Math.abs(t - starts[i]));
  d = Math.min(d, total - t); // fade out at the very end too
  return d < FADE ? 1 - d / FADE : 0;
}

/** One finished frame: the clip's cropped picture, a fade if any, then overlays. */
export function drawFrame(ctx: Ctx, src: CanvasImageSource | null, srcW: number, srcH: number, clip: Clip | null, p: Project, t: number, W: number, H: number, fade = 0) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  if (src && clip && srcW && srcH) {
    const r = cropRect(clip, srcW, srcH, W, H);
    ctx.drawImage(src, r.left, r.top, r.width, r.height, 0, 0, W, H);
  }
  if (fade > 0) { ctx.fillStyle = `rgba(0,0,0,${fade})`; ctx.fillRect(0, 0, W, H); }
  drawOverlays(ctx, p, t, W, H);
}
