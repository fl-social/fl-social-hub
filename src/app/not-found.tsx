import Link from "next/link";
import { Doodle } from "@/components/doodles";

/** Shown for a link to a page (or a post, meeting…) that doesn't exist, or no longer does. */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-6 py-20 text-center animate-rise">
      <Doodle name="compass" size={64} className="mx-auto mb-4 animate-float" />
      <h1 className="text-3xl font-extrabold">We couldn&apos;t find that page</h1>
      <p className="mt-3 text-muted">
        The link may be old, or what it pointed to has been deleted or moved.
      </p>
      <Link href="/" className="btn-primary mt-6 inline-flex">Go to Home</Link>
    </main>
  );
}
