import { ZazaAvatar } from "@/components/zaza-avatar";

/** Shown instantly while the next page loads, so a click always feels answered. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-8 flex items-center gap-3">
        <div className="h-10 w-56 rounded-2xl bg-surface-2" />
        <div className="h-8 w-8 rounded-full bg-lavender" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-3xl bg-surface-2" />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="h-72 rounded-3xl bg-surface-2" />
        <div className="h-72 rounded-3xl bg-surface-2" />
      </div>
      <div className="pointer-events-none fixed bottom-6 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-semibold text-muted shadow-soft md:flex">
        <ZazaAvatar size={24} /> Loading…
      </div>
    </div>
  );
}
