import type { MediaItem } from "@/lib/types";

/** Square preview for a media item. Drive videos use Drive's thumbnail; local files use the file itself. */
export function MediaThumb({ item, className = "" }: { item: MediaItem; className?: string }) {
  const isVideo = item.mimeType.startsWith("video/");
  const isImage = item.mimeType.startsWith("image/");
  const src = item.storage === "drive" ? `/api/media/${item.id}/file?thumb=1` : `/api/media/${item.id}/file`;
  return (
    <div className={`relative aspect-square overflow-hidden rounded-lg bg-surface-2 ${className}`}>
      {isImage || (isVideo && item.storage === "drive") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
      ) : isVideo ? (
        <video src={src} muted preload="metadata" className="h-full w-full object-cover" />
      ) : (
        <div className="grid h-full place-items-center text-xs text-muted">{item.mimeType}</div>
      )}
      {isVideo && (
        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 text-[10px] text-white">
          ▶ {item.durationMs ? `${Math.floor(item.durationMs / 60000)}:${String(Math.round((item.durationMs % 60000) / 1000)).padStart(2, "0")}` : "video"}
        </span>
      )}
    </div>
  );
}
