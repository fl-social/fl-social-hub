"use client";

import { useEffect, useState } from "react";
import { platformById } from "@/lib/platforms";
import { BestTimes, type HistoryPoint } from "../best-times";
import { ConfirmButton } from "../confirm-button";
import { Doodle } from "../doodles";
import { describeRepeat, type RepeatChoice } from "./repeat-rule";
import { toLocalInput, type PublishMode } from "./utils";

/** "GMT · Africa/Accra" for the browser's zone (empty until mounted, so server and client agree). */
function useZoneLabel() {
  const [zone, setZone] = useState({ id: "", label: "" });
  useEffect(() => {
    try {
      const id = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const short = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" }).formatToParts(new Date()).find((x) => x.type === "timeZoneName")?.value;
      setZone({ id, label: short && short !== id ? `${short} · ${id}` : id });
    } catch { /* leave blank */ }
  }, []);
  return zone;
}

export function ScheduleSection({
  mode, onMode, when, onWhen, repeat, onRepeat, repeatEnd, onRepeatEnd, selected, history, canApprove, pending, primaryLabel,
}: {
  mode: PublishMode;
  onMode: (m: PublishMode) => void;
  when: string;
  onWhen: (v: string) => void;
  repeat: RepeatChoice;
  onRepeat: (r: RepeatChoice) => void;
  repeatEnd: string;
  onRepeatEnd: (v: string) => void;
  selected: string[];
  history?: Record<string, HistoryPoint[]>;
  canApprove: boolean;
  pending: boolean;
  primaryLabel: string;
}) {
  const zone = useZoneLabel();
  const [min, setMin] = useState("");
  useEffect(() => setMin(toLocalInput(new Date())), []);
  const whenIso = when && !Number.isNaN(Date.parse(when)) ? new Date(when).toISOString() : undefined;
  const names = selected.map((p) => platformById(p)?.name ?? p);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "the chosen platforms";
  const buttonClass = `${mode === "draft" ? "btn-ghost" : "btn-primary"} mt-4 w-full`;
  const label = pending ? "Saving…" : primaryLabel;

  return (
    <div className="card p-4">
      <input type="hidden" name="timeZone" value={zone.id} />
      <span className="label">When</span>
      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Publishing">
        {([["draft", "Draft", "pencil"], ["now", "Publish now", "rocket"], ["schedule", "Schedule", "clock"]] as const).map(([v, l, d]) => (
          <button type="button" key={v} role="radio" aria-checked={mode === v} onClick={() => onMode(v)}
            className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-1 py-2.5 text-xs font-semibold transition hover:-translate-y-0.5 ${mode === v ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface"}`}>
            <Doodle name={d} size={26} tone={mode === v ? "lime" : "none"} /> {l}
          </button>
        ))}
      </div>

      {mode === "schedule" && (
        <div className="mt-3 space-y-2 animate-rise">
          <label className="label" htmlFor="when">Date &amp; time</label>
          <input id="when" type="datetime-local" className="input" value={when} onChange={(e) => onWhen(e.target.value)} min={min || undefined} />
          {zone.label && <p className="text-[11px] text-muted">Times in {zone.label}</p>}
          <BestTimes platforms={selected} history={history} value={when} onPick={onWhen} />

          <div className="border-t border-line pt-3">
            <label className="label" htmlFor="repeat">Repeat</label>
            <select id="repeat" name="repeat" className="input" value={repeat} onChange={(e) => onRepeat(e.target.value as RepeatChoice)}>
              <option value="none">Doesn&apos;t repeat</option>
              <option value="weekly">Every week</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Every month, same date</option>
            </select>
            {repeat !== "none" && (
              <div className="mt-2 space-y-2 animate-rise">
                <p className="text-xs text-muted">
                  {describeRepeat(repeat, whenIso, zone.id || "UTC", repeatEnd || undefined)}. Each repeat is added to the calendar two weeks ahead
                  {canApprove ? "." : " and sent for approval."}
                </p>
                <label className="label" htmlFor="repeatEnd">Stop repeating after (optional)</label>
                <input id="repeatEnd" name="repeatEnd" type="date" className="input" value={repeatEnd} min={when.slice(0, 10) || undefined} onChange={(e) => onRepeatEnd(e.target.value)} />
              </div>
            )}
          </div>
        </div>
      )}
      {mode === "now" && (
        <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-xs text-muted">
          {canApprove ? "It'll be approved and go straight to Ready to post." : "It goes to a publisher for approval, then out as soon as it's approved."}{" "}
          Automatic posting switches on once each channel is connected.
        </p>
      )}
      {mode === "draft" && <p className="mt-3 text-xs text-muted">Only saved. Nobody is asked to approve it yet.</p>}

      {mode === "now" && canApprove ? (
        <ConfirmButton className={buttonClass} disabled={pending} title="Publish now?" confirmLabel="Publish now"
          message={<>This posts publicly right away to {list}. You can&apos;t unsend it from Tables.</>}>
          {label}
        </ConfirmButton>
      ) : (
        <button disabled={pending} className={buttonClass}>{label}</button>
      )}
    </div>
  );
}
