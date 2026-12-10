"use client";

import { useState } from "react";
import { Film, FolderOpen, ImageIcon, Link2, Loader2, Upload } from "lucide-react";
import { assetFromDrive, assetFromFile, assetFromLibrary, type Asset, type LibraryItem } from "@/lib/studio/assets";
import { driveIdFromLink, driveToken, pickFromDrive, type PickerConfig } from "@/lib/studio/picker";

function DriveIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 87.3 78" className={className} aria-hidden>
      <path d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5A9.06 9.06 0 000 53h27.5z" fill="#00ac47" />
      <path d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z" fill="#ea4335" />
      <path d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  );
}

/**
 * Where Studio videos and photos come from: this device, the Media page, or a Google Drive link.
 * `videosOnly` + `single` for the clip cutter (one long recording); the editor takes several, photos too.
 */
export function AddMedia({ onAdd, library, picker, videosOnly = false, single = false, compact = false }: {
  onAdd: (a: Asset[]) => void;
  library: LibraryItem[];
  picker: PickerConfig | null;
  videosOnly?: boolean;
  single?: boolean;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<{ label: string; p?: number } | null>(null);
  const [error, setError] = useState<string>();
  const [link, setLink] = useState("");
  const [showLibrary, setShowLibrary] = useState(!compact);
  const items = library.filter((m) => m.mimeType.startsWith("video/") || (!videosOnly && m.mimeType.startsWith("image/")));

  async function run(label: string, fn: (progress: (p: number) => void) => Promise<Asset[]>) {
    setBusy({ label });
    setError(undefined);
    try {
      const got = await fn((p) => setBusy({ label, p }));
      if (got.length) onAdd(got);
    } catch (e) {
      setError((e as Error).message || "Couldn't open that.");
    } finally {
      setBusy(null);
    }
  }

  async function fromFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, single ? 1 : 30);
    await run(`Opening ${list.length > 1 ? `${list.length} files` : list[0].name}…`, async () => {
      const out: Asset[] = [];
      for (const f of list) out.push(await assetFromFile(f));
      return out;
    });
  }

  async function fromDrive(fileId?: string) {
    if (!picker) return;
    const id = fileId ?? undefined;
    await run("Opening Google Drive…", async (progress) => {
      const picked = await pickFromDrive(picker, { fileId: id, multiple: !single && !id, videosOnly });
      if (!picked?.length) return [];
      const out: Asset[] = [];
      for (const [i, f] of picked.entries()) {
        setBusy({ label: `Downloading ${f.name} from Drive${picked.length > 1 ? ` (${i + 1} of ${picked.length})` : ""}…`, p: 0 });
        out.push(await assetFromDrive(f, () => driveToken(picker), (p) => setBusy({ label: `Downloading ${f.name} from Drive…`, p })));
        progress(1);
      }
      setLink("");
      return out;
    });
  }

  function openLink() {
    const id = driveIdFromLink(link);
    if (!id) { setError("That doesn't look like a Google Drive file link. It should look like drive.google.com/file/d/…"); return; }
    fromDrive(id);
  }

  return (
    <div className={compact ? "space-y-3" : "grid gap-4 md:grid-cols-3"}>
      <label className={`card card-hover flex cursor-pointer flex-col items-center justify-center gap-2 p-6 text-center ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <Upload className="h-7 w-7 text-accent" />
        <span className="font-extrabold">From this device</span>
        <span className="text-xs text-muted">{videosOnly ? "A service or sermon recording." : "Videos and photos. Pick several at once."}</span>
        <input type="file" accept={videosOnly ? "video/*" : "video/*,image/*"} multiple={!single} className="hidden" disabled={!!busy}
          onChange={(e) => { fromFiles(e.target.files); e.target.value = ""; }} />
      </label>

      <div className="card p-5">
        <h3 className="mb-1 flex items-center gap-2 font-extrabold"><DriveIcon className="h-4 w-4" /> From a Google Drive link</h3>
        {picker ? (
          <>
            <p className="mb-3 text-xs text-muted">Paste the link, then press Select in Google&apos;s window. Downloads straight from Google to this device.</p>
            <div className="flex gap-2">
              <input className="input text-sm" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://drive.google.com/file/d/…" onKeyDown={(e) => { if (e.key === "Enter") openLink(); }} />
              <button type="button" className="btn-lime shrink-0" onClick={openLink} disabled={!!busy || !link.trim()}><Link2 className="h-4 w-4" /> Open</button>
            </div>
            <button type="button" className="mt-2 text-xs font-semibold text-accent" onClick={() => fromDrive()} disabled={!!busy}>Or browse your Drive</button>
          </>
        ) : (
          <p className="text-xs text-muted">Not switched on yet: an admin needs to finish the one-time Google Drive picker setup.</p>
        )}
      </div>

      <div className="card p-5">
        <button type="button" className="mb-1 flex w-full items-center gap-2 text-left font-extrabold" onClick={() => setShowLibrary((v) => !v)}>
          <FolderOpen className="h-4 w-4" /> From Media {compact && <span className="ml-auto text-xs text-accent">{showLibrary ? "Hide" : "Show"}</span>}
        </button>
        {showLibrary && (
          <>
            <p className="mb-2 text-xs text-muted">Best for short videos and photos; big recordings open faster from your device or Drive.</p>
            {items.length ? (
              <ul className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
                {items.map((m) => (
                  <li key={m.id}>
                    <button type="button" disabled={!!busy} onClick={() => run(`Loading ${m.name}…`, async (p) => [await assetFromLibrary(m, p)])}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm hover:bg-surface-2">
                      {m.mimeType.startsWith("image/") ? <ImageIcon className="h-4 w-4 shrink-0 text-muted" /> : <Film className="h-4 w-4 shrink-0 text-muted" />}
                      <span className="truncate">{m.name}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted">{m.size > 1e6 ? `${(m.size / 1e6).toFixed(0)} MB` : `${Math.max(1, Math.round(m.size / 1e3))} KB`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">Nothing in Media yet.</p>}
          </>
        )}
      </div>

      {(busy || error) && (
        <div className={compact ? "" : "md:col-span-3"}>
          {busy && (
            <div className="rounded-2xl bg-surface-2 p-3 text-sm">
              <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {busy.label}{busy.p != null && ` ${Math.round(busy.p * 100)}%`}</span>
              {busy.p != null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface"><div className="h-full bg-accent" style={{ width: `${busy.p * 100}%` }} /></div>}
            </div>
          )}
          {error && <p className="text-sm text-accent">{error}</p>}
        </div>
      )}
    </div>
  );
}
