import { redirect } from "next/navigation";
import { auth, providerIds } from "@/auth";
import { PLATFORMS } from "@/lib/platforms";
import { Burst, Flower, PlatformIcon, Sparkle } from "@/components/ui";
import { devSignIn, signInWithGoogle } from "../actions";

const ERRORS: Record<string, string> = {
  not_invited: "That Google account hasn't been invited to Tables. Ask an admin to add your email on the Team page.",
  AccessDenied: "Sign-in was refused. If you're sure you've been invited, try again or contact an admin.",
  server: "Tables couldn't reach its database just now. Please try again in a minute.",
  CredentialsSignin: "No team member with that email.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await auth())?.user) redirect("/");
  const { error } = await searchParams;
  const hasGoogle = providerIds.includes("google");
  const hasDev = providerIds.includes("dev");

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      {/* playful background shapes */}
      <Flower className="pointer-events-none absolute -left-16 top-10 h-56 w-56 text-lavender animate-spin-slow" />
      <Burst className="pointer-events-none absolute -right-10 bottom-10 h-48 w-48 text-lime animate-spin-slow" />
      <Sparkle className="pointer-events-none absolute right-[18%] top-[14%] h-8 w-8 text-accent animate-twinkle" />
      <Sparkle className="pointer-events-none absolute left-[20%] bottom-[16%] h-5 w-5 text-accent animate-twinkle" style={{ animationDelay: ".8s" }} />

      <div className="card relative w-full max-w-md overflow-hidden p-8 animate-pop">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-lime p-1.5 animate-float">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark-bold.png" alt="Tables logo" className="h-full w-full" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold">Tables</h1>
            <p className="text-sm text-muted">First Love Church media team</p>
          </div>
        </div>

        <p className="mb-5 font-display text-3xl leading-tight font-extrabold">
          Write the vision, make it <span className="rounded-xl bg-lavender px-2 text-lavender-ink">plain</span>.
        </p>
        <p className="-mt-3 mb-5 text-xs italic text-muted">
          &ldquo;Write the vision, and make it plain upon tables, that he may run that readeth it.&rdquo; Habakkuk 2:2
        </p>

        <div className="mb-6 flex gap-2">
          {PLATFORMS.map((p, i) => (
            <span key={p.id} className="grid h-10 w-10 place-items-center rounded-xl bg-surface-2 animate-float" style={{ animationDelay: `${i * 0.3}s` }} title={p.name}>
              <PlatformIcon id={p.id} size={18} />
            </span>
          ))}
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
            {ERRORS[error] ?? "Sign-in failed. Please try again."}
          </p>
        )}

        {hasGoogle && (
          <form action={signInWithGoogle}>
            <button className="btn-primary w-full py-3 text-base">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.45-1.66 4.25-5.35 4.25-3.22 0-5.85-2.67-5.85-5.95S8.78 6.43 12 6.43c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.68 3.87 14.55 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.64-3.65 8.64-8.8 0-.59-.06-1.04-.14-1.49z" /></svg>
              Sign in with Google
            </button>
          </form>
        )}
        {!hasGoogle && !hasDev && (
          <p className="text-sm text-muted">Google sign-in isn&apos;t configured yet (AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).</p>
        )}

        {hasDev && (
          <form action={devSignIn} className="mt-6 border-t border-line pt-5">
            <label className="label" htmlFor="email">Development login</label>
            <div className="flex gap-2">
              <input id="email" name="email" type="email" required placeholder="invited@email.com" className="input" />
              <button className="btn-ghost shrink-0">Enter</button>
            </div>
            <p className="mt-2 text-xs text-muted">Only available when running locally.</p>
          </form>
        )}
        <p className="mt-6 text-center text-xs text-muted">Only invited team members can sign in.</p>
      </div>
    </main>
  );
}
