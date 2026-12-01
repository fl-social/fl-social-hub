"use client";

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { Doodle } from "@/components/doodles";

/** Shown instead of a blank error screen when a page can't load. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto max-w-lg py-16 text-center animate-rise">
      <Doodle name="sprout" size={64} className="mx-auto mb-4 animate-float" />
      <h1 className="text-3xl font-extrabold">This page couldn&apos;t load</h1>
      <p className="mt-3 text-muted">
        Something went wrong getting its data. Usually trying again fixes it. If it keeps happening all over the app,
        FL Social Hub may have reached its free daily database allowance; it resets every morning at about 08:00 Ghana time.
      </p>
      <button onClick={reset} className="btn-primary mt-6"><RefreshCw className="h-4 w-4" /> Try again</button>
      {error.digest && <p className="mt-4 text-xs text-muted">Reference: {error.digest}</p>}
    </div>
  );
}
