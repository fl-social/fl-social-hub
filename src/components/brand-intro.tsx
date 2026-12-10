"use client";

import { useEffect, useRef } from "react";
import { BRAND, TABLET } from "./brand";

/**
 * The sign-in logo animation, played once:
 * 1. See it: a sun rises inside a dark tablet.
 * 2. Write it: the sun bounces out as a ball and becomes the lime tablet in front, while
 *    purple rises to fill the tablet behind; both get their writing and the tick.
 * 3. Make it plain: the tablets shrink to the left and "tables" writes in with its highlighter.
 * With reduced motion it shows the last frame straight away.
 */

const END = 7000;
const cl = (x: number) => Math.max(0, Math.min(1, x));
const p = (t: number, a: number, b: number) => cl((t - a) / (b - a));
const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const back = (x: number) => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2);

/** A box with round top corners (rt) and round bottom corners (rb): a ball at one end, a tablet at the other. */
function shape(cx: number, by: number, w: number, h: number, rt: number, rb: number) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = by - h;
  rt = Math.min(rt, w / 2, h);
  rb = Math.max(0, Math.min(rb, w / 2, h - rt));
  return `M${x0} ${y0 + rt}A${rt} ${rt} 0 0 1 ${x0 + rt} ${y0}L${x1 - rt} ${y0}A${rt} ${rt} 0 0 1 ${x1} ${y0 + rt}L${x1} ${by - rb}A${rb} ${rb} 0 0 1 ${x1 - rb} ${by}L${x0 + rb} ${by}A${rb} ${rb} 0 0 1 ${x0} ${by - rb}Z`;
}

