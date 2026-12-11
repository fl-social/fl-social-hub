"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { MediaItem } from "@/lib/types";
import { MediaThumb } from "../media-thumb";
import { Uploader } from "../uploader";
import { toggle } from "./utils";

export function MediaSection({
  library, chosen, mediaIds, canUpload, onChange, onUploaded,
}: {
  library: MediaItem[];
  chosen: MediaItem[];
  mediaIds: string[];
  canUpload: boolean;
  onChange: (ids: string[]) => void;
  onUploaded: (m: MediaItem) => void;
}) {
  const [showLibrary, setShowLibrary] = useState(false);
  return (
    <section className="card p-4">
      <span className="label">Media</span>
      {chosen.length > 0 && (
        <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {chosen.map((m) => (
            <li key={m.id} className="relative">
              <MediaThumb item={m} />
              <button type="button" aria-label={`Remove ${m.name}`} onClick={() => onChange(mediaIds.filter((x) => x !== m.id))}
                className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn-ghost" onClick={() => setShowLibrary((s) => !s)}>
        {showLibrary ? "Hide library" : `Choose from library (${library.length})`}
      </button>
      {showLibrary && (
        <ul className="mt-3 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto rounded-2xl border border-line p-2 sm:grid-cols-5">
          {library.map((m) => (
            <li key={m.id}>
              <button type="button" aria-pressed={mediaIds.includes(m.id)} aria-label={m.name} onClick={() => onChange(toggle(mediaIds, m.id))}
                className={`block w-full rounded-lg ring-2 ${mediaIds.includes(m.id) ? "ring-accent" : "ring-transparent"}`}>
                <MediaThumb item={m} />
              </button>
            </li>
          ))}
          {library.length === 0 && <li className="col-span-full p-4 text-center text-sm text-muted">Library is empty.</li>}
        </ul>
      )}
      {canUpload && (
        <div className="mt-3">
          <Uploader compact onUploaded={onUploaded} />
        </div>
      )}
    </section>
  );
}
