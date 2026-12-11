"use client";

import type { Options } from "@/lib/platform-settings";
import { platformById } from "@/lib/platforms";
import type { MediaItem } from "@/lib/types";
import { PlatformIcon } from "../ui";

/**
 * Roughly where each app cuts the caption off behind "… more" in the feed, and how it crops the first
 * picture or video. Approximate: apps change these, and phones differ.
 */
function look(platform: string, o: Options, isVideo: boolean): { ratio: string; ratioLabel: string; cut: number; more: string; vertical?: boolean } {
  switch (platform) {
    case "instagram":
      if (o.format === "reel" || o.format === "story") return { ratio: "9 / 16", ratioLabel: "9:16", cut: 55, more: "… more", vertical: true };
      return { ratio: "4 / 5", ratioLabel: "4:5 (or 1:1)", cut: 125, more: "… more" };
    case "facebook":
      if (o.format === "reel" || o.format === "story") return { ratio: "9 / 16", ratioLabel: "9:16", cut: 80, more: "… See more", vertical: true };
      return { ratio: isVideo ? "16 / 9" : "4 / 5", ratioLabel: isVideo ? "16:9" : "4:5", cut: 480, more: "… See more" };
    case "youtube":
      if (o.format === "short") return { ratio: "9 / 16", ratioLabel: "9:16", cut: 0, more: "", vertical: true };
      return { ratio: "16 / 9", ratioLabel: "16:9 thumbnail", cut: 100, more: "… …more" };
    case "tiktok":
      return { ratio: "9 / 16", ratioLabel: "9:16", cut: 80, more: "… more", vertical: true };
    case "pinterest":
      return { ratio: "2 / 3", ratioLabel: "2:3", cut: 50, more: "…" };
    default:
      return { ratio: "16 / 9", ratioLabel: "as sent", cut: 0, more: "" };
  }
}

export function PlatformPreview({
  platform, options, caption, media, title, accountName,
}: {
  platform: string;
  options: Options;
  caption: string;
  media?: MediaItem;
  title: string;
  accountName: string;
}) {
  const info = platformById(platform);
  if (!info) return null;
  const isVideo = !!media?.mimeType.startsWith("video/");
  const l = look(platform, options, isVideo);
  const text = caption.trim();
  const cutText = l.cut && text.length > l.cut ? text.slice(0, l.cut).trimEnd() : text;
  const cut = cutText.length < text.length;
  const heading = platform === "youtube" ? String(options.title || title || "") : platform === "pinterest" ? String(options.pinTitle || "") : "";
  const src = media ? (media.storage === "drive" ? `/api/media/${media.id}/file?thumb=1` : `/api/media/${media.id}/file`) : undefined;

  return (
    <figure className="rounded-3xl border border-line bg-surface p-3" aria-label={`${info.name} preview`}>
      <figcaption className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted">
        <span>Preview · roughly how it looks</span>
        <span>{l.ratioLabel}</span>
      </figcaption>
      <div className={`mx-auto ${l.vertical ? "max-w-[220px]" : "max-w-sm"}`}>
        <div className="mb-2 flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2"><PlatformIcon id={platform} size={14} /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{accountName}</span>
            <span className="block text-[11px] text-muted">{info.name}</span>
          </span>
        </div>
        <div className="relative overflow-hidden rounded-2xl bg-surface-2" style={{ aspectRatio: l.ratio }}>
          {src && media && (media.mimeType.startsWith("image/") || (isVideo && media.storage === "drive")) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="" className="h-full w-full object-cover" />
          ) : src && isVideo ? (
            <video src={src} muted preload="metadata" className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full place-items-center p-4 text-center text-xs text-muted">{media ? media.name : "No media yet"}</div>
          )}
          {isVideo && <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 text-[10px] text-white">▶</span>}
        </div>
        {heading && <p className="mt-2 text-sm font-semibold">{heading}</p>}
        {l.cut > 0 || platform === "telegram" ? (
          <p className="mt-2 whitespace-pre-line break-words text-sm">
            {text ? cutText : <span className="text-muted">Your caption shows here.</span>}
            {cut && <span className="text-muted">{l.more}</span>}
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted">{platform === "youtube" ? "Shorts show the title, not a caption." : ""}</p>
        )}
        {cut && <p className="mt-1 text-[11px] text-muted">People see the first {l.cut} characters before tapping &ldquo;more&rdquo;. Put the key line first.</p>}
      </div>
    </figure>
  );
}
