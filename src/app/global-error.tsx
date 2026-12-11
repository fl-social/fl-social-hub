"use client";

import { useEffect } from "react";
import "./globals.css";

/**
 * Last resort, when even the app's outer layout fails. It replaces the whole page (so it has its own
 * <html> and <body>) and keeps to plain markup that can't fail in turn.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <main className="mx-auto max-w-lg px-6 py-20 text-center">
          <h1 className="text-3xl font-extrabold">Tables couldn&apos;t load</h1>
          <p className="mt-3 text-muted">
            Something went wrong while opening the app. Trying again usually fixes it. If it keeps happening,
            let an admin know and share the reference below.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button onClick={reset} className="btn-primary">Try again</button>
            {/* A full page load, in case the app's own navigation is what broke. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="btn-ghost">Go to Home</a>
          </div>
          {error.digest && <p className="mt-4 text-xs text-muted">Reference: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
