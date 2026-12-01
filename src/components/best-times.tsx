"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TYPICAL_BEST_TIMES } from "@/lib/platform-settings";
import { platformById } from "@/lib/platforms";
import { PlatformIcon } from "./ui";
import { Doodle } from "./doodles";

/** A past post's time and how well it did (likes + comments + shares). */
export type HistoryPoint = { at: string; score: number };

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MIN_POSTS = 8; // fewer than this and the platform's typical pattern is used instead

const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const hourLabel = (h: number) => `${pad(h)}:00`;

function nextAt(day: number, hour: number) {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(hour);
  d.setDate(d.getDate() + ((day - d.getDay() + 7) % 7));
  if (d <= new Date()) d.setDate(d.getDate() + 7);
  return d;
}

/** Engagement strength per hour (0–23) and per weekday, from real posts or the platform's typical pattern. */
function profile(platform: string, history: HistoryPoint[] | undefined) {
  const hours = Array(24).fill(0) as number[];
  const days = Array(7).fill(0) as number[];
  const real = (history?.length ?? 0) >= MIN_POSTS;
  if (real) {
    const hSum = Array(24).fill(0), hN = Array(24).fill(0), dSum = Array(7).fill(0), dN = Array(7).fill(0);
    for (const p of history!) {
      const t = new Date(p.at);
      hSum[t.getHours()] += p.score; hN[t.getHours()]++;
      dSum[t.getDay()] += p.score; dN[t.getDay()]++;
    }
    // Average per hour, softened with the neighbouring hours so a single post doesn't dominate.
    const avg = hSum.map((s, h) => (hN[h] ? s / hN[h] : 0));
    for (let h = 0; h < 24; h++) hours[h] = avg[h] * 0.6 + (avg[(h + 23) % 24] + avg[(h + 1) % 24]) * 0.2;
    for (let d = 0; d < 7; d++) days[d] = dN[d] ? dSum[d] / dN[d] : 0;
  } else {
    for (const t of TYPICAL_BEST_TIMES[platform] ?? []) {
      for (let h = 0; h < 24; h++) hours[h] += Math.exp(-((h - t.hour) ** 2) / 4);
      days[t.day] += 1;
    }
    for (let h = 0; h < 24; h++) hours[h] += 0.08; // a little activity all day
  }
  const max = Math.max(...hours, 1e-9);
  const norm = hours.map((v) => v / max);
  const topHours = [...norm.keys()].sort((a, b) => norm[b] - norm[a]).slice(0, 3);
  const topDays = [...days.keys()].filter((d) => days[d] > 0).sort((a, b) => days[b] - days[a]);
  const bestDays = topDays.length ? topDays.slice(0, 3) : [0, 3, 5];
  // Best slots: best days × best hours, as the next date each happens.
  const slots = bestDays.slice(0, 3).map((d, i) => ({ day: d, hour: topHours[i % topHours.length] }))
    .map((s) => ({ ...s, at: nextAt(s.day, s.hour) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  return { real, count: history?.length ?? 0, norm, topHours, bestDays, slots };
}

/** "Best times to post": collapsed by default; per platform, hour bars and one-click best slots. */
export function BestTimes({ platforms, history, value, onPick }: {
  platforms: string[];
  history?: Record<string, HistoryPoint[]>;
  value: string;
  onPick: (localInput: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const profiles = useMemo(() => platforms.map((p) => ({ p, ...profile(p, history?.[p]) })), [platforms, history]);
  if (!profiles.length) return null;
  const first = profiles.flatMap((x) => x.slots.map((s) => ({ ...s, p: x.p }))).sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  const chosenHour = value ? Number(value.slice(11, 13)) : undefined;

  const pickHour = (hour: number) => {
    // Keep the chosen date when there is one; otherwise use the next time that hour comes round.
    const base = value ? new Date(value) : new Date();
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, 0);
    if (d <= new Date()) d.setDate(d.getDate() + 1);
    onPick(toLocalInput(d));
  };

  return (
    <div className="mt-2 rounded-2xl border border-line bg-surface">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-xs transition hover:bg-surface-2">
        <Doodle name="chart" size={18} tone="none" />
        <span className="flex-1">
          <span className="block font-semibold">Best times to post</span>
          {!open && first && (
            <span className="text-muted">
              Next good slot: {first.at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, {hourLabel(first.hour)} on {platformById(first.p)?.name}
            </span>
          )}
        </span>
        <ChevronDown className={`h-4 w-4 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-line p-3 animate-rise">
          {profiles.map(({ p, real, count, norm, topHours, bestDays, slots }) => (
            <section key={p}>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold"><PlatformIcon id={p} size={14} /> {platformById(p)?.name}</span>
                <span className="text-[11px] text-muted">{real ? `From your last ${count} posts` : "Typical for this platform"}</span>
              </div>

              {/* 24 hourly bars: taller = more engagement at that hour. Click one to use that hour. */}
              <div className="flex h-16 items-end gap-[2px]" role="group" aria-label={`${platformById(p)?.name} engagement by hour`}>
                {norm.map((v, h) => {
                  const top = topHours.includes(h);
                  const chosen = chosenHour === h;
                  return (
                    <button key={h} type="button" onClick={() => pickHour(h)}
                      title={`${hourLabel(h)}${top ? " · one of the best hours" : ""}`} aria-label={`Use ${hourLabel(h)}`}
                      className="group relative h-full min-w-0 flex-1">
                      <span className={`absolute inset-x-0 bottom-0 rounded-t-[3px] transition group-hover:brightness-110 ${chosen ? "bg-lime ring-1 ring-lime-ink/30" : top ? "bg-accent" : "bg-accent/25"}`}
                        style={{ height: `${Math.max(6, v * 100)}%` }} />
                    </button>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-muted"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted">Best days: {bestDays.map((d) => DAY_NAMES[d]).join(", ")} · Try:</span>
                {slots.map((s) => {
                  const v = toLocalInput(s.at);
                  return (
                    <button type="button" key={v} onClick={() => onPick(v)}
                      className={`pill border py-1 text-[11px] transition hover:-translate-y-0.5 ${value === v ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}>
                      {s.at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · {hourLabel(s.hour)}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          <p className="text-[11px] text-muted">Times are in your local time. Click a bar to use that hour on the chosen date.</p>
        </div>
      )}
    </div>
  );
}