export function TablesIntro({ className }: { className?: string }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const $ = (k: string) => svg.querySelector(`[data-k="${k}"]`) as SVGElement;
    const set = (el: Element, a: string, v: string | number) => el.setAttribute(a, String(v));
    const la = [...svg.querySelectorAll<SVGRectElement>("[data-la]")];
    const lb = [...svg.querySelectorAll<SVGRectElement>("[data-lb]")];
    const word = $("word") as SVGTextElement;
    // Measured once the display font has had time to load, so the highlighter fits the word.
    let textW = 0;
    const measure = () => { try { textW = word.getComputedTextLength() || 170; } catch { textW = 170; } };

    const draw = (t: number) => {
      const sA = 0.6 + 0.4 * back(p(t, 0, 600));
      const rise = io(p(t, 500, 1300));
      set($("tabA"), "opacity", p(t, 0, 300));
      set($("tabA"), "transform", `translate(${305 + 35 * (1 - sA)} ${100 + 50 * (1 - sA)}) scale(${sA})`);
      set($("sun"), "cy", 140 - 54 * rise);
      set($("sun"), "opacity", t < 2100 ? 1 : 0);
      set($("rays"), "opacity", p(t, 1100, 1500) * (1 - p(t, 1900, 2100)));
      set($("ground"), "y", 112 - 26 * rise - 86 * io(p(t, 2300, 3500)));

      let cx = 340, by = 208, w = 44, h = 44, rt = 22, rb = 22, rot = 0;
      if (t < 2700) { const u = p(t, 2100, 2700); cx = 340 + 45 * u; by = 186 - 12 * u - 400 * u * (1 - u) + 22; }
      else if (t < 2800) { const q = Math.sin(Math.PI * p(t, 2700, 2800)); cx = 385; by = 196; w = 44 * (1 + 0.25 * q); h = 44 * (1 - 0.25 * q); rt = rb = Math.min(w, h) / 2; }
      else if (t < 3100) { const u = p(t, 2800, 3100); cx = 385; by = 196 - 128 * u * (1 - u); }
      else if (t < 3180) { const q = Math.sin(Math.PI * p(t, 3100, 3180)); cx = 385; by = 196; w = 44 * (1 + 0.15 * q); h = 44 * (1 - 0.15 * q); rt = rb = Math.min(w, h) / 2; }
      else { const m = back(p(t, 3180, 3800)); cx = 385; by = 196; w = 44 + 26 * m; h = 44 + 56 * m; rt = w / 2; rb = 22 * (1 - m); rot = 10 * m; }
      set($("ball"), "opacity", t >= 2100 ? 1 : 0);
      set($("ball"), "d", shape(cx, by, w, h, rt, rb));
      set($("ball"), "transform", `rotate(${rot} ${cx} ${by - h / 2})`);

      la.forEach((r, i) => set(r, "width", Number(r.dataset.la) * io(p(t, 3600 + i * 180, 4000 + i * 180))));
      lb.forEach((r, i) => set(r, "width", Number(r.dataset.lb) * io(p(t, 3900 + i * 180, 4300 + i * 180))));
      set($("tick"), "stroke-dashoffset", 50 * (1 - io(p(t, 4300, 4700))));

      if (!textW && t >= 5300) measure();
      const move = io(p(t, 5000, 5700)), s = 1 - 0.4 * move, L = 305 + (214 - 305) * move;
      set($("pair"), "transform", `translate(${L - s * 305} ${150 - s * 150}) scale(${s})`);
      set($("reveal"), "width", (textW + 12) * io(p(t, 5400, 6300)));
      set($("hl"), "width", (textW + 6) * io(p(t, 6300, 6900)));
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(END);
      document.fonts?.ready.then(() => { measure(); draw(END); });
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = now - start;
      draw(Math.min(t, END));
      if (t < END) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <svg ref={ref} viewBox="196 52 300 158" className={className} role="img" aria-label="Tables">
      <defs>
        <clipPath id="ti-arch"><path d={TABLET} /></clipPath>
        <clipPath id="ti-text"><rect data-k="reveal" x="300" y="90" width="0" height="120" /></clipPath>
      </defs>
      <rect data-k="hl" className="tables-hl" x="305" y="150" width="0" height="26" rx="6" transform="rotate(-3 390 163)" />
      <g clipPath="url(#ti-text)">
        <text data-k="word" x="309" y="170" fontSize="54" fontWeight="800" style={{ fontFamily: "var(--font-display)", fill: "var(--ink)", letterSpacing: "-0.02em" }}>tables</text>
      </g>
      <g data-k="pair">
        <g data-k="tabA" opacity="0">
          <path d={TABLET} fill={BRAND.deep} />
          <g clipPath="url(#ti-arch)">
            <circle data-k="sun" cx="35" cy="140" r="22" fill={BRAND.lime} />
            <g data-k="rays" stroke={BRAND.lime} strokeWidth="5" strokeLinecap="round" opacity="0">
              <line x1="35" y1="54" x2="35" y2="45" /><line x1="15" y1="64" x2="9" y2="58" /><line x1="55" y1="64" x2="61" y2="58" />
            </g>
            <rect data-k="ground" x="0" y="112" width="70" height="130" fill={BRAND.purple} />
          </g>
          <rect data-la="42" x="14" y="44" width="0" height="6" rx="3" fill={BRAND.deep} />
          <rect data-la="30" x="14" y="60" width="0" height="6" rx="3" fill={BRAND.deep} />
          <rect data-la="38" x="14" y="76" width="0" height="6" rx="3" fill={BRAND.deep} />
        </g>
        <path data-k="ball" d="" fill={BRAND.lime} opacity="0" />
        <g transform="translate(350 96) rotate(10 35 50)">
          <rect data-lb="42" x="14" y="44" width="0" height="6" rx="3" fill={BRAND.ink} />
          <rect data-lb="26" x="14" y="60" width="0" height="6" rx="3" fill={BRAND.ink} />
          <path data-k="tick" d="M16 80 L27 89 L50 68" fill="none" stroke={BRAND.ink} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="50" strokeDashoffset="50" />
        </g>
      </g>
    </svg>
  );
}
