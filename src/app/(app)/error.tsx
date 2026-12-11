"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Doodle } from "@/components/doodles";

/** Shown instead of a blank error screen when a page can't load. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto max-w-lg py-16 text-center animate-rise">
      <Doodle name="sprout" size={64} className="mx-auto mb-4 animate-float" />
      <h1 className="text-3xl font-extrabold">Something went wrong</h1>
      <p className="mt-3 text-muted">
        This page hit a problem and couldn&apos;t finish. Trying again usually fixes it. If it keeps happening,
        let an admin know what you were doing and the reference below.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button onClick={reset} className="btn-primary"><RefreshCw className="h-4 w-4" /> Try again</button>
        <Link href="/" className="btn-ghost">Go to Home</Link>
      </div>
      {error.digest && <p className="mt-4 text-xs text-muted">Reference: {error.digest}</p>}
    </div>
  );
}
