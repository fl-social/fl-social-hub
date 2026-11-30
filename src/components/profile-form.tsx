"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Trash2 } from "lucide-react";
import { saveProfileAction } from "@/app/me-actions";
import { Doodle } from "./doodles";

/** Centre-crop and shrink a picture to a small square JPEG so it stores cheaply. */
async function toSquareJpeg(file: File, size = 256): Promise<string> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  bmp.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function ProfileForm({
  initial,
  googleImage,
  email,
  teams,
}: {
  initial: { firstName?: string; lastName?: string; nickname?: string; team?: string; photo?: string };
  googleImage?: string;
  email: string;
  teams: string[];
}) {
  const [f, setF] = useState({
    firstName: initial.firstName ?? "",
    lastName: initial.lastName ?? "",
    nickname: initial.nickname ?? "",
    team: initial.team ?? "",
  });
  const [photo, setPhoto] = useState<string | undefined>(initial.photo);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const shown = photo ?? googleImage;
  const initials = ([f.nickname || f.firstName, f.nickname ? "" : f.lastName].filter(Boolean).join(" ") || email)
    .split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("");

  const pick = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMsg({ ok: false, text: "Please choose an image file." });
    try {
      setPhoto(await toSquareJpeg(file));
      setPhotoChanged(true);
      setMsg(null);
    } catch {
      setMsg({ ok: false, text: "Couldn't read that picture. Try a JPG or PNG." });
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveProfileAction({ ...f, photo: photoChanged ? photo ?? "" : undefined });
      setMsg(r.ok ? { ok: true, text: "Profile saved." } : { ok: false, text: r.error ?? "Couldn't save." });
      if (r.ok) { setPhotoChanged(false); router.refresh(); }
    });
  };

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <form onSubmit={save} className="card relative mb-8 grid gap-5 p-5 sm:grid-cols-[auto_1fr] sm:p-6">
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="group relative h-28 w-28 overflow-hidden rounded-full bg-lavender text-lavender-ink ring-4 ring-surface transition hover:-rotate-3 hover:scale-105"
          aria-label="Change profile picture"
        >
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center font-display text-3xl font-extrabold">{initials}</span>
          )}
          <span className="absolute inset-0 grid place-items-center bg-black/40 text-white opacity-0 transition group-hover:opacity-100">
            <Camera className="h-6 w-6" />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        <div className="flex gap-1">
          <button type="button" onClick={() => fileRef.current?.click()} className="pill py-1 text-xs text-accent hover:bg-accent-soft">
            <Camera className="h-3.5 w-3.5" /> {photo ? "Change" : "Upload"}
          </button>
          {photo && (
            <button type="button" onClick={() => { setPhoto(undefined); setPhotoChanged(true); }} className="pill py-1 text-xs text-muted hover:text-danger">
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </button>
          )}
        </div>
        {!photo && googleImage && <span className="text-[11px] text-muted">Using your Google picture</span>}
      </div>

      <div className="grid content-start gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-2 sm:col-span-2">
          <Doodle name="wave" size={26} tone="lime" />
          <h2 className="text-xl font-extrabold">Your profile</h2>
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-semibold">First name</span>
          <input required value={f.firstName} onChange={set("firstName")} maxLength={60} className="input" autoComplete="given-name" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-semibold">Last name</span>
          <input value={f.lastName} onChange={set("lastName")} maxLength={60} className="input" autoComplete="family-name" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-semibold">Nickname <span className="font-normal text-muted">(optional)</span></span>
          <input value={f.nickname} onChange={set("nickname")} maxLength={40} className="input" placeholder="What the team calls you" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-semibold">Team</span>
          <input value={f.team} onChange={set("team")} maxLength={60} className="input" list="team-options" placeholder="e.g. Video, Design, Writing" />
          <datalist id="team-options">{teams.map((t) => <option key={t} value={t} />)}</datalist>
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
          {msg && <span className={`text-sm ${msg.ok ? "text-ok" : "text-danger"}`} role="status">{msg.text}</span>}
        </div>
      </div>
    </form>
  );
}
