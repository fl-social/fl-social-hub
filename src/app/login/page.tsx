import { redirect } from "next/navigation";
import { auth, providerIds } from "@/auth";
import { devSignIn, signInWithGoogle } from "../actions";

const ERRORS: Record<string, string> = {
  not_invited: "That Google account hasn't been invited to FL Social Hub. Ask an admin to add your email on the Team page.",
  AccessDenied: "Sign-in was refused. If you're sure you've been invited, try again or contact an admin.",
  server: "FL Social Hub couldn't reach its database just now. Please try again in a minute.",
  CredentialsSignin: "No team member with that email.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await auth())?.user) redirect("/");
  const { error } = await searchParams;
  const hasGoogle = providerIds.includes("google");
  const hasDev = providerIds.includes("dev");

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-accent text-lg text-accent-ink">♥</div>
          <div>
            <h1 className="text-lg font-semibold">FL Social Hub</h1>
            <p className="text-xs text-muted">First Love Church media team</p>
          </div>
        </div>

        {error && (
          <p className="mb-4 rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent">
            {ERRORS[error] ?? "Sign-in failed. Please try again."}
          </p>
        )}

        {hasGoogle && (
          <form action={signInWithGoogle}>
            <button className="btn-primary w-full">Sign in with Google</button>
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
        <p className="mt-6 text-xs text-muted">Only invited team members can sign in.</p>
      </div>
    </main>
  );
}
