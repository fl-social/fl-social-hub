import Link from "next/link";
import { ExternalLink, Eye, Heart, MessageCircle, Repeat2, Users, X } from "lucide-react";
import { PlatformIcon } from "@/components/ui";
import { RouteModal } from "@/components/modal";
import { platformById } from "@/lib/platforms";
import { dateClock } from "@/lib/clock";
import type { ChannelPost } from "@/lib/channel-sync";

/** A post the account published itself (not through Tables), with its numbers. */
export type NativePost = ChannelPost & { platform: string; account: string; accountUrl?: string; groupColor?: string; groupName?: string };

export function ItemPreview({ preview, closeHref, showGroups }: { preview: NativePost; closeHref: string; showGroups: boolean }) {
  return (
    <RouteModal closeHref={closeHref} label="Post preview" size="md">
      <div>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <PlatformIcon id={preview.platform} size={18} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold">{preview.account}</div>
            <div className="text-xs text-muted">
              {dateClock(preview.date)}
              {preview.type ? ` · ${preview.type}${preview.images?.length ? ` (${preview.images.length} photos)` : ""}` : ""}{showGroups && preview.groupName ? ` · ${preview.groupName}` : ""}
            </div>
          </div>
          <Link href={closeHref} scroll={false} aria-label="Close preview" className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface-2"><X className="h-4 w-4" /></Link>
        </div>
        {preview.embed ? (
          <iframe src={preview.embed} title="TikTok video" allow="encrypted-media; fullscreen" className="h-[60dvh] w-full bg-black" />
        ) : preview.video ? (
          <video src={preview.video} poster={preview.image} controls playsInline preload="metadata" className="max-h-[60dvh] w-full bg-black object-contain" />
        ) : (preview.images?.length ?? 0) > 1 ? (
          <div className="flex snap-x snap-mandatory gap-1 overflow-x-auto bg-surface-2" aria-label={`${preview.images!.length} photos`}>
            {preview.images!.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt={`Photo ${i + 1} of ${preview.images!.length}`} referrerPolicy="no-referrer" className="max-h-[60dvh] w-[85%] shrink-0 snap-center object-contain" />
            ))}
          </div>
        ) : preview.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.image} alt="" referrerPolicy="no-referrer" className="max-h-[60dvh] w-full bg-surface-2 object-contain" />
        ) : null}
        {preview.caption && <p className="whitespace-pre-wrap px-4 pt-3 text-sm">{preview.caption}{preview.caption.length >= 280 ? "…" : ""}</p>}
        <dl className="grid grid-cols-3 gap-2 p-4 text-center">
          {[
            { l: "Likes", v: preview.likes, i: Heart },
            { l: "Comments", v: preview.comments, i: MessageCircle },
            { l: "Shares", v: preview.shares, i: Repeat2 },
            ...(preview.views !== undefined ? [{ l: "Views", v: preview.views, i: Eye }] : []),
            ...(preview.reach !== undefined ? [{ l: "Reached", v: preview.reach, i: Users }] : []),
          ].map(({ l, v, i: Icon }) => (
            <div key={l} className="rounded-2xl bg-surface-2 p-2">
              <Icon className="mx-auto h-4 w-4 text-accent" />
              <dd className="font-display text-lg font-extrabold tabular-nums">{v.toLocaleString("en-GB")}</dd>
              <dt className="text-[11px] text-muted">{l}</dt>
            </div>
          ))}
        </dl>
        {preview.permalink && (
          <div className="px-4 pb-4">
            <a href={preview.permalink} target="_blank" rel="noreferrer" className="btn-primary w-full justify-center">
              View post on {platformById(preview.platform)?.name} <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        )}
      </div>
    </RouteModal>
  );
}
