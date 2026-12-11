import { Repeat } from "lucide-react";
import { shortRepeatLabel, type RepeatFreq } from "./composer/repeat-rule";

/**
 * "Repeats weekly" pill for a post that starts a repeating series, or one created by it.
 * Server pages can look the series up with seriesForPost(post.id) / getSeries(post.recurringSeriesId)
 * from src/lib/recurring.ts.
 */
export function RepeatBadge({ freq, copy, className = "" }: { freq: RepeatFreq; /** True for a post made by the series. */ copy?: boolean; className?: string }) {
  return (
    <span className={`pill bg-lavender py-0.5 text-xs font-semibold text-lavender-ink ${className}`} title={copy ? "Created automatically by a repeating post" : "This post repeats; manage it under Templates"}>
      <Repeat className="h-3.5 w-3.5" aria-hidden /> {copy ? `Part of a series · ${shortRepeatLabel(freq).toLowerCase()}` : shortRepeatLabel(freq)}
    </span>
  );
}
